import { describe, expect, it } from "vitest";
import { MAX_DRAWN_SEATS, faceTowards, furnitureLayout, isCutaway, roomDims, wallDefs, type RoomSpec } from "./layout";

const spec = (over: Partial<RoomSpec> = {}): RoomSpec => ({
  layout: "group",
  capacity: 6,
  features: [],
  tone: "sand",
  detail: "card",
  ...over,
});

describe("furnitureLayout", () => {
  it("draws one chair per seat up to the layout cap", () => {
    expect(furnitureLayout(spec({ capacity: 6 })).seats).toHaveLength(6);
    expect(furnitureLayout(spec({ layout: "seminar", capacity: 40 })).seats).toHaveLength(MAX_DRAWN_SEATS.seminar);
    expect(furnitureLayout(spec({ layout: "focus", capacity: 1 })).seats).toHaveLength(1);
  });

  it("keeps every chair inside the room footprint", () => {
    for (const layout of ["focus", "pod", "group", "seminar"] as const) {
      const s = spec({ layout, capacity: 12 });
      const { w, d } = roomDims(s);
      for (const seat of furnitureLayout(s).seats) {
        expect(Math.abs(seat.x)).toBeLessThan(w / 2);
        expect(Math.abs(seat.z)).toBeLessThan(d / 2);
      }
    }
  });

  it("turns every chair to face its table", () => {
    for (const layout of ["focus", "pod", "group", "seminar"] as const) {
      const { table, seats } = furnitureLayout(spec({ layout, capacity: 8 }));
      for (const s of seats) {
        // Chair front is local -z rotated by s.rotation.
        const fx = -Math.sin(s.rotation);
        const fz = -Math.cos(s.rotation);
        const toTableX = layout === "pod" ? table.x - s.x : 0;
        const toTableZ = table.z - s.z;
        expect(fx * toTableX + fz * toTableZ).toBeGreaterThan(0);
      }
    }
  });
});

describe("faceTowards", () => {
  it("returns 0 when the target is straight ahead along -z", () => {
    expect(faceTowards(0, 1, 0, 0)).toBeCloseTo(0);
  });
});

describe("isCutaway", () => {
  const walls = wallDefs(5, 4);
  const byKey = Object.fromEntries(walls.map((w) => [w.key, w]));

  it("cuts away exactly the walls facing a corner camera", () => {
    const cam = { x: 8, z: 8 };
    expect(isCutaway(cam, byKey.front)).toBe(true);
    expect(isCutaway(cam, byKey.right)).toBe(true);
    expect(isCutaway(cam, byKey.back)).toBe(false);
    expect(isCutaway(cam, byKey.left)).toBe(false);
  });

  it("keeps all walls when viewed from inside the room", () => {
    for (const w of walls) expect(isCutaway({ x: 0, z: 0 }, w)).toBe(false);
  });
});
