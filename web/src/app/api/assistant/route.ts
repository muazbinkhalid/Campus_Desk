import "server-only";
import { listBuildings } from "@/lib/rooms";
import { createAssistantHandler, createStatusHandler } from "@/server/assistant/handler";
import { getInterpreter, providerConfigured, selectedProvider } from "@/server/assistant/provider";
import { createRateLimiter } from "@/server/assistant/rate-limit";
import { engine } from "@/server/engine-client";
import { ensureSession, sameOrigin } from "@/server/session";

// Provider SDKs and API keys stay on the server (Node.js runtime, never bundled for the browser).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = createAssistantHandler({
  interpret: getInterpreter(),
  buildings: async () => listBuildings(await engine.rooms()),
  session: ensureSession,
  resetSession: engine.resetSession,
  updateRequest: engine.updateRequest,
  timeZone: process.env.CAMPUS_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone,
  allow: createRateLimiter({ limit: 20, windowMs: 5 * 60_000 }),
  sameOrigin,
});

export const GET = createStatusHandler(() => {
  const provider = selectedProvider();
  return { provider, configured: providerConfigured(provider) };
});
