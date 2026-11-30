import { describe, expect, it } from "vitest";
import { filterRooms, listBuildings, type Room } from "./rooms";
import { SAMPLE_ROOMS } from "./data/sample-rooms";

const rooms: Room[] = [...SAMPLE_ROOMS];

describe("filterRooms", () => {
  it("returns every room for an empty filter", () => {
    expect(filterRooms(rooms, {})).toHaveLength(rooms.length);
  });

  it("matches multi-word queries across name, building and feature labels", () => {
    const result = filterRooms(rooms, { query: "halden whiteboard" });
    expect(result.map((r) => r.id)).toEqual(["hl-310"]);
  });

  it("is case- and whitespace-insensitive", () => {
    expect(filterRooms(rooms, { query: "  MERIDIAN  " }).every((r) => r.building === "Meridian Hall")).toBe(true);
  });

  it("requires every selected feature (never relaxes requirements)", () => {
    const result = filterRooms(rooms, { features: ["display", "video-conf"] });
    expect(result.length).toBeGreaterThan(0);
    for (const r of result) {
      expect(r.features).toEqual(expect.arrayContaining(["display", "video-conf"]));
    }
  });

  it("applies minimum capacity, building and availability together", () => {
    const result = filterRooms(rooms, { minCapacity: 8, building: "Meridian Hall", availableOnly: true });
    expect(result.map((r) => r.id)).toEqual(["mh-305"]);
  });

  it("returns an empty list rather than a substitute when nothing matches", () => {
    expect(filterRooms(rooms, { minCapacity: 50 })).toEqual([]);
  });
});

describe("listBuildings", () => {
  it("returns unique, sorted building names", () => {
    expect(listBuildings(rooms)).toEqual(["Halden Library", "Meridian Hall", "North Commons"]);
  });
});

describe("sample inventory", () => {
  it("has unique room ids", () => {
    expect(new Set(rooms.map((r) => r.id)).size).toBe(rooms.length);
  });

  it("exposes no policy or scoring fields to the student UI", () => {
    const allowed = ["id", "name", "building", "floor", "capacity", "features", "summary", "status", "layout", "tone"];
    for (const r of rooms) expect(Object.keys(r).sort()).toEqual([...allowed].sort());
  });
});
