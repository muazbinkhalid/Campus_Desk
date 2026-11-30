import "server-only";
import { claudeInterpreter } from "./interpret";
import { createGroqInterpreter } from "./groq";
import type { Interpreter } from "./interpret-types";

/**
 * LLM provider selection. Claude (Anthropic) is the default, as the project
 * brief requires; Groq can be selected with LLM_PROVIDER=groq.
 * Only interpretation differs per provider — validation, versioning, matching
 * and the booking guard are shared and provider-independent.
 */

export type Provider = "anthropic" | "groq";

export function selectedProvider(env: NodeJS.ProcessEnv = process.env): Provider {
  return env.LLM_PROVIDER?.trim().toLowerCase() === "groq" ? "groq" : "anthropic";
}

export function providerConfigured(provider: Provider, env: NodeJS.ProcessEnv = process.env): boolean {
  return provider === "groq" ? Boolean(env.GROQ_API_KEY) : Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
}

export function getInterpreter(env: NodeJS.ProcessEnv = process.env): Interpreter {
  if (selectedProvider(env) === "groq") {
    return createGroqInterpreter({ apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL || undefined });
  }
  return claudeInterpreter;
}
