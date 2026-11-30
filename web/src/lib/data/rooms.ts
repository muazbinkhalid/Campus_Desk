import "server-only";
import type { Room } from "@/lib/rooms";
import { engine } from "@/server/engine-client";

/**
 * Read-only room inventory for server components, from the booking engine
 * (simulated inventory with each room's current status). Throws when the
 * engine is unavailable so the route's error boundary can show a clear state.
 */
export async function getRooms(): Promise<Room[]> {
  return engine.rooms();
}
