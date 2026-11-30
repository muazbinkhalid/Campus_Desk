import Link from "next/link";
import { CalendarX2, ServerCrash } from "lucide-react";
import { EmptyState } from "@/components/states/states";
import { ReceiptCard } from "@/components/booking/receipt-card";
import type { Receipt } from "@/lib/booking/types";

/** Upcoming confirmed bookings (read back from the booking engine). */
export function UpcomingBookings({ bookings, today }: { bookings: Receipt[] | null; today: string }) {
  const upcoming = (bookings ?? []).filter((b) => b.date >= today).slice(0, 3);
  return (
    <section aria-labelledby="upcoming-title" className="flex flex-col rounded-2xl border border-border bg-card shadow-card">
      <div className="flex items-end justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 id="upcoming-title" className="text-[15px] font-semibold tracking-tight">
            Upcoming bookings
          </h2>
          <p className="mt-1 text-[13px] text-muted-foreground">Confirmed bookings with receipts.</p>
        </div>
        {upcoming.length > 0 && (
          <Link href="/bookings" className="text-[13px] font-medium text-electric hover:underline">
            View all
          </Link>
        )}
      </div>
      {bookings === null ? (
        <EmptyState
          className="flex-1"
          icon={ServerCrash}
          title="Bookings unavailable"
          description="The booking engine isn’t reachable right now. Your bookings are safe; try again shortly."
        />
      ) : upcoming.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon={CalendarX2}
          title="No bookings yet"
          description="When you confirm an exact review, the booking and its receipt will show up here."
          action={
            <Link
              href="/assistant"
              className="inline-flex h-9 items-center rounded-lg bg-ink-900 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-ink-800"
            >
              Start a request
            </Link>
          }
        />
      ) : (
        <ul className="space-y-3 p-4">
          {upcoming.map((b) => (
            <li key={b.booking_id}>
              <ReceiptCard receipt={b} compact />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
