"use client";

import { useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import { Move3d } from "lucide-react";
import { RoomIllustration } from "@/components/rooms/room-illustration";
import { SceneBoundary } from "@/components/three/scene-boundary";
import { useWebGLSupport } from "@/lib/webgl";
import { useInView } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";

// Three.js + R3F are split into their own chunk and only fetched in the browser.
const StudyRoomScene = dynamic(() => import("./study-room-scene"), { ssr: false });

function subscribePointer(cb: () => void) {
  const mq = window.matchMedia("(pointer: fine)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** True for mouse/trackpad users; false for touch so dragging never traps page scroll. */
function useFinePointer() {
  return useSyncExternalStore(subscribePointer, () => window.matchMedia("(pointer: fine)").matches, () => false);
}

/** Static illustration shown while loading and whenever WebGL is unavailable. */
export function HeroFallback({ className }: { className?: string }) {
  return (
    <div className={cn("absolute inset-0 grid place-items-center", className)} data-testid="hero-fallback">
      <RoomIllustration
        layout="group"
        tone="dusk"
        capacity={6}
        features={["whiteboard"]}
        className="h-[88%] w-auto max-w-full opacity-90"
        label="Illustration of a study room with a shared table, chairs and a large window"
      />
    </div>
  );
}

export function HeroVisual({ className }: { className?: string }) {
  const webgl = useWebGLSupport();
  const reduceMotion = useReducedMotion();
  const finePointer = useFinePointer();
  const [ready, setReady] = useState(false);
  const [lost, setLost] = useState(false);
  const { ref, inView } = useInView<HTMLDivElement>({ rootMargin: "80px" });
  const use3D = webgl === true && !lost;

  return (
    <div
      ref={ref}
      className={cn("relative overflow-hidden", className)}
      role="img"
      aria-label="Rotating 3D model of a CampusDesk study room with a shared table, chairs, window counter, bookshelf and lounge corner"
    >
      {/* Fallback is always painted first so the hero never flashes empty. */}
      <HeroFallback className={cn("transition-opacity duration-700", use3D && ready && "opacity-0")} />
      {use3D && (
        <SceneBoundary onError={() => setLost(true)}>
          <div
            className={cn(
              "absolute inset-0 transition-opacity duration-700",
              ready ? "opacity-100" : "opacity-0",
              finePointer && "cursor-grab active:cursor-grabbing",
            )}
            aria-hidden
          >
            <StudyRoomScene
              animate={!reduceMotion}
              active={inView}
              interactive={finePointer}
              onReady={() => setReady(true)}
              onContextLost={() => setLost(true)}
            />
          </div>
        </SceneBoundary>
      )}
      {use3D && ready && finePointer && (
        <span className="pointer-events-none absolute top-4 right-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-ink-950/50 px-2.5 py-1 text-[11.5px] font-medium text-white/70 backdrop-blur">
          <Move3d className="size-3.5" aria-hidden />
          Drag to rotate
        </span>
      )}
    </div>
  );
}
