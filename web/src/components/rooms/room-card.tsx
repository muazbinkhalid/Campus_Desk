import Link from "next/link";
import { ArrowUpRight, Users } from "lucide-react";
import type { Room } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import { RoomPreview } from "./room-preview";
import { FeatureChip } from "./feature-chip";
import { StatusBadge } from "./status-badge";

const TONE_BG: Record<Room["tone"], string> = {
  sand: "bg-[#efe7da]",
  sky: "bg-[#e4eaf3]",
  sage: "bg-[#e5eae0]",
  slate: "bg-[#e3e3e6]",
};

export function RoomCard({ room, className }: { room: Room; className?: string }) {
  const visible = room.features.slice(0, 3);
  const extra = room.features.length - visible.length;
  const headingId = `room-${room.id}-name`;

  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-card transition-[box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-float motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <div className={cn("relative aspect-[16/10] overflow-hidden", TONE_BG[room.tone])}>
        <RoomPreview room={room} />
        <StatusBadge status={room.status} className="pointer-events-none absolute top-3 left-3" />
        <span className="pointer-events-none absolute top-3 right-3 inline-flex h-6 items-center gap-1 rounded-full bg-ink-900/85 px-2.5 text-[11.5px] font-medium text-white backdrop-blur">
          <Users className="size-3" aria-hidden />
          <span className="sr-only">Capacity</span>
          {room.capacity}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <h3 id={headingId} className="text-[14.5px] leading-snug font-semibold tracking-tight">
          {room.name}
        </h3>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
          {room.building} · {room.floor}
        </p>
        <p className="mt-2.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground">{room.summary}</p>

        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Features">
          {visible.map((f) => (
            <li key={f}>
              <FeatureChip feature={f} />
            </li>
          ))}
          {extra > 0 && (
            <li className="inline-flex h-6 items-center rounded-full px-1.5 text-[11.5px] font-medium text-subtle-foreground">
              +{extra} more
            </li>
          )}
        </ul>

        <div className="mt-auto pt-4">
          <Link
            href={`/assistant?room=${encodeURIComponent(room.id)}`}
            className="inline-flex h-9 w-full items-center justify-between rounded-lg border border-border bg-paper-50 px-3 text-[13px] font-medium transition-colors hover:border-ink-900/15 hover:bg-paper-100"
          >
            Ask about this room
            <ArrowUpRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
            <span className="sr-only">: {room.name}</span>
          </Link>
        </div>
      </div>
    </article>
  );
}
