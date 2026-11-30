import { describe, expect, it, vi } from "vitest";
import { EMPTY_REQUEST } from "@/lib/assistant/schema";
import { GROQ_DEFAULT_MODEL, createGroqInterpreter, toGroqSchema } from "./groq";
import { interpretationSchema, type InterpretInput } from "./interpret-types";
import { getInterpreter, providerConfigured, selectedProvider } from "./provider";

const buildings = ["Halden Library", "Meridian Hall", "North Commons"] as const;
const input: InterpretInput = {
  messages: [{ role: "user", text: "Room for 2 tomorrow at 10 for an hour" }],
  current: null,
  today: { date: "2026-11-30", weekday: "Monday" },
  timeZone: "UTC",
  buildings: [...buildings],
};
const valid = {
  intent: "booking_request",
  reply: "Two people tomorrow 10:00–11:00 — matching rooms are below.",
  request: { ...EMPTY_REQUEST, date: "2026-12-01", start_time: "10:00", duration_minutes: 60, attendees: 2 },
  student_is_confirming: false,
};

function fakeFetch(status: number, body: unknown) {
  return vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status }));
}
const ok = (content: unknown, finish_reason = "stop") => ({
  model: GROQ_DEFAULT_MODEL,
  choices: [{ finish_reason, message: { content: typeof content === "string" ? content : JSON.stringify(content) } }],
  usage: { prompt_tokens: 10, completion_tokens: 10 },
});

describe("toGroqSchema", () => {
  it("produces a strict-mode schema: all fields required, no extra properties", () => {
    const schema = toGroqSchema(interpretationSchema([...buildings])) as Record<string, unknown>;
    const text = JSON.stringify(schema);
    expect(schema.additionalProperties).toBe(false);
    expect(schema.required).toEqual(["intent", "reply", "request", "student_is_confirming"]);
    expect(text).not.toContain("$schema");
    expect(text).not.toContain("minimum");
    expect(text).toContain("Halden Library");
  });
});

describe("groq interpreter", () => {
  it("sends a strict json_schema request with the key only in the auth header", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const fetchImpl = fakeFetch(200, ok(valid));
    const result = await createGroqInterpreter({ apiKey: "gsk_test", fetchImpl })(input);
    expect(result).toEqual(valid);

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init?.headers as Record<string, string>).authorization).toBe("Bearer gsk_test");
    const body = JSON.parse(init?.body as string);
    expect(body.model).toBe(GROQ_DEFAULT_MODEL);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.messages[0].role).toBe("system");
    expect(JSON.stringify(body)).not.toContain("gsk_test");
    expect(JSON.stringify(body)).not.toContain("Reading Room 204");
  });

  it("rejects output that fails validation", async () => {
    const bad = { ...valid, request: { ...valid.request, building: "Fake Hall" } };
    const interp = createGroqInterpreter({ apiKey: "k", fetchImpl: fakeFetch(200, ok(bad)) });
    await expect(interp(input)).rejects.toMatchObject({ kind: "invalid_output" });
    const garbled = createGroqInterpreter({ apiKey: "k", fetchImpl: fakeFetch(200, ok("not json")) });
    await expect(garbled(input)).rejects.toMatchObject({ kind: "invalid_output" });
  });

  it("treats truncation and refusals as errors", async () => {
    const cut = createGroqInterpreter({ apiKey: "k", fetchImpl: fakeFetch(200, ok(valid, "length")) });
    await expect(cut(input)).rejects.toMatchObject({ kind: "invalid_output" });
    const refusal = { choices: [{ finish_reason: "stop", message: { content: null, refusal: "no" } }] };
    const refused = createGroqInterpreter({ apiKey: "k", fetchImpl: fakeFetch(200, refusal) });
    await expect(refused(input)).rejects.toMatchObject({ kind: "refused" });
  });

  it.each([
    [401, "unconfigured"],
    [429, "rate_limited"],
    [400, "invalid_output"],
    [503, "upstream"],
  ] as const)("maps HTTP %i to %s", async (status, kind) => {
    const interp = createGroqInterpreter({ apiKey: "k", fetchImpl: fakeFetch(status, { error: { message: "x" } }) });
    await expect(interp(input)).rejects.toMatchObject({ kind });
  });

  it("reports a missing key as unconfigured without calling the network", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(createGroqInterpreter({ apiKey: undefined, fetchImpl })(input)).rejects.toMatchObject({ kind: "unconfigured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("provider selection", () => {
  it("defaults to Anthropic and switches to Groq on request", () => {
    expect(selectedProvider({} as NodeJS.ProcessEnv)).toBe("anthropic");
    expect(selectedProvider({ LLM_PROVIDER: " Groq " } as unknown as NodeJS.ProcessEnv)).toBe("groq");
  });

  it("checks the key that belongs to the selected provider", () => {
    expect(providerConfigured("groq", { GROQ_API_KEY: "g" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(providerConfigured("anthropic", { GROQ_API_KEY: "g" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(typeof getInterpreter({ LLM_PROVIDER: "groq" } as unknown as NodeJS.ProcessEnv)).toBe("function");
  });
});
