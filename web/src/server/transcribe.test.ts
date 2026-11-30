// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  TRANSCRIBE_MODEL,
  TranscribeError,
  createGroqTranscriber,
  createTranscribeHandler,
  isLikelyHallucination,
  vocabularyPrompt,
  type Transcriber,
} from "./transcribe";

const audio = (type = "audio/webm", size = 2048) => new Blob([new Uint8Array(size)], { type });

function upload(blob: Blob | null, headers: Record<string, string> = {}) {
  const form = new FormData();
  if (blob) form.append("audio", blob, "voice");
  return new Request("http://test/api/transcribe", { method: "POST", body: form, headers });
}

function handler(over: Partial<Parameters<typeof createTranscribeHandler>[0]> = {}) {
  return createTranscribeHandler({
    transcribe: vi.fn<Transcriber>(async () => "Room for four tomorrow at 2pm"),
    available: () => true,
    allow: () => true,
    sameOrigin: () => true,
    ...over,
  });
}

describe("POST /api/transcribe", () => {
  it("returns the transcript for a valid recording", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const transcribe = vi.fn<Transcriber>(async () => "Room for four tomorrow at 2pm");
    const res = await handler({ transcribe })(upload(audio("audio/webm;codecs=opus")));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "Room for four tomorrow at 2pm" });
    expect(transcribe.mock.calls[0][1]).toBe("voice.webm");
  });

  it("names Safari mp4 recordings as m4a for the provider", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const transcribe = vi.fn<Transcriber>(async () => "hello");
    await handler({ transcribe })(upload(audio("audio/mp4")));
    expect(transcribe.mock.calls[0][1]).toBe("voice.m4a");
  });

  it.each([
    [null, 400, "invalid_request"],
    [audio("audio/webm", 0), 400, "invalid_request"],
    [audio("video/mp4"), 415, "unsupported_audio"],
    [audio("audio/webm", 11 * 1024 * 1024), 413, "too_large"],
  ])("rejects bad uploads (%#)", async (blob, status, code) => {
    const transcribe = vi.fn<Transcriber>();
    const res = await handler({ transcribe })(upload(blob));
    expect(res.status).toBe(status);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe(code);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("blocks cross-site, rate-limited and unconfigured requests before transcribing", async () => {
    const transcribe = vi.fn<Transcriber>();
    expect((await handler({ transcribe, sameOrigin: () => false })(upload(audio()))).status).toBe(403);
    expect((await handler({ transcribe, allow: () => false })(upload(audio()))).status).toBe(429);
    expect((await handler({ transcribe, available: () => false })(upload(audio()))).status).toBe(503);
    expect(transcribe).not.toHaveBeenCalled();
  });

  it("reports silence as no_speech instead of sending an empty message", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const res = await handler({ transcribe: async () => "" })(upload(audio()));
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("no_speech");
  });

  it.each([
    ["unconfigured", 503],
    ["rate_limited", 503],
    ["rejected", 422],
    ["upstream", 502],
  ] as const)("maps %s provider errors to %i", async (kind, status) => {
    const res = await handler({
      transcribe: async () => {
        throw new TranscribeError(kind, "x");
      },
    })(upload(audio()));
    expect(res.status).toBe(status);
  });
});

describe("Groq transcriber", () => {
  it("sends the audio with model, language and vocabulary hint, keeping the key in the header", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ text: "x", segments: [{ text: " Room for four", no_speech_prob: 0.01 }] }));
    const transcribe = createGroqTranscriber({ apiKey: "gsk_test", fetchImpl, prompt: async () => vocabularyPrompt(["Halden Library"]) });
    expect(await transcribe(audio(), "voice.webm")).toBe("Room for four");

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer gsk_test");
    const form = init?.body as FormData;
    expect(form.get("model")).toBe(TRANSCRIBE_MODEL);
    expect(form.get("language")).toBe("en");
    expect(form.get("response_format")).toBe("verbose_json");
    expect(String(form.get("prompt"))).toContain("Halden Library");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("drops segments Whisper marks as probable silence", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({
        segments: [
          { text: " Book a quiet room", no_speech_prob: 0.02 },
          { text: " Thank you.", no_speech_prob: 0.93 },
        ],
      }),
    );
    expect(await createGroqTranscriber({ apiKey: "k", fetchImpl })(audio(), "voice.webm")).toBe("Book a quiet room");
  });

  it("treats Whisper's silence phrases as nothing said (measured: silence → 'Thank you.' / 'The')", async () => {
    for (const phrase of [" Thank you.", " The", "Thanks for watching!", " you"]) {
      const fetchImpl = vi.fn<typeof fetch>(async () => Response.json({ segments: [{ text: phrase, no_speech_prob: 0 }] }));
      expect(await createGroqTranscriber({ apiKey: "k", fetchImpl })(audio(), "voice.wav")).toBe("");
    }
    expect(isLikelyHallucination("Thank you, book the room at 3pm")).toBe(false);
    expect(isLikelyHallucination("The quiet room please")).toBe(false);
  });

  it("maps provider HTTP errors and a missing key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const status = (s: number) => createGroqTranscriber({ apiKey: "k", fetchImpl: async () => new Response("{}", { status: s }) });
    await expect(status(401)(audio(), "a.webm")).rejects.toMatchObject({ kind: "unconfigured" });
    await expect(status(429)(audio(), "a.webm")).rejects.toMatchObject({ kind: "rate_limited" });
    await expect(status(400)(audio(), "a.webm")).rejects.toMatchObject({ kind: "rejected" });
    await expect(status(500)(audio(), "a.webm")).rejects.toMatchObject({ kind: "upstream" });
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(createGroqTranscriber({ apiKey: undefined, fetchImpl })(audio(), "a.webm")).rejects.toMatchObject({ kind: "unconfigured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
