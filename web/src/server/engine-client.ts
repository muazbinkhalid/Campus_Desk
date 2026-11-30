import "server-only";
import { unstable_rethrow } from "next/navigation";
import type { RequestDraft } from "@/lib/assistant/schema";
import type { Room } from "@/lib/rooms";
import type { ConfirmResult, Offer, Receipt, RequestEvaluation } from "@/lib/booking/types";

/**
 * Server-only client for the FastAPI booking engine. The shared token never
 * leaves the Next.js server; browsers only reach our own /api routes.
 */

export class EngineError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "EngineError";
  }
}

function config() {
  const base = process.env.CAMPUSDESK_API_URL?.replace(/\/$/, "");
  const token = process.env.CAMPUSDESK_API_TOKEN;
  if (!base || !token) {
    throw new EngineError(503, "engine_unconfigured", "The booking engine is not configured.");
  }
  return { base, token };
}

async function call<T>(method: string, path: string, body?: unknown, timeoutMs = 10_000): Promise<T> {
  const { base, token } = config();
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers: { "x-campusdesk-token": token, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    unstable_rethrow(err); // let Next.js internal control-flow errors through
    console.error(JSON.stringify({ event: "engine.unreachable", path, error: String(err) }));
    throw new EngineError(503, "engine_unavailable", "The booking engine is unavailable. Nothing was booked.");
  }
  if (res.ok) return (await res.json()) as T;
  let code = "engine_error";
  let message = "The booking engine returned an error.";
  try {
    const data = (await res.json()) as { error?: { code?: string; message?: string }; detail?: unknown };
    if (data.error?.code) code = data.error.code;
    if (data.error?.message) message = data.error.message;
    else if (res.status === 422) {
      code = "invalid_request";
      message = "The booking engine rejected the request.";
    }
  } catch {
    /* non-JSON body */
  }
  if (res.status >= 500) console.error(JSON.stringify({ event: "engine.error", path, status: res.status, code }));
  throw new EngineError(res.status, code, message);
}

const enc = encodeURIComponent;

export const engine = {
  rooms: () => call<Room[]>("GET", "/v1/rooms"),
  createSession: () => call<{ id: string; request: RequestDraft; version: number }>("POST", "/v1/sessions"),
  getSession: (id: string) => call<{ id: string; request: RequestDraft; version: number }>("GET", `/v1/sessions/${enc(id)}`),
  updateRequest: (id: string, request: RequestDraft) =>
    call<RequestEvaluation>("PUT", `/v1/sessions/${enc(id)}/request`, { request }),
  resetSession: (id: string) => call<{ version: number }>("POST", `/v1/sessions/${enc(id)}/reset`),
  createOffer: (id: string, roomId: string) => call<Offer>("POST", `/v1/sessions/${enc(id)}/offers`, { room_id: roomId }),
  confirm: (offerId: string, sessionId: string, idempotencyKey: string) =>
    call<ConfirmResult>("POST", `/v1/offers/${enc(offerId)}/confirm`, { session_id: sessionId, idempotency_key: idempotencyKey }),
  bookings: (studentId: string) => call<Receipt[]>("GET", `/v1/students/${enc(studentId)}/bookings`),
  inspector: {
    state: (day?: string) => call<unknown>("GET", `/v1/inspector/state${day ? `?day=${enc(day)}` : ""}`),
    setPolicy: (policy: string) => call<unknown>("PUT", "/v1/inspector/policy", { policy }),
    simulateConflict: (offerId: string) => call<unknown>("POST", "/v1/inspector/simulate-conflict", { offer_id: offerId }),
    reset: () => call<unknown>("POST", "/v1/inspector/reset"),
  },
};

export type EngineClient = typeof engine;

export function demoStudentId() {
  return process.env.CAMPUSDESK_DEMO_STUDENT || "demo-student";
}

/** Convert an engine failure into a JSON response for our own API routes. */
export function engineErrorResponse(err: unknown): Response {
  if (err instanceof EngineError) {
    return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
  }
  console.error("[engine] unexpected failure", err);
  return Response.json({ error: { code: "internal_error", message: "Something went wrong. Nothing was booked." } }, { status: 500 });
}
