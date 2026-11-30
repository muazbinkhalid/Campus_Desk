/**
 * Room display model.
 *
 * These types describe what the *student interface* is allowed to show about
 * a room. They intentionally contain no policy scores, ranking weights or
 * future stock projections — those belong to the backend policy engine and
 * the developer inspector, never to the student UI.
 */

export const ROOM_FEATURES = [
  "whiteboard",
  "display",
  "power",
  "quiet",
  "natural-light",
  "accessible",
  "video-conf",
] as const;

export type RoomFeature = (typeof ROOM_FEATURES)[number];

export const FEATURE_LABELS: Record<RoomFeature, string> = {
  whiteboard: "Whiteboard",
  display: "Display screen",
  power: "Power at every seat",
  quiet: "Quiet zone",
  "natural-light": "Natural light",
  accessible: "Step-free access",
  "video-conf": "Video conferencing",
};

/** Visual layout archetype, used only to draw the room illustration. */
export type RoomLayout = "focus" | "pod" | "group" | "seminar";

/** Palette used only for the room illustration. */
export type RoomTone = "sage" | "sky" | "sand" | "slate";

/** Current simulated status. No forward-looking availability is exposed. */
export type RoomStatus = "available" | "in-use" | "closed";

export interface Room {
  id: string;
  name: string;
  building: string;
  floor: string;
  capacity: number;
  features: RoomFeature[];
  summary: string;
  status: RoomStatus;
  layout: RoomLayout;
  tone: RoomTone;
}

export interface RoomFilter {
  query?: string;
  minCapacity?: number;
  building?: string;
  features?: RoomFeature[];
  availableOnly?: boolean;
}

/**
 * Pure, presentation-level filtering of rooms already returned to the client.
 * This is *not* booking policy: it never decides eligibility, ranks offers or
 * relaxes requirements. It only narrows what is displayed.
 */
export function filterRooms(rooms: readonly Room[], filter: RoomFilter): Room[] {
  const q = filter.query?.trim().toLowerCase() ?? "";
  const features = filter.features ?? [];

  return rooms.filter((room) => {
    if (q) {
      const haystack = [
        room.name,
        room.building,
        room.floor,
        room.summary,
        ...room.features.map((f) => FEATURE_LABELS[f]),
      ]
        .join(" ")
        .toLowerCase();
      if (!q.split(/\s+/).every((term) => haystack.includes(term))) return false;
    }
    if (filter.minCapacity && room.capacity < filter.minCapacity) return false;
    if (filter.building && room.building !== filter.building) return false;
    if (features.length && !features.every((f) => room.features.includes(f))) return false;
    if (filter.availableOnly && room.status !== "available") return false;
    return true;
  });
}

export function listBuildings(rooms: readonly Room[]): string[] {
  return Array.from(new Set(rooms.map((r) => r.building))).sort();
}
