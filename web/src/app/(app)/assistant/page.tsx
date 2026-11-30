import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { getRooms } from "@/lib/data/rooms";
import { ChatPanel } from "@/components/chat/chat-panel";
import { RoomCard } from "@/components/rooms/room-card";
import { BookingFlow } from "@/components/dashboard/booking-flow";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Assistant" };

const GUARANTEES = [
  "A suggested room is not a booking.",
  "Availability is checked again at the moment you confirm.",
  "If a requirement can’t be met, you’re asked — it’s never silently relaxed.",
  "Changing your request replaces the previous review.",
];

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ room?: string | string[] }> }) {
  const [{ room: roomParam }, rooms] = await Promise.all([searchParams, getRooms()]);
  const roomId = Array.isArray(roomParam) ? roomParam[0] : roomParam;
  const room = rooms.find((r) => r.id === roomId);
  const initialDraft = room ? `I'm interested in ${room.name} in ${room.building}. ` : "";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="h-[640px] lg:h-[calc(100dvh-var(--topbar-height)-4rem)]">
        <ChatPanel key={room?.id ?? "none"} variant="page" initialDraft={initialDraft} />
      </div>

      <aside className="space-y-4" aria-label="Booking guidance">
        {room && (
          <div>
            <p className="mb-2 text-[11.5px] font-medium tracking-[0.06em] text-subtle-foreground uppercase">Room you’re asking about</p>
            <RoomCard room={room} />
          </div>
        )}
        <section aria-labelledby="guarantees-title" className="rounded-2xl border border-border bg-card p-5 shadow-card">
          <h2 id="guarantees-title" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <ShieldCheck className="size-4 text-success" aria-hidden />
            Booking guarantees
          </h2>
          <ul className="mt-3 space-y-2.5">
            {GUARANTEES.map((g) => (
              <li key={g} className="flex gap-2.5 text-[13px] leading-relaxed text-muted-foreground">
                <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-ink-500" />
                {g}
              </li>
            ))}
          </ul>
        </section>
        {!room && <BookingFlow />}
      </aside>
    </div>
  );
}
