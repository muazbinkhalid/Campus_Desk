"use client";

import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { RoomDiorama } from "@/components/three/room-diorama";
import { roomDims, type RoomSpec } from "@/components/three/layout";

/** Slow turntable; spins up while the card is hovered. */
function Turntable({ animate, boost, children }: { animate: boolean; boost: boolean; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const speed = useRef(0.3);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g || !animate) return;
    const target = boost ? 1.1 : 0.3;
    speed.current += (target - speed.current) * Math.min(1, dt * 3);
    g.rotation.y += dt * speed.current;
  });
  return (
    <group ref={group} rotation={[0, -0.5, 0]}>
      {children}
    </group>
  );
}

export interface RoomModelCanvasProps {
  spec: RoomSpec;
  animate: boolean;
  boost: boolean;
  onReady?: () => void;
}

export default function RoomModelCanvas({ spec, animate, boost, onReady }: RoomModelCanvasProps) {
  const { w, d } = roomDims(spec);
  const r = Math.max(w, d) * 1.9 + 3.4;
  const elev = THREE.MathUtils.degToRad(34);
  const horiz = (r * Math.cos(elev)) / Math.SQRT2;

  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={animate ? "always" : "demand"}
      camera={{ position: [horiz, r * Math.sin(elev), horiz], fov: 30, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
      onCreated={({ camera }) => {
        camera.lookAt(0, 0.55, 0);
        requestAnimationFrame(() => onReady?.());
      }}
    >
      <hemisphereLight args={["#ffffff", "#b5a189", 1.25]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[-4, 7, 3]} intensity={1.6} color="#fff1dc" />
      <directionalLight position={[5, 3, -4]} intensity={0.45} color="#d6e0ff" />
      <Turntable animate={animate} boost={boost}>
        <RoomDiorama spec={spec} />
      </Turntable>
    </Canvas>
  );
}
