import "server-only";
import type { Receipt } from "@/lib/booking/types";
import { demoStudentId, engine } from "@/server/engine-client";

/** The demo student's bookings, read back from the engine. Null when the engine is unreachable. */
export async function getMyBookings(): Promise<Receipt[] | null> {
  try {
    return await engine.bookings(demoStudentId());
  } catch (err) {
    console.error(JSON.stringify({ event: "bookings.unavailable", error: String(err) }));
    return null;
  }
}
