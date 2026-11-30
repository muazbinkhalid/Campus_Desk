import { memo } from "react";
import type { RoomFeature, RoomLayout, RoomTone } from "@/lib/rooms";
import { cn } from "@/lib/utils";

/**
 * Procedural isometric room illustration (pure SVG, no external assets).
 * Rendered on the server, so room cards cost no JavaScript or WebGL.
 */

type Palette = {
  bg: string;
  wallL: string;
  wallR: string;
  floor: string;
  table: string;
  chair: string;
  accent: string;
  glass: string;
};

const PALETTES: Record<RoomTone | "dusk", Palette> = {
  sand: { bg: "#efe7da", wallL: "#e7dccb", wallR: "#f3ece1", floor: "#c9a982", table: "#e9d6b9", chair: "#2c3a5c", accent: "#3d5cff", glass: "#cfe0f5" },
  sky: { bg: "#e4eaf3", wallL: "#d9e1ee", wallR: "#eaeff6", floor: "#b99a78", table: "#efe3cf", chair: "#1c2844", accent: "#3d5cff", glass: "#bfd5f2" },
  sage: { bg: "#e5eae0", wallL: "#d8e0d1", wallR: "#e9eee4", floor: "#c4a580", table: "#ecdcc3", chair: "#2f4a3e", accent: "#3d5cff", glass: "#cfe2ea" },
  slate: { bg: "#e3e3e6", wallL: "#d6d7dc", wallR: "#e8e8eb", floor: "#a88c6e", table: "#e6d7c0", chair: "#121c33", accent: "#3d5cff", glass: "#c6d4ea" },
  dusk: { bg: "#121c33", wallL: "#2a3554", wallR: "#36426a", floor: "#8a6b4f", table: "#d9c19c", chair: "#0b1324", accent: "#6d84ff", glass: "#f6c98b" },
};

const S = 12; // px per unit
const CX = 160;
const CY = 94;
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;

/** Project an isometric (x, y, z) room coordinate to SVG space. */
function pt(x: number, y: number, z: number): [number, number] {
  return [+(CX + (x - y) * COS * S).toFixed(1), +(CY + (x + y) * SIN * S - z * S).toFixed(1)];
}

function p(x: number, y: number, z: number): string {
  return pt(x, y, z).join(",");
}

