import "server-only";
import { z } from "zod";
import { SYSTEM_RULES, contextBlock } from "./prompt";
import { InterpretError, interpretationSchema, type Interpreter } from "./interpret-types";

/**
 * Groq interpreter (alternative provider). Same contract as the Claude
 * interpreter: structured output constrained by a JSON schema (Groq strict
 * mode), then re-validated with zod. No tools, no inventory, no booking.
 */

export const GROQ_DEFAULT_MODEL = "openai/gpt-oss-120b";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";

/** Convert the zod schema to a JSON Schema accepted by Groq strict mode. */
export function toGroqSchema(schema: z.ZodType): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) {
        // Numeric bounds and the $schema tag are not needed for constrained decoding.
        if (k === "$schema" || k === "minimum" || k === "maximum") continue;
        out[k] = strip(v);
      }
      return out;
    }
    return node;
  };
  return strip(z.toJSONSchema(schema, { target: "draft-7" })) as Record<string, unknown>;
}

interface GroqResponse {
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export function createGroqInterpreter({
  apiKey,
  model = GROQ_DEFAULT_MODEL,
  fetchImpl = fetch,
  timeoutMs = 45_000,
}: {
  apiKey: string | undefined;
  model?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Interpreter {
  return async (input, signal) => {
    if (!apiKey) throw new InterpretError("unconfigured", "GROQ_API_KEY is not set.");
    const schema = interpretationSchema(input.buildings);
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    let res: Response;
    try {
      res = await fetchImpl(GROQ_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: `${SYSTEM_RULES}\n\n${contextBlock(input.today, input.timeZone, input.buildings, input.current)}` },
            ...input.messages.map((m) => ({ role: m.role, content: m.text })),
          ],
          response_format: {
            type: "json_schema",
            json_schema: { name: "interpretation", strict: true, schema: toGroqSchema(schema) },
          },
        }),
        signal: combined,
      });
    } catch (err) {
      throw new InterpretError("upstream", "Could not reach Groq.", err);
    }

    if (!res.ok) {
      // Never echo the provider's error body to the client. Log only its type/code
      // (no message text, which can quote the student's input).
      try {
        const err = ((await res.json()) as { error?: { type?: string; code?: string } }).error;
        console.warn(JSON.stringify({ event: "assistant.provider_error", provider: "groq", status: res.status, type: err?.type, code: err?.code }));
      } catch {
        /* non-JSON error body */
      }
      if (res.status === 401 || res.status === 403) throw new InterpretError("unconfigured", "Groq rejected the API key.");
      if (res.status === 429) throw new InterpretError("rate_limited", "Groq rate limit reached.");
      if (res.status === 400 || res.status === 422) throw new InterpretError("invalid_output", `Groq rejected the request (${res.status}).`);
      throw new InterpretError("upstream", `Groq API error ${res.status}.`);
    }

    let data: GroqResponse;
    try {
      data = (await res.json()) as GroqResponse;
    } catch (err) {
      throw new InterpretError("invalid_output", "Groq returned non-JSON.", err);
    }
    const choice = data.choices?.[0];
    if (choice?.message?.refusal) throw new InterpretError("refused", "The model declined this request.");
    if (choice?.finish_reason === "length") throw new InterpretError("invalid_output", "The model response was truncated.");

    let raw: unknown;
    try {
      raw = JSON.parse(choice?.message?.content ?? "");
    } catch (err) {
      throw new InterpretError("invalid_output", "The model returned unreadable JSON.", err);
    }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new InterpretError("invalid_output", "The model returned an invalid response.", parsed.error);

    console.info(
      JSON.stringify({
        event: "assistant.interpret",
        provider: "groq",
        model: data.model ?? model,
        finish_reason: choice?.finish_reason,
        input_tokens: data.usage?.prompt_tokens,
        output_tokens: data.usage?.completion_tokens,
      }),
    );
    return parsed.data;
  };
}
