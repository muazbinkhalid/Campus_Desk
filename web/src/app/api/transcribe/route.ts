import "server-only";
import { listBuildings } from "@/lib/rooms";
import { createRateLimiter } from "@/server/assistant/rate-limit";
import { engine } from "@/server/engine-client";
import { sameOrigin } from "@/server/session";
import { createGroqTranscriber, createTranscribeHandler, vocabularyPrompt } from "@/server/transcribe";

// Audio is uploaded to this server, which calls Groq Whisper; the key never reaches the browser.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const available = () => Boolean(process.env.GROQ_API_KEY);

export const POST = createTranscribeHandler({
  transcribe: createGroqTranscriber({
    apiKey: process.env.GROQ_API_KEY,
    prompt: async () => vocabularyPrompt(listBuildings(await engine.rooms())),
  }),
  available,
  allow: createRateLimiter({ limit: 20, windowMs: 5 * 60_000 }),
  sameOrigin,
});

/** Probe: lets the browser choose server transcription or its own speech recognition. */
export function GET() {
  return Response.json({ available: available() }, { headers: { "cache-control": "no-store" } });
}
