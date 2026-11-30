import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SAMPLE_ROOMS } from "@/lib/data/sample-rooms";
import { RoomBrowser } from "./room-browser";

describe("RoomBrowser", () => {
  it("lists all rooms and filters by building", async () => {
    const user = userEvent.setup();
    render(<RoomBrowser rooms={[...SAMPLE_ROOMS]} />);
    expect(screen.getAllByRole("article")).toHaveLength(SAMPLE_ROOMS.length);

    const building = screen.getByRole("group", { name: "Building" });
    await user.click(within(building).getByRole("button", { name: "North Commons" }));
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(2);
    expect(within(building).getByRole("button", { name: "North Commons" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows an empty state and can clear filters", async () => {
    const user = userEvent.setup();
    render(<RoomBrowser rooms={[...SAMPLE_ROOMS]} initialQuery="no such room" />);
    expect(screen.getByText("No rooms match these filters")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /clear filters/i })[0]);
    expect(screen.getAllByRole("article")).toHaveLength(SAMPLE_ROOMS.length);
  });

  it("links each room to the assistant rather than booking directly", () => {
    render(<RoomBrowser rooms={[...SAMPLE_ROOMS]} />);
    const link = screen.getByRole("link", { name: /ask about this room.*reading room 204/i });
    expect(link).toHaveAttribute("href", "/assistant?room=hl-204");
    expect(screen.queryByRole("button", { name: /^book/i })).not.toBeInTheDocument();
  });
});
