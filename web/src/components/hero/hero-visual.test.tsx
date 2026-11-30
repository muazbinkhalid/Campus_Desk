import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/lib/webgl", () => ({ useWebGLSupport: () => false }));
// The real scene must never load when WebGL is unavailable.
vi.mock("./study-room-scene", () => {
  throw new Error("3D scene should not be imported without WebGL");
});

import { HeroVisual } from "./hero-visual";

describe("HeroVisual", () => {
  it("renders the static illustration when WebGL is unavailable", () => {
    render(<HeroVisual />);
    expect(screen.getByTestId("hero-fallback")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /illustration of a study room/i })).toBeInTheDocument();
  });
});
