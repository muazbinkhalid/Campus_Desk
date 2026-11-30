"use client";

import { useEffect, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { RoomDiorama } from "@/components/three/room-diorama";
import type { RoomSpec } from "@/components/three/layout";

/**
 * Hero: a rotating, draggable dollhouse model of a study room.
 * All geometry is procedural (see components/three) — no external assets.
 */

const HERO_SPEC: RoomSpec = {
  layout: "group",
  capacity: 6,
  features: ["whiteboard", "display", "power", "natural-light", "accessible"],
  tone: "hero",
  detail: "hero",
};

const TARGET: [number, number, number] = [0, 0.55, 0];

function HeroLighting() {
  const sun = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const light = sun.current;
    if (!light) return;
    light.target.position.set(0, 0, 0);
    scene.add(light.target);
    return () => {
      scene.remove(light.target);
    };
  }, [scene]);

  return (
    <>
      <hemisphereLight args={["#e6ebff", "#6b5846", 0.95]} />
      <ambientLight intensity={0.2} color="#f2e8ff" />
      <directionalLight
        ref={sun}
        position={[-3.5, 8, -6.5]}
        intensity={2.6}
        color="#ffd9ab"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-camera-near={1}
        shadow-camera-far={25}
      />
      <directionalLight position={[7, 5, 6]} intensity={0.5} color="#c9d4ff" />
    </>
  );
}

/** Widen the lens on tall/narrow viewports so the whole model stays framed. */
function ResponsiveLens() {
  const get = useThree((s) => s.get);
  const { width, height } = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const camera = get().camera as THREE.PerspectiveCamera;
    const aspect = width / Math.max(height, 1);
    // Fit the model's width: keep ~42° horizontally, at least 32° vertically.
    const fitWidth = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(21)) / aspect));
    camera.fov = THREE.MathUtils.clamp(Math.max(32, fitWidth), 30, 64);
    camera.updateProjectionMatrix();
    invalidate();
  }, [get, width, height, invalidate]);
  return null;
}

export interface StudyRoomSceneProps {
  animate: boolean;
  /** When false (scrolled off-screen) rendering pauses. */
  active: boolean;
  /** Pointer drag rotation; disabled on touch so the page still scrolls. */
  interactive: boolean;
  onReady?: () => void;
  onContextLost?: () => void;
}

export default function StudyRoomScene({ animate, active, interactive, onReady, onContextLost }: StudyRoomSceneProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      frameloop={animate && active ? "always" : "demand"}
      camera={{ position: [9.6, 6.4, 9.4], fov: 32, near: 0.1, far: 80 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = 1.05;
        gl.domElement.addEventListener(
          "webglcontextlost",
          (e) => {
            e.preventDefault();
            onContextLost?.();
          },
          { once: true },
        );
        requestAnimationFrame(() => onReady?.());
      }}
    >
      <HeroLighting />
      <RoomDiorama spec={HERO_SPEC} />
      <OrbitControls
        makeDefault
        target={TARGET}
        enableZoom={false}
        enablePan={false}
        enableRotate={interactive}
        enableDamping
        dampingFactor={0.08}
        rotateSpeed={0.6}
        autoRotate={animate}
        autoRotateSpeed={0.55}
        minPolarAngle={0.55}
        maxPolarAngle={1.18}
      />
      <ResponsiveLens />
    </Canvas>
  );
}
