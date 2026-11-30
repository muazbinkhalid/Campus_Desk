import { z } from "zod";
import { ROOM_FEATURES } from "@/lib/rooms";
import type { RequestDraft, TranscriptMessage } from "@/lib/assistant/schema";

/** Contract between the route handler and the Claude interpreter (no SDK import). */

export function interpretationSchema(buildings: readonly [string, ...string[]]) {
  return z.object({
    intent: z.enum(["booking_request", "general_question", "off_topic"]),
    reply: z.string(),
    request: z.object({
      date: z.string().nullable(),
      start_time: z.string().nullable(),
      duration_minutes: z.number().int().nullable(),
      attendees: z.number().int().nullable(),
      building: z.enum(buildings).nullable(),
      features: z.array(z.enum(ROOM_FEATURES)),
    }),
    student_is_confirming: z.boolean(),
  });
}
export type Interpretation = z.infer<ReturnType<typeof interpretationSchema>>;

export class InterpretError extends Error {
  constructor(
    readonly kind: "unconfigured" | "refused" | "invalid_output" | "rate_limited" | "upstream",
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "InterpretError";
  }
}

export interface InterpretInput {
  messages: TranscriptMessage[];
  current: RequestDraft | null;
  today: { date: string; weekday: string };
  timeZone: string;
  buildings: readonly [string, ...string[]];
}

export type Interpreter = (input: InterpretInput, signal?: AbortSignal) => Promise<Interpretation>;

