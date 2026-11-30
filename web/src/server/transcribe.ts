/**
 * Speech-to-text for voice input, via Groq's hosted Whisper. The API key stays
 * on the server; the browser uploads a short recording to our own route.
 *
 * The transcript is treated exactly like typed text: it goes through the same
 * interpretation, validation and booking safeguards. Voice can never book.
 */

export const TRANSCRIBE_MODEL = "whisper-large-v3-turbo";
const GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // ~10 min of opus; we cap recordings at 60 s anyway
export const ACCEPTED_AUDIO = ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-wav", "audio/m4a", "audio/x-m4a", "audio/aac"];

/** Segments Whisper itself rates as probably silence are dropped. */
const NO_SPEECH_THRESHOLD = 0.6;

/**
 * Whisper invents these when given silence or noise, and Groq's no-speech
 * score does not flag them (measured: 0.0 on pure silence). A transcript that
 * is *only* one of these is treated as "nothing was said".
 */
const SILENCE_HALLUCINATIONS = new Set([
  "", "the", "you", "a", "uh", "um", "hmm", "bye", "bye bye", "okay", "ok", "so",
  "thank you", "thanks", "thank you very much", "thanks for watching", "thank you for watching",
  "please subscribe", "subscribe", "like and subscribe", "see you next time", "subtitles by the amaraorg community",
]);

export function isLikelyHallucination(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();
  return SILENCE_HALLUCINATIONS.has(normalized);
}

export class TranscribeError extends Error {
  constructor(
    readonly kind: "unconfigured" | "rate_limited" | "rejected" | "upstream",
    message: string,
  ) {
    super(message);
    this.name = "TranscribeError";
  }
}

export type Transcriber = (audio: Blob, filename: string, signal?: AbortSignal) => Promise<string>;

interface VerboseTranscription {
  text?: string;
  segments?: { text?: string; no_speech_prob?: number }[];
}

/** Vocabulary hint so campus names are spelled correctly (Whisper prompt, ≤ 224 tokens). */
export function vocabularyPrompt(buildings: readonly string[]): string {
  return `CampusDesk study room booking. Buildings: ${buildings.join(", ")}. Whiteboard, display screen, quiet room, step-free access, video conferencing.`;
}

export function createGroqTranscriber({
  apiKey,
  prompt,
  fetchImpl = fetch,
  timeoutMs = 30_000,
}: {
  apiKey: string | undefined;
  prompt?: () => Promise<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Transcriber {
  return async (audio, filename, signal) => {
    if (!apiKey) throw new TranscribeError("unconfigured", "Voice transcription is not configured.");
    const form = new FormData();
    form.append("file", audio, filename);
    form.append("model", TRANSCRIBE_MODEL);
    form.append("response_format", "verbose_json");
    form.append("temperature", "0");
    form.append("language", "en");
    if (prompt) {
      try {
        form.append("prompt", await prompt());
      } catch {
        /* vocabulary hint is optional */
      }
    }

    const timeout = AbortSignal.timeout(timeoutMs);
    let res: Response;
    try {
      res = await fetchImpl(GROQ_TRANSCRIBE_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch {
      throw new TranscribeError("upstream", "Could not reach the transcription service.");
    }
    if (!res.ok) {
      console.warn(JSON.stringify({ event: "transcribe.provider_error", status: res.status }));
      if (res.status === 401 || res.status === 403) throw new TranscribeError("unconfigured", "Transcription key was rejected.");
      if (res.status === 429) throw new TranscribeError("rate_limited", "Transcription is busy.");
      if (res.status === 400 || res.status === 413 || res.status === 415) throw new TranscribeError("rejected", "That recording couldn’t be processed.");
      throw new TranscribeError("upstream", "Transcription failed.");
    }
    const data = (await res.json().catch(() => ({}))) as VerboseTranscription;
    const text = data.segments
      ? data.segments
          .filter((s) => (s.no_speech_prob ?? 0) < NO_SPEECH_THRESHOLD)
          .map((s) => s.text ?? "")
          .join("")
      : (data.text ?? "");
    const cleaned = text.replace(/\s+/g, " ").trim();
    return isLikelyHallucination(cleaned) ? "" : cleaned;
  };
}

export interface TranscribeHandlerDeps {
  transcribe: Transcriber;
  available: () => boolean;
  allow: (key: string) => boolean;
  sameOrigin: (req: Request) => boolean;
}

function err(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status });
}

/** POST /api/transcribe — multipart form with an `audio` file. Returns `{ text }`. */
export function createTranscribeHandler(deps: TranscribeHandlerDeps) {
  return async function POST(req: Request): Promise<Response> {
    if (!deps.sameOrigin(req)) return err(403, "forbidden", "Cross-site requests are not allowed.");
    if (!deps.available()) return err(503, "transcription_unconfigured", "Voice transcription is not configured on this server.");
    const key = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (!deps.allow(key)) return err(429, "rate_limited", "Too many voice messages. Please wait a moment.");

    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > MAX_AUDIO_BYTES + 64 * 1024) return err(413, "too_large", "That recording is too long.");

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return err(400, "invalid_request", "Expected an audio upload.");
    }
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) return err(400, "invalid_request", "No audio was received.");
    if (audio.size > MAX_AUDIO_BYTES) return err(413, "too_large", "That recording is too long.");
    const type = audio.type.split(";")[0].trim().toLowerCase();
    if (!ACCEPTED_AUDIO.includes(type)) return err(415, "unsupported_audio", "That audio format isn’t supported.");

    const ext = type.includes("mp4") || type.includes("m4a") || type.includes("aac") ? "m4a" : type.split("/")[1].replace("x-", "");
    const started = Date.now();
    try {
      const text = await deps.transcribe(audio, `voice.${ext}`, req.signal);
      console.info(JSON.stringify({ event: "transcribe.ok", bytes: audio.size, chars: text.length, ms: Date.now() - started }));
      if (!text) return err(422, "no_speech", "I didn’t catch that — please try again.");
      return Response.json({ text });
    } catch (e) {
      if (e instanceof TranscribeError) {
        const map = {
          unconfigured: [503, "transcription_unconfigured", "Voice transcription is not configured on this server."],
          rate_limited: [503, "upstream_unavailable", "Voice transcription is busy. Please try again shortly."],
          rejected: [422, "unsupported_audio", "That recording couldn’t be processed. Please try again."],
          upstream: [502, "upstream_unavailable", "Voice transcription is temporarily unavailable."],
        } as const;
        const [status, code, message] = map[e.kind];
        return err(status, code, message);
      }
      console.error("[transcribe] unexpected failure", e);
      return err(500, "internal_error", "Something went wrong with voice input.");
    }
  };
}
