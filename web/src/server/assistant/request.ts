/**
 * Model-output safeguards that run in the Next.js server. Booking rules,
 * request versioning and room matching live in the booking engine (backend/).
 */

/**
 * Last-line guard: the assistant can never tell a student that something was
 * booked: only the Confirm button on an exact review can book. Replaces such replies.
 */
const BOOKING_CLAIM =
  /\b(?:i(?:'|’)ve|i have|we(?:'|’)ve|we have|has been|have been|is now|is|are now|are|got you)\s+(?:successfully\s+|all\s+)?(?:booked|reserved|confirmed|held)\b|\bbooking (?:is |has been )?confirmed\b|\breservation (?:is |has been )?confirmed\b|\bi(?:'|’)ll book\b|\bi(?:'|’)ve booked\b|\bbooked (?:it|that|the room) for you\b/i;
/** Sentences that are negated or conditional are not claims ("Nothing is booked until…"). */
const NOT_A_CLAIM = /\b(?:nothing|not|never|no|until|unless|before|once|after|if|when|will|would|can|could|cannot|can(?:'|’)t|isn(?:'|’)t|aren(?:'|’)t|hasn(?:'|’)t|haven(?:'|’)t|won(?:'|’)t)\b/i;

export function claimsBooking(text: string): boolean {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .some((sentence) => BOOKING_CLAIM.test(sentence) && !NOT_A_CLAIM.test(sentence));
}

export function guardReply(reply: string): { reply: string; replaced: boolean } {
  const trimmed = reply.trim().slice(0, 1200);
  if (claimsBooking(trimmed)) {
    return {
      reply: "Nothing has been booked. I can help you describe the room you need; bookings require an exact review and your explicit confirmation.",
      replaced: true,
    };
  }
  return { reply: trimmed || "Could you tell me a bit more about the room you need?", replaced: false };
}

/** Today's date (YYYY-MM-DD) and weekday in the campus time zone. */
export function campusToday(timeZone: string, now = new Date()): { date: string; weekday: string } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const weekday = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "long" }).format(now);
  return { date: parts, weekday };
}
