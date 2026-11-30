import type { Metadata } from "next";
import { getRooms } from "@/lib/data/rooms";
import { RoomBrowser } from "@/components/rooms/room-browser";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Find a room" };

export default async function RoomsPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const [{ q }, rooms] = await Promise.all([searchParams, getRooms()]);
  const query = (Array.isArray(q) ? q[0] : q) ?? "";

  return (
    <div className="space-y-6">
      <header>
        <h2 className="font-display text-[34px] leading-tight tracking-tight">Find a room</h2>
        <p className="mt-1 max-w-xl text-[14px] text-muted-foreground">
          Browse the simulated inventory. To book, describe what you need to the assistant — you’ll always review the
          exact offer before anything is reserved.
        </p>
      </header>
      {/* Re-mount when the global search changes the query. */}
      <RoomBrowser key={query} rooms={rooms} initialQuery={query} />
    </div>
  );
}
