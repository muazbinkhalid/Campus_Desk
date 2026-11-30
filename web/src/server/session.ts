import "server-only";
import { cookies } from "next/headers";
import { EngineError, engine } from "./engine-client";

/**
 * Conversation sessions live in the booking engine. The browser holds only
 * an opaque, httpOnly cookie with the session id; request state, versions and
 * offers are authoritative on the server.
 */

const COOKIE = "cd_session";
const SESSION_RE = /^ss_[A-Za-z0-9_-]{8,64}$/;

export async function currentSessionId(): Promise<string | null> {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && SESSION_RE.test(value) ? value : null;
}

/** Return a live engine session id, creating one (and the cookie) if needed. */
export async function ensureSession(): Promise<{ id: string; request: Awaited<ReturnType<typeof engine.getSession>>["request"]; version: number }> {
  const existing = await currentSessionId();
  if (existing) {
    try {
      return await engine.getSession(existing);
    } catch (err) {
      if (!(err instanceof EngineError) || err.code !== "session_not_found") throw err;
    }
  }
  const created = await engine.createSession();
  (await cookies()).set(COOKIE, created.id, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return created;
}

/**
 * Reject cross-site POSTs (CSRF): state-changing routes must come from our own
 * pages. Browsers always send Origin on cross-origin POSTs.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin fetches from older browsers and server-side tools
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export function forbidden(): Response {
  return Response.json({ error: { code: "forbidden", message: "Cross-site requests are not allowed." } }, { status: 403 });
}
