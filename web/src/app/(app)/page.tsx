import { getRooms } from "@/lib/data/rooms";
import { getMyBookings } from "@/lib/data/bookings";
import { campusToday } from "@/server/assistant/request";
import { HeroSection } from "@/components/hero/hero-section";
import { RoomCard } from "@/components/rooms/room-card";
import { ChatPanel } from "@/components/chat/chat-panel";
import { SectionHeader } from "@/components/dashboard/section-header";
import { BookingFlow } from "@/components/dashboard/booking-flow";
import { UpcomingBookings } from "@/components/dashboard/upcoming-bookings";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [rooms, bookings] = await Promise.all([getRooms(), getMyBookings()]);
  const today = campusToday(process.env.CAMPUS_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone).date;
  const free = rooms.filter((r) => r.status === "available");
  // Outside opening hours nothing is free "now"; show rooms anyway with their status.
  const shown = (free.length ? free : rooms).slice(0, 3);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,380px)] xl:gap-7">
      <div className="min-w-0 space-y-9">
        <HeroSection rooms={rooms} />

        <section aria-labelledby="available-title">
          <SectionHeader
            id="available-title"
            title={free.length ? "Available now" : "Rooms on campus"}
            description={free.length ? "A selection of simulated rooms that are free at the moment." : "Rooms are closed right now — ask the assistant to plan ahead."}
            href="/rooms"
            linkLabel="View all rooms"
          />
          <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {shown.map((room, i) => (
              <RoomCard key={room.id} room={room} className={i === 2 ? "sm:hidden 2xl:flex" : undefined} />
            ))}
          </div>
        </section>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <UpcomingBookings bookings={bookings} today={today} />
          <BookingFlow />
        </div>
      </div>

      <aside
        aria-label="Assistant"
        className="h-[620px] xl:sticky xl:top-[calc(var(--topbar-height)+2rem)] xl:h-[calc(100dvh-var(--topbar-height)-4rem)]"
      >
        <ChatPanel className="h-full" showWorkflow={false} />
      </aside>
    </div>
  );
}
