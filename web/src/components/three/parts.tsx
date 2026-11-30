"use client";

import { useMemo } from "react";
import { Instance, Instances } from "@react-three/drei";
import * as THREE from "three";
import { COMMON } from "./palette";

/** Reusable procedural furniture. Every part is built from primitives. */

export type V3 = [number, number, number];

export function Block({
  position,
  size,
  color,
  roughness = 0.85,
  metalness = 0,
  rotation,
  emissive,
  emissiveIntensity = 0,
  cast = true,
}: {
  position: V3;
  size: V3;
  color: string;
  roughness?: number;
  metalness?: number;
  rotation?: V3;
  emissive?: string;
  emissiveIntensity?: number;
  cast?: boolean;
}) {
  return (
    <mesh position={position} rotation={rotation} castShadow={cast} receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={roughness}
        metalness={metalness}
        emissive={emissive ?? "#000000"}
        emissiveIntensity={emissiveIntensity}
      />
    </mesh>
  );
}

export function Cyl({
  position,
  radius,
  height,
  color,
  radiusBottom,
  segments = 20,
  roughness = 0.6,
  metalness = 0,
}: {
  position: V3;
  radius: number;
  height: number;
  color: string;
  radiusBottom?: number;
  segments?: number;
  roughness?: number;
  metalness?: number;
}) {
  return (
    <mesh position={position} castShadow receiveShadow>
      <cylinderGeometry args={[radius, radiusBottom ?? radius, height, segments]} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />
    </mesh>
  );
}

/** Upholstered chair. Its front faces local -z. */
export function Chair({ position, rotation = 0, color, metal }: { position: V3; rotation?: number; color: string; metal: string }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Block position={[0, 0.46, 0]} size={[0.46, 0.07, 0.44]} color={color} roughness={0.9} />
      <Block position={[0, 0.75, 0.2]} size={[0.46, 0.4, 0.05]} color={color} roughness={0.9} rotation={[0.08, 0, 0]} />
      {[
        [-0.2, -0.18],
        [0.2, -0.18],
        [-0.2, 0.18],
        [0.2, 0.18],
      ].map(([x, z], i) => (
        <Cyl key={i} position={[x, 0.215, z]} radius={0.015} height={0.43} color={metal} segments={8} metalness={0.7} roughness={0.35} />
      ))}
    </group>
  );
}

export function Stool({ position, color, metal }: { position: V3; color: string; metal: string }) {
  return (
    <group position={position}>
      <Cyl position={[0, 0.62, 0]} radius={0.17} height={0.05} color={color} segments={24} roughness={0.9} />
      <Cyl position={[0, 0.31, 0]} radius={0.02} height={0.6} color={metal} segments={8} metalness={0.7} roughness={0.35} />
      <Cyl position={[0, 0.2, 0]} radius={0.13} height={0.015} color={metal} segments={20} metalness={0.7} roughness={0.35} />
      <Cyl position={[0, 0.01, 0]} radius={0.16} height={0.02} color={metal} segments={24} metalness={0.7} roughness={0.35} />
    </group>
  );
}

/** Laptop; the screen faces local +z (toward a user sitting on that side). */
export function Laptop({ position, rotation = 0 }: { position: V3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Block position={[0, 0.008, 0]} size={[0.34, 0.016, 0.24]} color="#c9ccd4" metalness={0.6} roughness={0.35} />
      <group position={[0, 0.016, -0.12]} rotation={[-0.3, 0, 0]}>
        <Block position={[0, 0.115, 0]} size={[0.34, 0.23, 0.01]} color="#c9ccd4" metalness={0.6} roughness={0.35} />
        <mesh position={[0, 0.115, 0.006]}>
          <planeGeometry args={[0.31, 0.2]} />
          <meshStandardMaterial color="#20294a" emissive={COMMON.electric} emissiveIntensity={0.6} roughness={0.3} />
        </mesh>
      </group>
    </group>
  );
}

export function BookStack({ position, rotation = 0 }: { position: V3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Block position={[0, 0.02, 0]} size={[0.24, 0.04, 0.17]} color={COMMON.terracotta} />
      <Block position={[0.01, 0.06, 0.01]} size={[0.22, 0.04, 0.16]} color={COMMON.ink} rotation={[0, 0.2, 0]} />
      <Block position={[-0.01, 0.095, 0]} size={[0.2, 0.03, 0.15]} color="#d6c7a8" rotation={[0, -0.15, 0]} />
    </group>
  );
}

export function Mug({ position }: { position: V3 }) {
  return <Cyl position={[position[0], position[1] + 0.05, position[2]]} radius={0.04} radiusBottom={0.035} height={0.1} color="#f2eee6" roughness={0.4} />;
}