function poly(...pts: [number, number, number][]) {
  return pts.map(([x, y, z]) => p(x, y, z)).join(" ");
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

type Box = { x: number; y: number; z: number; w: number; d: number; h: number; color: string };

function IsoBox({ x, y, z, w, d, h, color }: Box) {
  return (
    <g>
      <polygon points={poly([x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h])} fill={shade(color, -0.06)} />
      <polygon points={poly([x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h])} fill={shade(color, -0.16)} />
      <polygon points={poly([x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h])} fill={shade(color, 0.04)} />
    </g>
  );
}

/** Chair facing a direction; drawn as seat + backrest. */
function chairBoxes(x: number, y: number, facing: "+x" | "-x" | "+y" | "-y", color: string): Box[] {
  const seat: Box = { x, y, z: 1.4, w: 1.1, d: 1.1, h: 0.35, color };
  const legs: Box = { x: x + 0.45, y: y + 0.45, z: 0, w: 0.2, d: 0.2, h: 1.4, color: shade(color, -0.1) };
  const back: Box =
    facing === "+x"
      ? { x, y, z: 1.75, w: 0.22, d: 1.1, h: 1.3, color }
      : facing === "-x"
        ? { x: x + 0.88, y, z: 1.75, w: 0.22, d: 1.1, h: 1.3, color }
        : facing === "+y"
          ? { x, y, z: 1.75, w: 1.1, d: 0.22, h: 1.3, color }
          : { x, y: y + 0.88, z: 1.75, w: 1.1, d: 0.22, h: 1.3, color };
  // Draw backrest first when it sits further from the viewer.
  const backFirst = facing === "+x" || facing === "+y";
  return backFirst ? [legs, back, seat] : [legs, seat, back];
}

function furniture(layout: RoomLayout, capacity: number, pal: Palette): Box[][] {
  const groups: Box[][] = [];
  const seats = Math.max(1, Math.min(capacity, 8));

  if (layout === "focus") {
    // Desk along the right (window) wall.
    groups.push([{ x: 2.6, y: 0.4, z: 2.2, w: 4.6, d: 1.8, h: 0.3, color: pal.table }]);
    groups.push([
      { x: 2.8, y: 0.6, z: 0, w: 0.25, d: 0.25, h: 2.2, color: shade(pal.chair, 0.1) },
      { x: 6.8, y: 0.6, z: 0, w: 0.25, d: 0.25, h: 2.2, color: shade(pal.chair, 0.1) },
    ]);
    groups.push([{ x: 5.6, y: 0.7, z: 2.5, w: 1.3, d: 0.9, h: 0.12, color: "#d8dce4" }]);
    for (let i = 0; i < Math.min(seats, 2); i++) {
      groups.push(chairBoxes(3.2 + i * 2.2, 2.7, "-y", pal.chair));
    }
  } else {
    const isSeminar = layout === "seminar";
    const tx = isSeminar ? 2.2 : 2.8;
    const ty = isSeminar ? 3.4 : 3.6;
    const tw = isSeminar ? 6.2 : layout === "pod" ? 3.2 : 4.6;
    const td = isSeminar ? 2.4 : 2.4;
    const perSide = Math.ceil(seats / 2);
    const step = tw / perSide;

    // Far-side chairs (behind table) first.
    const far: Box[][] = [];
    const near: Box[][] = [];
    for (let i = 0; i < perSide; i++) {
      far.push(chairBoxes(tx + step * i + step / 2 - 0.55, ty - 1.5, "+y", pal.chair));
      if (i + perSide < seats) near.push(chairBoxes(tx + step * i + step / 2 - 0.55, ty + td + 0.4, "-y", pal.chair));
    }
    groups.push(...far);
    groups.push([
      { x: tx + 0.3, y: ty + 0.3, z: 0, w: 0.25, d: 0.25, h: 2.2, color: shade(pal.chair, 0.15) },
      { x: tx + tw - 0.55, y: ty + 0.3, z: 0, w: 0.25, d: 0.25, h: 2.2, color: shade(pal.chair, 0.15) },
      { x: tx + 0.3, y: ty + td - 0.55, z: 0, w: 0.25, d: 0.25, h: 2.2, color: shade(pal.chair, 0.15) },
      { x: tx + tw - 0.55, y: ty + td - 0.55, z: 0, w: 0.25, d: 0.25, h: 2.2, color: shade(pal.chair, 0.15) },
      { x: tx, y: ty, z: 2.2, w: tw, d: td, h: 0.3, color: pal.table },
    ]);
    // Laptops
    groups.push(
      Array.from({ length: Math.min(perSide, 3) }, (_, i) => ({
        x: tx + step * i + step / 2 - 0.5,
        y: ty + 0.4,
        z: 2.5,
        w: 1,
        d: 0.7,
        h: 0.08,
        color: "#d8dce4",
      })),
    );
    groups.push(...near);
  }
  return groups;
}

export interface RoomIllustrationProps {
  layout: RoomLayout;
  tone: RoomTone | "dusk";
  capacity: number;
  features?: readonly RoomFeature[];
  className?: string;
  /** Accessible label. Omit when the illustration is purely decorative. */
  label?: string;
}

export const RoomIllustration = memo(function RoomIllustration({
  layout,
  tone,
  capacity,
  features = [],
  className,
  label,
}: RoomIllustrationProps) {
  const pal = PALETTES[tone];
  const hasBoard = features.includes("whiteboard");
  const hasDisplay = features.includes("display");
  const W = 10; // room extent (x and y)
  const H = 6.6; // wall height

  return (
    <svg
      viewBox="44 4 232 216"
      className={cn("h-full w-full", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      preserveAspectRatio="xMidYMid meet"
    >
      {/* Floor */}
      <polygon points={poly([0, 0, 0], [W, 0, 0], [W, W, 0], [0, W, 0])} fill={pal.floor} />
      {Array.from({ length: 9 }, (_, i) => (
        <line
          key={i}
          x1={pt(i + 1, 0, 0)[0]}
          y1={pt(i + 1, 0, 0)[1]}
          x2={pt(i + 1, W, 0)[0]}
          y2={pt(i + 1, W, 0)[1]}
          stroke={shade(pal.floor, -0.06)}
          strokeWidth={0.6}
        />
      ))}

      {/* Walls: left wall lies on x=0, right wall on y=0 */}
      <polygon points={poly([0, 0, 0], [0, W, 0], [0, W, H], [0, 0, H])} fill={pal.wallL} />
      <polygon points={poly([0, 0, 0], [W, 0, 0], [W, 0, H], [0, 0, H])} fill={pal.wallR} />
      {/* Skirting */}
      <polygon points={poly([0, 0, 0], [0, W, 0], [0, W, 0.35], [0, 0, 0.35])} fill={shade(pal.wallL, -0.08)} />
      <polygon points={poly([0, 0, 0], [W, 0, 0], [W, 0, 0.35], [0, 0, 0.35])} fill={shade(pal.wallR, -0.08)} />

      {/* Window on the right wall */}
      <polygon points={poly([2.2, 0, 2.4], [8.6, 0, 2.4], [8.6, 0, 6], [2.2, 0, 6])} fill={shade(pal.chair, 0.05)} />
      <polygon points={poly([2.45, 0, 2.6], [8.35, 0, 2.6], [8.35, 0, 5.8], [2.45, 0, 5.8])} fill={pal.glass} />
      {[4.4, 6.4].map((x) => (
        <polygon key={x} points={poly([x, 0, 2.6], [x + 0.15, 0, 2.6], [x + 0.15, 0, 5.8], [x, 0, 5.8])} fill={shade(pal.chair, 0.05)} />
      ))}
      <polygon points={poly([2.45, 0, 4.6], [8.35, 0, 4.6], [8.35, 0, 4.72], [2.45, 0, 4.72])} fill={shade(pal.chair, 0.05)} />
      {/* Light spill on floor */}
      <polygon
        points={poly([2.8, 0.2, 0], [8.4, 0.2, 0], [9.6, 4.2, 0], [4.2, 4.2, 0])}
        fill="#ffffff"
        opacity={tone === "dusk" ? 0.1 : 0.16}
      />

      {/* Left wall fixtures */}
      {hasBoard && (
        <g>
          <polygon points={poly([0, 1.4, 2.6], [0, 5.8, 2.6], [0, 5.8, 5.4], [0, 1.4, 5.4])} fill="#f8f8f6" />
          <polygon points={poly([0, 1.4, 2.5], [0, 5.8, 2.5], [0, 5.8, 2.62], [0, 1.4, 2.62])} fill="#9aa1af" />
          <polyline points={poly([0, 2, 4.6], [0, 3.2, 4.9], [0, 4.4, 4.3])} fill="none" stroke={pal.accent} strokeWidth={1} strokeLinecap="round" />
        </g>
      )}
      {hasDisplay && (
        <polygon
          points={poly([0, hasBoard ? 6.6 : 2.6, 3], [0, hasBoard ? 9.2 : 6.4, 3], [0, hasBoard ? 9.2 : 6.4, 4.8], [0, hasBoard ? 6.6 : 2.6, 4.8])}
          fill="#141c2e"
        />
      )}
      {!hasBoard && !hasDisplay && (
        // Acoustic felt slats
        <g>
          {Array.from({ length: 7 }, (_, i) => (
            <polygon
              key={i}
              points={poly([0, 1.6 + i * 1.0, 0.8], [0, 2.2 + i * 1.0, 0.8], [0, 2.2 + i * 1.0, 6], [0, 1.6 + i * 1.0, 6])}
              fill={shade(pal.wallL, -0.07)}
            />
          ))}
        </g>
      )}

      {/* Pendant light */}
      <line x1={pt(5, 4.8, H + 1)[0]} y1="0" x2={pt(5, 4.8, 6)[0]} y2={pt(5, 4.8, 6)[1]} stroke={shade(pal.chair, 0.2)} strokeWidth={0.6} />
      <ellipse cx={pt(5, 4.8, 5.9)[0]} cy={pt(5, 4.8, 5.9)[1]} rx={7} ry={3} fill={pal.chair} />
      <ellipse cx={pt(5, 4.8, 5.85)[0]} cy={(pt(5, 4.8, 5.85)[1]) + 1.4} rx={3} ry={1.2} fill="#ffd9a0" />

      {/* Furniture */}
      {furniture(layout, capacity, pal).map((group, gi) => (
        <g key={gi}>
          {group.map((b, bi) => (
            <IsoBox key={bi} {...b} />
          ))}
        </g>
      ))}

      {/* Plant in the near-left corner */}
      <IsoBox x={0.5} y={8.4} z={0} w={1.1} d={1.1} h={1.4} color="#c8b79f" />
      <circle cx={pt(1.05, 8.95, 2.6)[0]} cy={pt(1.05, 8.95, 2.6)[1]} r={7} fill="#4f7a5a" />
      <circle cx={(pt(1.05, 8.95, 3.2)[0]) + 3} cy={pt(1.05, 8.95, 3.2)[1]} r={5} fill="#5f8c69" />
    </svg>
  );
});
