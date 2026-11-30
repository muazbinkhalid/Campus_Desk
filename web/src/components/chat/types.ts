import type { AssistantErrorBody, AssistantErrorCode, AssistantTurn, TranscriptMessage } from "@/lib/assistant/schema";
import type { ConfirmResult, Offer, Receipt } from "@/lib/booking/types";

/**
 * Chat contracts for the browser. The browser never talks to a model provider
 * or the booking engine directly; it only calls our own /api routes.
 */

export type ReviewOutcome = { kind: "confirmed" } | { kind: "stale"; message: string };

export type ChatMessage =
  | { id: string; role: "user"; text: string; voice?: boolean }
  | { id: string; role: "assistant"; text: string; turn?: AssistantTurn }
  | { id: string; role: "notice"; tone: "info" | "warning"; title: string; text: string }
  /** The exact reviewed offer. Not a booking. */
  | { id: string; role: "review"; offer: Offer; outcome?: ReviewOutcome }
  /** Shown only after the engine committed and read back the booking. */
  | { id: string; role: "receipt"; receipt: Receipt; replayed: boolean };

export interface ChatTransport {
  send(history: readonly ChatMessage[], signal?: AbortSignal): Promise<AssistantTurn>;
  review(roomId: string): Promise<Offer>;
  confirm(offerId: string, idempotencyKey: string): Promise<ConfirmResult>;
}

/** No model provider is configured (e.g. missing API key). */
export class AssistantUnavailableError extends Error {
  constructor() {
    super("Assistant is not connected in this build.");
    this.name = "AssistantUnavailableError";
  }
}

/** The server answered with an error the student should see. */
export class AssistantRequestError extends Error {
  constructor(
    readonly code: AssistantErrorCode | "network",
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "AssistantRequestError";
  }
}

/** A review/confirm call failed. `stale` means nothing was booked and the offer is dead. */
export class BookingRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "BookingRequestError";
  }
  get stale() {
    return this.status === 409 || this.status === 404;
  }
}

/** Only student and assistant text is sent; cards and notices stay in the browser. */
export function toTranscript(history: readonly ChatMessage[]): TranscriptMessage[] {
  return history
    .filter((m): m is Extract<ChatMessage, { role: "user" | "assistant" }> => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role, text: m.text }))
    .slice(-30);
}

async function readError(res: Response): Promise<{ code?: string; message?: string }> {
  try {
    return ((await res.json()) as AssistantErrorBody).error ?? {};
  } catch {
    return {};
  }
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new BookingRequestError("network", "Couldn’t reach CampusDesk. Nothing was booked — please try again.", 0);
  }
  if (res.ok) return (await res.json()) as T;
  const err = await readError(res);
  throw new BookingRequestError(err.code ?? "error", err.message ?? "Something went wrong. Nothing was booked.", res.status);
}

export const apiTransport: ChatTransport = {
  async send(history, signal) {
    let res: Response;
    try {
      res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: toTranscript(history) }),
        signal,
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new AssistantRequestError("network", "Couldn’t reach CampusDesk. Check your connection and try again.", true);
    }
    if (res.ok) return (await res.json()) as AssistantTurn;
    const err = await readError(res);
    if (err.code === "assistant_unconfigured") throw new AssistantUnavailableError();
    throw new AssistantRequestError(
      (err.code as AssistantErrorCode) ?? "assistant_failed",
      err.message ?? "The assistant couldn’t respond.",
      res.status >= 500 || res.status === 429,
    );
  },
  review: (roomId) => postJson<Offer>("/api/booking/review", { roomId }),
  confirm: (offerId, idempotencyKey) => postJson<ConfirmResult>("/api/booking/confirm", { offerId, idempotencyKey }),
};

let counter = 0;
export function messageId(prefix: string) {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

/** Stable per-card confirmation key: retries of the same click are idempotent. */
export function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
