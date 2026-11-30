import * as THREE from "three";
import type { RoomSpec } from "./layout";

export interface Palette {
  wall: string;
  wallAlt: string;
  floor: string;
  trim: string;
  upholstery: string;
  metal: string;
  wood: string;
  woodDark: string;
  plinth: string;
  plinthEdge: string;
  door: string;
}

export const COMMON = {
  ink: "#1c2844",
  inkDeep: "#0f1729",
  board: "#f7f6f2",
  felt: "#c9bba5",
  leaf: "#4f7a5a",
  leafLight: "#6a9a72",
  terracotta: "#b9694a",
  electric: "#6d84ff",
  electricDeep: "#3d5cff",
  glass: "#d4e6ff",
  bulb: "#ffe2b5",
  paper: "#f4f1ea",
};

export const PALETTES: Record<RoomSpec["tone"], Palette> = {
  hero: {
    wall: "#ece4d7", wallAlt: "#e2d8c8", floor: "#d2ab80", trim: "#a7845e", upholstery: "#2c3a5c",
    metal: "#22283a", wood: "#d3b28a", woodDark: "#a7845e", plinth: "#1c2844", plinthEdge: "#6d84ff", door: "#bfa27c",
  },
  sand: {
    wall: "#f1e9dc", wallAlt: "#e7dccb", floor: "#d0ac84", trim: "#b18f69", upholstery: "#2c3a5c",
    metal: "#2a3040", wood: "#e2c9a4", woodDark: "#b08d66", plinth: "#d8cab5", plinthEdge: "#c8b79c", door: "#c9ab84",
  },
  sky: {
    wall: "#e9eef6", wallAlt: "#dbe3ef", floor: "#c4a07c", trim: "#9aa6bd", upholstery: "#1c2844",
    metal: "#2a3040", wood: "#eadcc4", woodDark: "#b49673", plinth: "#cfd8e6", plinthEdge: "#b7c3d8", door: "#9fb0cc",
  },
  sage: {
    wall: "#e8ede2", wallAlt: "#dbe2d2", floor: "#c9a67f", trim: "#94a487", upholstery: "#2f4a3e",
    metal: "#2a3040", wood: "#e7d6ba", woodDark: "#b09170", plinth: "#d3dbc8", plinthEdge: "#bcc8ad", door: "#a9b897",
  },
  slate: {
    wall: "#e7e7ea", wallAlt: "#d9d9de", floor: "#b39477", trim: "#8f93a0", upholstery: "#121c33",
    metal: "#20242f", wood: "#e2d3bb", woodDark: "#a88c6e", plinth: "#d2d3d9", plinthEdge: "#bcbec7", door: "#8f96a8",
  },
};

/* ---------------------------------------------------------------- Textures
 * Generated on a canvas at runtime and cached per page. Three.js can share a
 * Texture across renderers, so the small card canvases reuse one image.
 */

let plankImage: HTMLCanvasElement | undefined;
const plankCache = new Map<string, THREE.CanvasTexture>();

function getPlankImage() {
  if (plankImage) return plankImage;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const rows = 8;
  const h = canvas.height / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 180 + ((r * 97) % 120);
    for (let x = -offset; x < canvas.width; x += 360) {
      const l = 82 + ((r * 13 + Math.abs(x)) % 11);
      ctx.fillStyle = `hsl(32, 18%, ${l}%)`;
      ctx.fillRect(x, r * h, 360, h);
      ctx.fillStyle = "rgba(70,45,20,0.28)";
      ctx.fillRect(x, r * h, 2, h);
    }
    ctx.fillStyle = "rgba(70,45,20,0.32)";
    ctx.fillRect(0, r * h, canvas.width, 2);
  }
  plankImage = canvas;
  return canvas;
}

/** Neutral plank texture; the material colour tints it. */
export function plankTexture(w: number, d: number) {
  const key = `${w}x${d}`;
  let tex = plankCache.get(key);
  if (!tex) {
    tex = new THREE.CanvasTexture(getPlankImage());
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(w / 2.6, d / 1.6);
    tex.anisotropy = 4;
    plankCache.set(key, tex);
  }
  return tex;
}

let shadowTex: THREE.CanvasTexture | undefined;

/** Soft radial blob used as a cheap ground shadow under the plinth. */
export function blobShadowTexture() {
  if (shadowTex) return shadowTex;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(11,19,36,0.55)");
  g.addColorStop(0.55, "rgba(11,19,36,0.22)");
  g.addColorStop(1, "rgba(11,19,36,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(canvas);
  return shadowTex;
}
