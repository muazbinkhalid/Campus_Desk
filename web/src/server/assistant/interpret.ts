import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { SYSTEM_RULES, contextBlock } from "./prompt";
import { InterpretError, interpretationSchema, type Interpreter } from "./interpret-types";

/**
 * Anthropic (Claude) interpreter — the default provider. It turns the conversation
 * into a validated, structured interpretation. It never sees room inventory
 * and has no ability to book; the caller post-processes everything.
 */

export const ASSISTANT_MODEL = "claude-opus-5-5";

let sharedClient: Anthropic | undefined;
function defaultClient() {
  // Credentials come only from server-side environment variables.
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error("ANTHROPIC_API_KEY is not set");
  }
  sharedClient ??= new Anthropic({ maxRetries: 2, timeout: 45_000 });
  return sharedClient;
}

/** Factory so tests can inject a fake client; production uses `claudeInterpreter`. */
export function createClaudeInterpreter(getClient: () => Pick<Anthropic, "beta"> = defaultClient): Interpreter {
  return async (input, signal) => {
    let anthropic: Pick<Anthropic, "beta">;
    try {
      anthropic = getClient();
    } catch (err) {
      throw new InterpretError("unconfigured", "Anthropic credentials are not configured.", err);
    }

    const schema = interpretationSchema(input.buildings);
    let response;
    try {
      response = await anthropic.beta.messages.parse(
        {
          model: ASSISTANT_MODEL,
          max_tokens: 16000,
          // Server-side fallback on a safety decline, routed by refusal category.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          // Interpretation is a light task: low effort keeps latency and cost down.
          output_config: { effort: "low", format: betaZodOutputFormat(schema) },
          system: [
            { type: "text", text: SYSTEM_RULES },
            { type: "text", text: contextBlock(input.today, input.timeZone, input.buildings, input.current) },
          ],
          messages: input.messages.map((m) => ({ role: m.role, content: m.text })),
        },
        { signal },
      );
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new InterpretError("unconfigured", "Anthropic credentials were rejected.", err);
      }
      if (err instanceof Anthropic.RateLimitError) throw new InterpretError("rate_limited", "Anthropic rate limit reached.", err);
      if (err instanceof Anthropic.APIError)
        throw new InterpretError("upstream", `Anthropic API error ${err.status ?? ""}`.trim(), err);
      if (err instanceof Anthropic.AnthropicError) {
        // Client-side SDK failure, e.g. the structured output could not be parsed.
        throw new InterpretError("invalid_output", "The assistant returned an unreadable response.", err);
      }
      throw new InterpretError("upstream", "Unexpected error calling the assistant.", err);
    }

    if (response.stop_reason === "refusal") throw new InterpretError("refused", "The assistant declined this request.");
    if (response.stop_reason === "max_tokens")
      throw new InterpretError("invalid_output", "The assistant response was truncated.");

    // Re-validate even though the SDK parsed it: unsupported schema constraints
    // are stripped from the wire format and only enforced here.
    const parsed = schema.safeParse(response.parsed_output);
    if (!parsed.success) throw new InterpretError("invalid_output", "The assistant returned an invalid response.", parsed.error);

    console.info(
      JSON.stringify({
        event: "assistant.interpret",
        model: response.model,
        stop_reason: response.stop_reason,
        input_tokens: response.usage.input_tokens,
        output_tokens: response.usage.output_tokens,
      }),
    );
    return parsed.data;
  };
}

export const claudeInterpreter = createClaudeInterpreter();
