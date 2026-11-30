import { describe, expect, it } from "vitest";
import { campusToday, claimsBooking, guardReply } from "./request";

describe("booking-claim guard", () => {
  it.each([
    "Great news — your room is booked for 2pm!",
    "I've booked it for you.",
    "Your booking is confirmed.",
    "Done, Reading Room 204 has been reserved.",
  ])("replaces claims: %s", (text) => {
    expect(claimsBooking(text)).toBe(true);
    expect(guardReply(text).replaced).toBe(true);
  });

  it.each([
    "Nothing is booked until you confirm an exact review.",
    "Once you confirm, the room will be booked.",
    "How many people will attend?",
    "The room isn't booked yet.",
  ])("allows safe text: %s", (text) => {
    expect(claimsBooking(text)).toBe(false);
  });

  it("caps reply length and never returns an empty reply", () => {
    expect(guardReply("x".repeat(5000)).reply).toHaveLength(1200);
    expect(guardReply("   ").reply.length).toBeGreaterThan(0);
  });
});

describe("campusToday", () => {
  it("resolves the date in the campus time zone", () => {
    const instant = new Date("2026-11-30T22:30:00Z");
    expect(campusToday("UTC", instant).date).toBe("2026-11-30");
    expect(campusToday("Asia/Karachi", instant).date).toBe("2026-12-01");
  });
});
