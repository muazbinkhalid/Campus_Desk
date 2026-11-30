import { z } from "zod";
import { ROOM_FEATURES } from "@/lib/rooms";

/**
 * Contracts shared by the browser and the /api/assistant route.
 * Everything crossing the network boundary is validated with these schemas.
 */

export const REQUIRED_FIELDS = ["date", "start_time", "duration_minutes", "attendees"] as const;
export type RequiredField = (typeof REQUIRED_FIELDS)[number];

export const FIELD_LABELS: Record<RequiredField, string> = {
  date: "Date",
  start_time: "Start time",
  duration_minutes: "Duration",
  attendees: "Number of people",
};

/** The student's requirements as understood so far. Null = not yet known. */
export const RequestDraftSchema = z.object({
  date: z.string().nullable(), // YYYY-MM-DD
  start_time: z.string().nullable(), // HH:MM, 24h
  duration_minutes: z.number().int().nullable(),
  attendees: z.number().int().nullable(),
  building: z.string().nullable(),
  features: z.array(z.enum(ROOM_FEATURES)),
});
export type RequestDraft = z.infer<typeof RequestDraftSchema>;

export const EMPTY_REQUEST: RequestDraft = {
  date: null,
  start_time: null,
  duration_minutes: null,
  attendees: null,
  building: null,
  features: [],
};

export const MAX_MESSAGES = 30;
export const MAX_MESSAGE_CHARS = 2000;

export const TranscriptMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
});
export type TranscriptMessage = z.infer<typeof TranscriptMessageSchema>;

/** The browser sends only the transcript; request state lives in the booking engine. */
export const AssistantRequestBodySchema = z
  .object({
    messages: z.array(TranscriptMessageSchema).min(1).max(MAX_MESSAGES),
  })
  // Zod still runs refinements after a failed `.min(1)`, so guard the empty case.
  .refine((b) => b.messages.at(-1)?.role === "user", {
    message: "The last message must come from the student.",
    path: ["messages"],
  });
export type AssistantRequestBody = z.infer<typeof AssistantRequestBodySchema>;

/** A room that meets every stated requirement. Never a booking. */
export interface Suggestion {
  id: string;
  name: string;
  building: string;
  floor: string;
  capacity: number;
  features: (typeof ROOM_FEATURES)[number][];
}

export type TurnStatus = "clarifying" | "suggestions" | "no_match" | "info";

export interface AssistantTurn {
  reply: string;
  status: TurnStatus;
  request: RequestDraft | null;
  /** Increments whenever the request changes; older suggestions become stale. */
  version: number;
  missing: RequiredField[];
  /** Deterministic validation problems (e.g. a date in the past). */
  issues: string[];
  suggestions: Suggestion[];
  /** True when this turn changed a request that already had suggestions. */
  superseded: boolean;
  /** The student asked to book in chat; booking requires the Confirm button on a review. */
  confirmUnavailable: boolean;
}

export type AssistantErrorCode =
  | "invalid_request"
  | "rate_limited"
  | "assistant_unconfigured"
  | "assistant_refused"
  | "assistant_failed"
  | "upstream_unavailable"
  | "forbidden";

export interface AssistantErrorBody {
  error: { code: AssistantErrorCode; message: string };
}
