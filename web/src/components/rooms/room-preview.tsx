"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useReducedMotion } from "motion/react";
import type { Room } from "@/lib/rooms";
import { useWebGLSupport } from "@/lib/webgl";
import { useInView } from "@/lib/use-in-view";
import { cn } from "@/lib/utils";
import { SceneBoundary } from "@/components/three/scene-boundary";
import type { RoomSpec } from "@/components/three/layout";
import { RoomIllustration } from "./room-illustration";

const RoomModelCanvas = dynamic(() => import("./room-model-canvas"), { ssr: false });

/** Mounted only while on screen, so off-screen cards release their WebGL context. */
function Live3D({ spec, animate, boost, onReadyChange }: { spec: RoomSpec; animate: boolean; boost: boolean; onReadyChange: (r: boolean) => void }) {
  useEffect(() => () => onReadyChange(false), [onReadyChange]);
  return <RoomModelCanvas spec={spec} animate={animate} boost={boost} onReady={() => onReadyChange(true)} />;
}

/**
 * Room card visual: a rotating 3D model generated from the room's layout,
 * capacity and features. The SVG illustration renders first (server-side)
 * and remains as the fallback when WebGL is unavailable.
 */
export function RoomPreview({ room }: { room: Room }) {
  const webgl = useWebGLSupport();
  const reduceMotion = useReducedMotion();
  const { ref, inView } = useInView<HTMLDivElement>({ rootMargin: "200px", initial: false });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState(false);
  const show3D = webgl === true && inView && !failed;

  const spec = useMemo<RoomSpec>(
    () => ({ layout: room.layout, capacity: room.capacity, features: room.features, tone: room.tone, detail: "card" }),
    [room.layout, room.capacity, room.features, room.tone],
  );

  return (
    <div ref={ref} className="absolute inset-0" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
      <RoomIllustration
        layout={room.layout}
        tone={room.tone}
        capacity={room.capacity}
        features={room.features}
        className={cn(
          "transition-[opacity,transform] duration-500 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100",
          show3D && ready && "opacity-0",
        )}
      />
      {show3D && (
        <div className={cn("absolute inset-0 transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")} aria-hidden>
          <SceneBoundary onError={() => setFailed(true)}>
            <Live3D spec={spec} animate={!reduceMotion} boost={hover} onReadyChange={setReady} />
          </SceneBoundary>
        </div>
      )}
    </div>
  );
}