export function DeskLamp({ position, rotation = 0 }: { position: V3; rotation?: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Cyl position={[0, 0.01, 0]} radius={0.07} radiusBottom={0.08} height={0.02} color={COMMON.ink} metalness={0.4} roughness={0.4} />
      <Block position={[0, 0.2, 0]} size={[0.015, 0.4, 0.015]} color={COMMON.ink} metalness={0.4} roughness={0.4} />
      <mesh position={[0, 0.4, 0.06]} rotation={[-0.9, 0, 0]} castShadow>
        <coneGeometry args={[0.07, 0.12, 20, 1, true]} />
        <meshStandardMaterial color={COMMON.ink} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.37, 0.09]}>
        <sphereGeometry args={[0.025, 12, 8]} />
        <meshBasicMaterial color={COMMON.bulb} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function Plant({ position, scale = 1 }: { position: V3; scale?: number }) {
  const leaves: V3[] = [
    [0, 0.75, 0],
    [0.14, 0.62, 0.06],
    [-0.12, 0.66, -0.05],
    [0.05, 0.9, -0.08],
    [-0.06, 0.55, 0.12],
  ];
  return (
    <group position={position} scale={scale}>
      <Cyl position={[0, 0.2, 0]} radius={0.2} radiusBottom={0.16} height={0.4} color="#d8cbb6" segments={24} roughness={0.9} />
      {leaves.map((p, i) => (
        <mesh key={i} position={p} castShadow>
          <icosahedronGeometry args={[0.2 - i * 0.015, 0]} />
          <meshStandardMaterial color={i % 2 ? COMMON.leafLight : COMMON.leaf} roughness={0.8} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Pendant lamp hanging from height `top`. Only hero pendants emit real light. */
export function Pendant({ x, z, top, light = false }: { x: number; z: number; top: number; light?: boolean }) {
  const shadeY = top - 0.75;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, (top + shadeY) / 2, 0]}>
        <cylinderGeometry args={[0.005, 0.005, top - shadeY, 6]} />
        <meshBasicMaterial color="#111827" />
      </mesh>
      <mesh position={[0, shadeY, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.2, 0.16, 32, 1, true]} />
        <meshStandardMaterial color={COMMON.inkDeep} roughness={0.4} metalness={0.3} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, shadeY - 0.06, 0]}>
        <sphereGeometry args={[0.05, 16, 12]} />
        <meshBasicMaterial color={COMMON.bulb} toneMapped={false} />
      </mesh>
      {light && <pointLight position={[0, shadeY - 0.12, 0]} intensity={2.4} distance={4.2} decay={2} color="#ffd29a" />}
    </group>
  );
}

export function FloorLamp({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <Cyl position={[0, 0.015, 0]} radius={0.16} height={0.03} color={COMMON.ink} metalness={0.4} roughness={0.4} />
      <Cyl position={[0, 0.8, 0]} radius={0.015} height={1.55} color={COMMON.ink} segments={8} metalness={0.5} roughness={0.3} />
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[0.16, 0.22, 0.28, 28, 1, true]} />
        <meshStandardMaterial color="#efe5d2" roughness={0.9} side={THREE.DoubleSide} emissive="#ffcf8a" emissiveIntensity={0.35} />
      </mesh>
      <pointLight position={[0, 1.5, 0]} intensity={1.6} distance={3.2} decay={2} color="#ffcc88" />
    </group>
  );
}

export function Armchair({ position, rotation = 0, color }: { position: V3; rotation?: number; color: string }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Block position={[0, 0.25, 0]} size={[0.82, 0.3, 0.78]} color={color} roughness={0.95} />
      <Block position={[0, 0.44, 0.02]} size={[0.62, 0.1, 0.66]} color={color} roughness={0.95} />
      <Block position={[0, 0.62, 0.34]} size={[0.82, 0.62, 0.14]} color={color} roughness={0.95} rotation={[0.1, 0, 0]} />
      <Block position={[-0.36, 0.52, 0]} size={[0.12, 0.24, 0.74]} color={color} roughness={0.95} />
      <Block position={[0.36, 0.52, 0]} size={[0.12, 0.24, 0.74]} color={color} roughness={0.95} />
      {[-0.32, 0.32].flatMap((x) =>
        [-0.3, 0.3].map((z) => (
          <Cyl key={`${x}${z}`} position={[x, 0.05, z]} radius={0.025} height={0.1} color="#6b4f35" segments={8} />
        )),
      )}
    </group>
  );
}

export function SideTable({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <Cyl position={[0, 0.52, 0]} radius={0.26} height={0.035} color="#d3b28a" segments={28} roughness={0.5} />
      <Cyl position={[0, 0.26, 0]} radius={0.025} height={0.5} color={COMMON.ink} segments={8} metalness={0.5} roughness={0.3} />
      <Cyl position={[0, 0.01, 0]} radius={0.18} height={0.02} color={COMMON.ink} segments={24} metalness={0.5} roughness={0.3} />
      <BookStack position={[0.02, 0.54, 0.02]} rotation={0.6} />
    </group>
  );
}

