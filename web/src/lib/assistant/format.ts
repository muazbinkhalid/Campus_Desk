import { FEATURE_LABELS } from "@/lib/rooms";
import type { RequestDraft } from "./schema";

function addMinutes(hhmm: string, minutes: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export function formatDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Human summary of the parts of a request that are known. */
export function requestSummary(req: RequestDraft): string[] {
  const parts: string[] = [];
  if (req.date) parts.push(formatDate(req.date));
  if (req.start_time && req.duration_minutes) parts.push(`${req.start_time}–${addMinutes(req.start_time, req.duration_minutes)}`);
  else if (req.start_time) parts.push(`from ${req.start_time}`);
  else if (req.duration_minutes) parts.push(formatDuration(req.duration_minutes));
  if (req.attendees) parts.push(req.attendees === 1 ? "1 person" : `${req.attendees} people`);
  if (req.building) parts.push(req.building);
  if (req.features.length) parts.push(req.features.map((f) => FEATURE_LABELS[f]).join(", "));
  return parts;
}
