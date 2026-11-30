import { describe, expect, it, vi } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { EMPTY_REQUEST } from "@/lib/assistant/schema";
import { ASSISTANT_MODEL, createClaudeInterpreter } from "./interpret";
import type { InterpretInput } from "./interpret-types";

const input: InterpretInput = {
  messages: [{ role: "user", text: "Room for 2 tomorrow at 10 for an hour" }],
  current: null,
  today: { date: "2026-11-30", weekday: "Monday" },
  timeZone: "UTC",
  buildings: ["Halden Library", "Meridian Hall", "North Commons"],
};

const valid = {
  intent: "booking_request",
  reply: "A room for two tomorrow from 10:00 to 11:00 — matching rooms are below.",
  request: { ...EMPTY_REQUEST, date: "2026-12-01", start_time: "10:00", duration_minutes: 60, attendees: 2 },
  student_is_confirming: false,
};

function fakeClient(response: Record<string, unknown> | Error) {
  const parse = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return { model: ASSISTANT_MODEL, usage: { input_tokens: 10, output_tokens: 10 }, stop_reason: "end_turn", ...response };
  });
  return { client: { beta: { messages: { parse } } } as unknown as Pick<Anthropic, "beta">, parse };
}

describe("claude interpreter", () => {
  it("sends a structured-output request with fallbacks and returns the validated result", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const { client, parse } = fakeClient({ parsed_output: valid });
    const result = await createClaudeInterpreter(() => client)(input);
    expect(result).toEqual(valid);

    const params = (parse.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(params.model).toBe("claude-opus-5-5");
    expect(params.fallbacks).toBe("default");
    expect(params.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect((params.output_config as { format?: unknown }).format).toBeDefined();
    // Inventory never reaches the model; only building names and the context block do.
    expect(JSON.stringify(params)).not.toContain("Reading Room 204");
  });

  it("rejects output that does not match the schema", async () => {
    const { client } = fakeClient({ parsed_output: { ...valid, request: { ...valid.request, building: "Fake Hall" } } });
    await expect(createClaudeInterpreter(() => client)(input)).rejects.toMatchObject({ kind: "invalid_output" });
  });

  it("treats refusals and truncation as errors, never as answers", async () => {
    const refused = fakeClient({ stop_reason: "refusal", parsed_output: null });
    await expect(createClaudeInterpreter(() => refused.client)(input)).rejects.toMatchObject({ kind: "refused" });
    const truncated = fakeClient({ stop_reason: "max_tokens", parsed_output: null });
    await expect(createClaudeInterpreter(() => truncated.client)(input)).rejects.toMatchObject({ kind: "invalid_output" });
  });

  it("reports missing credentials as unconfigured", async () => {
    const interpreter = createClaudeInterpreter(() => {
      throw new Error("ANTHROPIC_API_KEY is not set");
    });
    await expect(interpreter(input)).rejects.toMatchObject({ kind: "unconfigured" });
  });

  it("maps typed SDK errors", async () => {
    const authErr = new Anthropic.AuthenticationError(401, { type: "error" }, "invalid x-api-key", new Headers());
    const { client } = fakeClient(authErr);
    await expect(createClaudeInterpreter(() => client)(input)).rejects.toMatchObject({ kind: "unconfigured" });

    const rateErr = new Anthropic.RateLimitError(429, { type: "error" }, "rate limited", new Headers());
    const rate = fakeClient(rateErr);
    await expect(createClaudeInterpreter(() => rate.client)(input)).rejects.toMatchObject({ kind: "rate_limited" });
  });
});