/** Abstract framed print. Built facing local +z, hung on the inner wall face. */
export function WallArt({ position, w = 0.9, h = 0.65 }: { position: V3; w?: number; h?: number }) {
  return (
    <group position={position}>
      <Block position={[0, 0, 0.015]} size={[w, h, 0.03]} color="#1f2533" roughness={0.5} cast={false} />
      <Block position={[0, 0, 0.032]} size={[w - 0.08, h - 0.08, 0.005]} color="#f3eee4" cast={false} />
      <Block position={[-w * 0.16, h * 0.08, 0.037]} size={[w * 0.34, h * 0.5, 0.004]} color={COMMON.electricDeep} cast={false} />
      <Block position={[w * 0.14, -h * 0.1, 0.038]} size={[w * 0.3, h * 0.3, 0.004]} color={COMMON.terracotta} cast={false} />
      <Block position={[w * 0.18, h * 0.2, 0.039]} size={[w * 0.12, h * 0.12, 0.004]} color="#e6c37a" cast={false} />
    </group>
  );
}

export function Clock({ position }: { position: V3 }) {
  return (
    <group position={position} rotation={[Math.PI / 2, 0, 0]}>
      <Cyl position={[0, 0.015, 0]} radius={0.17} height={0.03} color="#1f2533" segments={36} />
      <Cyl position={[0, 0.032, 0]} radius={0.15} height={0.005} color="#f7f4ee" segments={36} />
      <Block position={[0, 0.037, -0.05]} size={[0.012, 0.004, 0.1]} color="#1f2533" cast={false} />
      <Block position={[0.035, 0.037, 0]} size={[0.07, 0.004, 0.01]} color={COMMON.electricDeep} cast={false} />
    </group>
  );
}

export function PowerBox({ position }: { position: V3 }) {
  return (
    <group position={position}>
      <Block position={[0, 0.012, 0]} size={[0.16, 0.024, 0.16]} color="#2a2f3c" metalness={0.5} roughness={0.4} cast={false} />
      <Block position={[0, 0.026, 0]} size={[0.1, 0.004, 0.1]} color="#c8a96a" metalness={0.8} roughness={0.3} cast={false} />
    </group>
  );
}

const BOOK_COLORS = ["#2c3a5c", "#b9694a", "#d6c7a8", "#4f6a5a", "#8a6b4f", "#e6dfd1", "#3d5cff", "#1c2844"];

/** Free-standing bookshelf, back at local z = 0, open side toward +z. */
export function Bookshelf({ position, rotation = 0, w = 1.6, h = 2.1, wood, woodDark }: { position: V3; rotation?: number; w?: number; h?: number; wood: string; woodDark: string }) {
  const d = 0.32;
  const shelves = useMemo(() => [0.06, 0.5, 0.94, 1.38, 1.82].filter((y) => y < h - 0.1), [h]);
  const books = useMemo(() => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const out: { pos: V3; scale: V3; color: string; rot: number }[] = [];
    shelves.slice(0, -1).forEach((sy, si) => {
      let x = -w / 2 + 0.06;
      while (x < w / 2 - 0.1) {
        const bw = 0.03 + rand() * 0.035;
        const bh = 0.26 + rand() * 0.12;
        if (rand() < 0.12 && si !== 1) {
          x += 0.12;
          continue;
        }
        out.push({
          pos: [x + bw / 2, sy + 0.02 + bh / 2, d / 2],
          scale: [bw, bh, 0.22 + rand() * 0.04],
          color: BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)],
          rot: rand() < 0.08 ? 0.18 : 0,
        });
        x += bw + 0.004;
      }
    });
    return out;
  }, [shelves, w]);

  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <Block position={[-w / 2, h / 2, d / 2]} size={[0.04, h, d]} color={woodDark} />
      <Block position={[w / 2, h / 2, d / 2]} size={[0.04, h, d]} color={woodDark} />
      <Block position={[0, h / 2, 0.01]} size={[w, h, 0.02]} color={woodDark} cast={false} />
      {[...shelves, h].map((y) => (
        <Block key={y} position={[0, y, d / 2]} size={[w, 0.03, d]} color={wood} />
      ))}
      <Instances limit={books.length} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.8} />
        {books.map((b, i) => (
          <Instance key={i} position={b.pos} scale={b.scale} color={b.color} rotation={[0, 0, b.rot]} />
        ))}
      </Instances>
      <mesh position={[w * 0.28, shelves[shelves.length - 1] + 0.1, d / 2]} castShadow>
        <sphereGeometry args={[0.08, 24, 16]} />
        <meshStandardMaterial color={COMMON.electric} roughness={0.3} metalness={0.1} />
      </mesh>
    </group>
  );
}
