import type { AssistantTurn } from "./schema";
import type { Offer, Receipt } from "@/lib/booking/types";
import { formatDate } from "./format";

/** Plain-language text for speech synthesis, built from the same data the cards show. */

const spokenDate = formatDate;

export function turnSpeech(text: string, turn?: AssistantTurn): string {
  if (!turn || turn.status !== "suggestions" || turn.suggestions.length === 0) return text;
  const names = turn.suggestions.map((s) => `${s.name}, ${s.capacity} seats`).join("; ");
  return `${text} Options: ${names}.`;
}

export function reviewSpeech(offer: Offer): string {
  return (
    `Review, not yet booked: ${offer.room.name} in ${offer.room.building}, ${offer.room.floor}. ` +
    `${spokenDate(offer.date)}, ${offer.start_time} to ${offer.end_time}, for ${offer.attendees} ` +
    `${offer.attendees === 1 ? "person" : "people"}. Press Confirm booking to book it.`
  );
}

export function receiptSpeech(receipt: Receipt): string {
  const code = receipt.code.split("").join(" ");
  return (
    `Booking confirmed. ${receipt.room.name} in ${receipt.room.building}, ${spokenDate(receipt.date)}, ` +
    `${receipt.start_time} to ${receipt.end_time}. Receipt code ${code}.`
  );
}
