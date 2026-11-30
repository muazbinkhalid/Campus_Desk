import { useSyncExternalStore } from "react";

let cached: boolean | undefined;

/** Feature-detect WebGL once per page load. Safe to call only in the browser. */
export function detectWebGL(): boolean {
  if (cached !== undefined) return cached;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    cached = Boolean(ctx);
    // Release the probe context immediately.
    (ctx as WebGLRenderingContext | null)?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}

const noopSubscribe = () => () => {};

/** `null` during SSR / first paint, then `true` or `false`. */
export function useWebGLSupport(): boolean | null {
  return useSyncExternalStore(noopSubscribe, detectWebGL, () => null);
}
