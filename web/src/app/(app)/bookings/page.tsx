import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptText, ServerCrash } from "lucide-react";
import { EmptyState } from "@/components/states/states";
import { ReceiptCard } from "@/components/booking/receipt-card";
import { getMyBookings } from "@/lib/data/bookings";
import { campusToday } from "@/server/assistant/request";

export const metadata: Metadata = { title: "My bookings" };
export const dynamic = "force-dynamic";

export default async function BookingsPage() {
  const bookings = await getMyBookings();
  const today = campusToday(process.env.CAMPUS_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone).date;
  const upcoming = (bookings ?? []).filter((b) => b.date >= today);
  const past = (bookings ?? []).filter((b) => b.date < today).reverse();

  return (
    <div className="space-y-6">
      <header>
        <h2 className="font-display text-[34px] leading-tight tracking-tight">My bookings</h2>
        <p className="mt-1 max-w-xl text-[14px] text-muted-foreground">
          Every booking here has a receipt, issued only after it was saved and read back from the booking database.
        </p>
      </header>

      {bookings === null ? (
        <div className="rounded-2xl border border-border bg-card shadow-card">
          <EmptyState
            className="py-20"
            icon={ServerCrash}
            title="Bookings unavailable"
            description="The booking engine isn’t reachable right now. Nothing has been lost — please try again shortly."
          />
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card shadow-card">
          <EmptyState
            className="py-20"
            icon={ReceiptText}
            title="You have no bookings"
            description="Ask the assistant for a room. You’ll review the exact offer, confirm it, and your receipt will appear here."
            action={
              <Link
                href="/assistant"
                className="inline-flex h-9 items-center rounded-lg bg-ink-900 px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-ink-800"
              >
                Start a request
              </Link>
            }
          />
        </div>
      ) : (
        <>
          <section aria-labelledby="upcoming-heading" className="space-y-3">
            <h3 id="upcoming-heading" className="text-[15px] font-semibold tracking-tight">
              Upcoming <span className="font-normal text-muted-foreground">({upcoming.length})</span>
            </h3>
            {upcoming.length ? (
              <ul className="grid gap-3 lg:grid-cols-2">
                {upcoming.map((b) => (
                  <li key={b.booking_id}>
                    <ReceiptCard receipt={b} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-muted-foreground">No upcoming bookings.</p>
            )}
          </section>
          {past.length > 0 && (
            <section aria-labelledby="past-heading" className="space-y-3">
              <h3 id="past-heading" className="text-[15px] font-semibold tracking-tight">
                Past
              </h3>
              <ul className="grid gap-3 opacity-80 lg:grid-cols-2">
                {past.map((b) => (
                  <li key={b.booking_id}>
                    <ReceiptCard receipt={b} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
