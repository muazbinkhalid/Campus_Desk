import type { RoomFeature, RoomLayout, RoomTone } from "@/lib/rooms";

/**
 * Pure layout maths for the procedural 3D rooms. Kept free of React/Three so
 * it can be unit-tested. Units are metres; the room floor is centred on the
 * origin with x = width and z = depth.
 */

export type Detail = "hero" | "card";

export interface RoomSpec {
  layout: RoomLayout;
  capacity: number;
  features: readonly RoomFeature[];
  tone: RoomTone | "hero";
  detail: Detail;
}

export interface RoomDims {
  w: number;
  d: number;
  h: number;
}

const CARD_DIMS: Record<RoomLayout, [number, number]> = {
  focus: [3.4, 3.0],
  pod: [3.8, 3.4],
  group: [5.0, 4.0],
  seminar: [6.2, 4.8],
};

export const WALL_T = 0.12;

export function roomDims(spec: RoomSpec): RoomDims {
  if (spec.detail === "hero") return { w: 7.2, d: 5.6, h: 2.8 };
  const [w, d] = CARD_DIMS[spec.layout];
  return { w, d, h: 2.6 };
}

/** Upper bound on chairs drawn per layout so models stay readable. */
export const MAX_DRAWN_SEATS: Record<RoomLayout, number> = { focus: 2, pod: 4, group: 8, seminar: 12 };

export interface Seat {
  x: number;
  z: number;
  /** Y rotation so the chair faces its table. */
  rotation: number;
}

export interface TableSpec {
  kind: "rect" | "round" | "desk";
  x: number;
  z: number;
  w: number;
  d: number;
}

/** Y rotation that makes an object whose front is local -z face (tx, tz). */
export function faceTowards(fx: number, fz: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - fx), -(tz - fz));
}

export function furnitureLayout(spec: RoomSpec): { table: TableSpec; seats: Seat[] } {
  const { w, d } = roomDims(spec);
  const n = Math.max(1, Math.min(spec.capacity, MAX_DRAWN_SEATS[spec.layout]));

  if (spec.layout === "focus") {
    const dw = Math.min(w - 1.0, 0.9 * n + 0.6);
    const table: TableSpec = { kind: "desk", x: 0, z: -d / 2 + 0.42, w: dw, d: 0.7 };
    const seats = Array.from({ length: n }, (_, i) => {
      const x = -dw / 2 + (dw * (i + 0.5)) / n;
      const z = table.z + 0.72;
      return { x, z, rotation: faceTowards(x, z, x, table.z) };
    });
    return { table, seats };
  }

  if (spec.layout === "pod") {
    const table: TableSpec = { kind: "round", x: 0, z: 0.1, w: 1.1, d: 1.1 };
    const seats = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2 + Math.PI / 4;
      const x = table.x + Math.cos(a) * 1.0;
      const z = table.z + Math.sin(a) * 1.0;
      return { x, z, rotation: faceTowards(x, z, table.x, table.z) };
    });
    return { table, seats };
  }

  // group / seminar: rectangular table with chairs along both long sides.
  const hero = spec.detail === "hero";
  const perSide = Math.ceil(n / 2);
  const tw = Math.max(1.4, perSide * 0.72);
  const td = spec.layout === "seminar" ? 1.1 : 1.0;
  const table: TableSpec = { kind: "rect", x: hero ? -0.7 : 0, z: hero ? 0.35 : 0.15, w: tw, d: td };
  const seats: Seat[] = [];
  for (let i = 0; i < n; i++) {
    const side = i < perSide ? -1 : 1;
    const idx = side < 0 ? i : i - perSide;
    const count = side < 0 ? perSide : n - perSide;
    const x = table.x - tw / 2 + (tw * (idx + 0.5)) / count;
    const z = table.z + side * (td / 2 + 0.42);
    seats.push({ x, z, rotation: faceTowards(x, z, x, table.z) });
  }
  return { table, seats };
}

export type WallKey = "back" | "front" | "left" | "right";

export interface WallDef {
  key: WallKey;
  /** Centre of the wall slab on the floor plane (x, z). */
  position: [number, number];
  rotationY: number;
  length: number;
  /** Unit vector pointing out of the room. */
  outward: [number, number];
}

/**
 * Four walls whose *local* +z faces into the room, so fixtures can be placed
 * on the inner face at z = WALL_T / 2.
 */
export function wallDefs(w: number, d: number, t = WALL_T): WallDef[] {
  return [
    { key: "back", position: [0, -d / 2 - t / 2], rotationY: 0, length: w + 2 * t, outward: [0, -1] },
    { key: "front", position: [0, d / 2 + t / 2], rotationY: Math.PI, length: w + 2 * t, outward: [0, 1] },
    { key: "left", position: [-w / 2 - t / 2, 0], rotationY: Math.PI / 2, length: d, outward: [-1, 0] },
    { key: "right", position: [w / 2 + t / 2, 0], rotationY: -Math.PI / 2, length: d, outward: [1, 0] },
  ];
}

/**
 * A wall is cut away (dollhouse view) when the camera sits outside it, i.e.
 * the wall stands between the viewer and the room's interior.
 */
export function isCutaway(cam: { x: number; z: number }, wall: WallDef, margin = 0.05): boolean {
  const dx = cam.x - wall.position[0];
  const dz = cam.z - wall.position[1];
  return dx * wall.outward[0] + dz * wall.outward[1] > margin;
}
