import { BadgeCheck, CalendarClock, MapPin, Users } from "lucide-react";
import { formatDate } from "@/lib/assistant/format";
import type { Receipt } from "@/lib/booking/types";
import { cn } from "@/lib/utils";

/**
 * A booking receipt. Rendered only from data the engine read back after the
 * booking was committed, so it always reflects what is actually stored.
 */
export function ReceiptCard({
  receipt,
  compact = false,
  action,
  className,
}: {
  receipt: Receipt;
  compact?: boolean;
  action?: React.ReactNode;
  className?: string;
}) {
  const booked = new Date(receipt.booked_at);
  return (
    <article
      aria-label={`Booking receipt ${receipt.code}`}
      className={cn("rounded-2xl border border-success/25 bg-card p-4 shadow-xs", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-success uppercase">
            <BadgeCheck className="size-3.5" aria-hidden />
            Booking confirmed
          </p>
          <h3 className="mt-1 truncate text-[15px] font-semibold tracking-tight">{receipt.room.name}</h3>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[10.5px] tracking-wide text-subtle-foreground uppercase">Receipt</p>
          <p className="font-mono text-[13px] font-semibold tracking-tight">{receipt.code}</p>
        </div>
      </div>
      <dl className={cn("mt-3 grid gap-2 text-[12.5px]", !compact && "sm:grid-cols-3")}>
        <div className="flex items-center gap-2">
          <dt className="sr-only">When</dt>
          <CalendarClock className="size-3.5 text-subtle-foreground" aria-hidden />
          <dd>
            {formatDate(receipt.date)} · {receipt.start_time}–{receipt.end_time}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Where</dt>
          <MapPin className="size-3.5 text-subtle-foreground" aria-hidden />
          <dd>
            {receipt.room.building} · {receipt.room.floor}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="sr-only">Group</dt>
          <Users className="size-3.5 text-subtle-foreground" aria-hidden />
          <dd>
            {receipt.attendees} {receipt.attendees === 1 ? "person" : "people"}
          </dd>
        </div>
      </dl>
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-2.5 text-[11.5px] text-subtle-foreground">
        <span>
          Saved{" "}
          {Number.isNaN(booked.getTime())
            ? ""
            : booked.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{" "}
          · Simulated inventory
        </span>
        {action}
      </div>
    </article>
  );
}
