import {
  AssistantRequestBodySchema,
  EMPTY_REQUEST,
  type AssistantErrorBody,
  type AssistantErrorCode,
  type AssistantTurn,
  type RequestDraft,
  type TurnStatus,
} from "@/lib/assistant/schema";
import type { RequestEvaluation } from "@/lib/booking/types";
import { InterpretError, type Interpreter } from "./interpret-types";
import { campusToday, guardReply } from "./request";

/**
 * Dependencies are injected so the handler can be tested without a model,
 * a booking engine or Next.js request context.
 */
export interface AssistantHandlerDeps {
  interpret: Interpreter;
  /** Building names from the engine's inventory. */
  buildings: () => Promise<string[]>;
  /** Live engine session (created on first use). */
  session: () => Promise<{ id: string; request: RequestDraft; version: number }>;
  resetSession: (id: string) => Promise<unknown>;
  updateRequest: (id: string, request: RequestDraft) => Promise<RequestEvaluation>;
  timeZone: string;
  allow: (key: string) => boolean;
  sameOrigin?: (req: Request) => boolean;
  now?: () => Date;
}

function errorResponse(status: number, code: AssistantErrorCode, message: string) {
  const body: AssistantErrorBody = { error: { code, message } };
  return Response.json(body, { status });
}

const INTERPRET_ERRORS: Record<InterpretError["kind"], [number, AssistantErrorCode, string]> = {
  unconfigured: [503, "assistant_unconfigured", "The assistant is not configured on this server."],
  refused: [422, "assistant_refused", "The assistant couldn’t help with that message. Try rephrasing your request."],
  invalid_output: [502, "assistant_failed", "The assistant returned an unexpected response. Please try again."],
  rate_limited: [503, "upstream_unavailable", "The assistant is busy right now. Please try again in a moment."],
  upstream: [502, "upstream_unavailable", "The assistant is temporarily unavailable. Please try again."],
};

const ENGINE_DOWN: [number, AssistantErrorCode, string] = [
  503,
  "upstream_unavailable",
  "The booking engine is unavailable right now. Nothing was booked.",
];

function clientKey(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/**
 * POST /api/assistant — one student turn.
 * The model interprets; the booking engine validates, versions and finds
 * candidates. Nothing here can create a booking.
 */
export function createAssistantHandler(deps: AssistantHandlerDeps) {
  return async function POST(req: Request): Promise<Response> {
    const started = Date.now();
    if (deps.sameOrigin && !deps.sameOrigin(req)) return errorResponse(403, "invalid_request", "Cross-site requests are not allowed.");
    if (!deps.allow(clientKey(req))) {
      return errorResponse(429, "rate_limited", "Too many messages. Please wait a minute and try again.");
    }

    let json: unknown;
    try {
      json = await req.json();
    } catch {
      return errorResponse(400, "invalid_request", "Request body must be JSON.");
    }
    const parsedBody = AssistantRequestBodySchema.safeParse(json);
    if (!parsedBody.success) {
      return errorResponse(400, "invalid_request", parsedBody.error.issues[0]?.message ?? "Invalid request.");
    }
    const { messages } = parsedBody.data;

    let session: { id: string; request: RequestDraft; version: number };
    let buildingList: string[];
    try {
      [session, buildingList] = await Promise.all([deps.session(), deps.buildings()]);
      // A new conversation starts from an empty request; this also invalidates old reviews.
      if (messages.length === 1 && session.version > 0) {
        await deps.resetSession(session.id);
        session = { ...session, request: { ...EMPTY_REQUEST } };
      }
    } catch (err) {
      console.error(JSON.stringify({ event: "assistant.engine_unavailable", error: String(err) }));
      return errorResponse(...ENGINE_DOWN);
    }
    if (buildingList.length === 0) return errorResponse(...ENGINE_DOWN);

    const today = campusToday(deps.timeZone, deps.now?.() ?? new Date());
    let interpretation;
    try {
      interpretation = await deps.interpret(
        { messages, current: session.request, today, timeZone: deps.timeZone, buildings: buildingList as [string, ...string[]] },
        req.signal,
      );
    } catch (err) {
      if (err instanceof InterpretError) {
        console.warn(JSON.stringify({ event: "assistant.error", kind: err.kind, message: err.message }));
        const [status, code, message] = INTERPRET_ERRORS[err.kind];
        return errorResponse(status, code, message);
      }
      console.error("[assistant] unexpected failure", err);
      return errorResponse(500, "assistant_failed", "Something went wrong. Nothing was booked.");
    }

    let evaluation: RequestEvaluation;
    try {
      evaluation = await deps.updateRequest(session.id, interpretation.request);
    } catch (err) {
      console.error(JSON.stringify({ event: "assistant.engine_error", error: String(err) }));
      return errorResponse(...ENGINE_DOWN);
    }

    const booking = interpretation.intent === "booking_request";
    const status: TurnStatus = booking ? evaluation.status : "info";
    const guarded = guardReply(interpretation.reply);
    if (guarded.replaced) console.warn(JSON.stringify({ event: "assistant.reply_replaced", reason: "booking_claim" }));

    // Only the engine knows the match result, so this code — not the model — states it.
    const resultSentence =
      status === "suggestions"
        ? "Here are the rooms that meet every requirement — choose one to review."
        : status === "no_match"
          ? "No room meets all of these requirements — which one would you like to change?"
          : "";

    const turn: AssistantTurn = {
      reply: [guarded.reply, resultSentence].filter(Boolean).join(" "),
      status,
      request: evaluation.request,
      version: evaluation.version,
      missing: booking ? evaluation.missing : [],
      issues: evaluation.issues,
      suggestions: status === "suggestions" ? evaluation.candidates : [],
      superseded: evaluation.superseded,
      confirmUnavailable: interpretation.student_is_confirming,
    };

    console.info(
      JSON.stringify({
        event: "assistant.turn",
        status,
        version: turn.version,
        missing: turn.missing.length,
        suggestions: turn.suggestions.length,
        ms: Date.now() - started,
      }),
    );
    return Response.json(turn);
  };
}

/** GET /api/assistant — configuration probe. Reveals no secrets and makes no model call. */
export function createStatusHandler(info: () => { provider: string; configured: boolean }) {
  return function GET(): Response {
    return Response.json(info(), { headers: { "cache-control": "no-store" } });
  };
}
