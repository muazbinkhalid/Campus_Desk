"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { COMMON, PALETTES, blobShadowTexture, plankTexture, type Palette } from "./palette";
import { WALL_T, furnitureLayout, isCutaway, roomDims, wallDefs, type RoomSpec, type TableSpec } from "./layout";
import {
  Armchair,
  Block,
  BookStack,
  Bookshelf,
  Chair,
  Clock,
  Cyl,
  DeskLamp,
  FloorLamp,
  Laptop,
  Mug,
  Pendant,
  Plant,
  PowerBox,
  SideTable,
  Stool,
  WallArt,
} from "./parts";

/**
 * Procedural "dollhouse" study room. Walls between the camera and the room
 * drop to a low cutaway stub every frame, so the interior stays visible from
 * any angle while the model rotates.
 */

interface Opening {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** A wall slab along local x, centred, with an optional opening. */
function WallBody({ L, h, color, opening }: { L: number; h: number; color: string; opening?: Opening }) {
  const t = WALL_T;
  if (!opening) return <Block position={[0, h / 2, 0]} size={[L, h, t]} color={color} />;
  const { x0, x1, y0, y1 } = opening;
  return (
    <>
      <Block position={[(-L / 2 + x0) / 2, h / 2, 0]} size={[x0 + L / 2, h, t]} color={color} />
      <Block position={[(x1 + L / 2) / 2, h / 2, 0]} size={[L / 2 - x1, h, t]} color={color} />
      {y0 > 0 && <Block position={[(x0 + x1) / 2, y0 / 2, 0]} size={[x1 - x0, y0, t]} color={color} />}
      <Block position={[(x0 + x1) / 2, (y1 + h) / 2, 0]} size={[x1 - x0, h - y1, t]} color={color} />
    </>
  );
}

function Skirting({ L, color, gap }: { L: number; color: string; gap?: [number, number] }) {
  const z = WALL_T / 2 + 0.008;
  if (!gap) return <Block position={[0, 0.045, z]} size={[L, 0.09, 0.016]} color={color} cast={false} />;
  return (
    <>
      <Block position={[(-L / 2 + gap[0]) / 2, 0.045, z]} size={[gap[0] + L / 2, 0.09, 0.016]} color={color} cast={false} />
      <Block position={[(gap[1] + L / 2) / 2, 0.045, z]} size={[L / 2 - gap[1], 0.09, 0.016]} color={color} cast={false} />
    </>
  );
}

function WindowFrame({ o, panes, light }: { o: Opening; panes: number; light: boolean }) {
  const depth = WALL_T + 0.03;
  const w = o.x1 - o.x0;
  const h = o.y1 - o.y0;
  const cx = (o.x0 + o.x1) / 2;
  const verticals = Array.from({ length: panes + 1 }, (_, i) => o.x0 + (w * i) / panes);
  const transom = o.y1 - Math.min(0.45, h * 0.3);
  const shaft = useMemo(() => {
    if (!light) return null;
    const z0 = WALL_T / 2;
    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      o.x0, o.y1, z0, o.x1, o.y1, z0, o.x1 + 0.5, 0.01, z0 + 2.6,
      o.x0, o.y1, z0, o.x1 + 0.5, 0.01, z0 + 2.6, o.x0 + 0.5, 0.01, z0 + 2.6,
    ]);
    geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    return geo;
  }, [light, o.x0, o.x1, o.y1]);

  return (
    <group>
      {verticals.map((x, i) => (
        <Block key={`v${i}`} position={[x, (o.y0 + o.y1) / 2, 0]} size={[0.05, h, depth]} color={COMMON.ink} roughness={0.5} />
      ))}
      {[o.y0, transom, o.y1].map((y, i) => (
        <Block key={`h${i}`} position={[cx, y, 0]} size={[w + 0.05, 0.05, depth]} color={COMMON.ink} roughness={0.5} />
      ))}
      <mesh position={[cx, (o.y0 + o.y1) / 2, 0]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial color={COMMON.glass} transparent opacity={0.28} roughness={0.05} metalness={0.1} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      {shaft && (
        <mesh geometry={shaft}>
          <meshBasicMaterial color="#ffd9a3" transparent opacity={0.07} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function Door({ x0, width, pal, accessible }: { x0: number; width: number; pal: Palette; accessible: boolean }) {
  const x1 = x0 + width;
  const hDoor = 2.1;
  const depth = WALL_T + 0.05;
  return (
    <group>
      <Block position={[x0 - 0.03, hDoor / 2, 0]} size={[0.06, hDoor + 0.06, depth]} color={pal.trim} />
      <Block position={[x1 + 0.03, hDoor / 2, 0]} size={[0.06, hDoor + 0.06, depth]} color={pal.trim} />
      <Block position={[(x0 + x1) / 2, hDoor + 0.03, 0]} size={[width + 0.12, 0.06, depth]} color={pal.trim} />
      {/* Leaf, hinged at x1 and opened into the room */}
      <group position={[x1, 0, WALL_T / 2]} rotation={[0, 0.6, 0]}>
        <Block position={[-(width - 0.04) / 2, hDoor / 2, 0.02]} size={[width - 0.04, hDoor - 0.04, 0.04]} color={pal.door} roughness={0.6} />
        <Block position={[-(width - 0.12), 1.02, 0.06]} size={[0.12, 0.025, 0.025]} color="#c8ccd6" metalness={0.8} roughness={0.25} />
        <Block position={[-(width - 0.04) / 2, 1.5, 0.042]} size={[0.25, 0.5, 0.005]} color={COMMON.glass} roughness={0.1} cast={false} />
      </group>
      {accessible && (
        <group position={[x0 - 0.3, 1.45, WALL_T / 2 + 0.006]}>
          <Block position={[0, 0, 0]} size={[0.16, 0.16, 0.01]} color={COMMON.electricDeep} cast={false} />
          <mesh position={[0, 0, 0.008]}>
            <circleGeometry args={[0.04, 20]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      )}
    </group>
  );
}

function Whiteboard({ x, w }: { x: number; w: number }) {
  const z = WALL_T / 2;
  return (
    <group position={[x, 1.45, z]}>
      <Block position={[0, 0, 0.015]} size={[w + 0.04, 1.04, 0.03]} color="#a9b0bd" metalness={0.5} roughness={0.4} cast={false} />
      <Block position={[0, 0, 0.032]} size={[w, 1.0, 0.006]} color={COMMON.board} roughness={0.2} cast={false} />
      <Block position={[0, -0.53, 0.05]} size={[w * 0.9, 0.025, 0.07]} color="#9aa1af" metalness={0.6} roughness={0.35} />
      <Block position={[-w * 0.2, 0.22, 0.037]} size={[w * 0.4, 0.025, 0.003]} color={COMMON.electricDeep} cast={false} rotation={[0, 0, 0.2]} />
      <Block position={[-w * 0.15, 0.02, 0.037]} size={[w * 0.45, 0.02, 0.003]} color={COMMON.ink} cast={false} />
      <Block position={[-w * 0.18, -0.12, 0.037]} size={[w * 0.38, 0.02, 0.003]} color={COMMON.ink} cast={false} />
      <Block position={[w * 0.25, 0.05, 0.037]} size={[w * 0.26, 0.34, 0.003]} color="#e6e9f5" cast={false} />
    </group>
  );
}

function Display({ x, w, conf }: { x: number; w: number; conf: boolean }) {
  const h = w * 0.58;
  return (
    <group position={[x, 1.5, WALL_T / 2]}>
      <Block position={[0, 0, 0.03]} size={[w, h, 0.05]} color="#111725" roughness={0.3} metalness={0.4} />
      <mesh position={[0, 0, 0.056]}>
        <planeGeometry args={[w - 0.05, h - 0.05]} />
        <meshStandardMaterial color="#1b2550" emissive="#3d5cff" emissiveIntensity={0.45} roughness={0.25} />
      </mesh>
      <Block position={[-w * 0.18, h * 0.12, 0.059]} size={[w * 0.4, h * 0.1, 0.002]} color="#e8ecff" emissive="#e8ecff" emissiveIntensity={0.4} cast={false} />
      <Block position={[-w * 0.22, -h * 0.06, 0.059]} size={[w * 0.32, h * 0.05, 0.002]} color="#9fb0ff" emissive="#9fb0ff" emissiveIntensity={0.4} cast={false} />
      {conf && (
        <>
          <Block position={[0, h / 2 + 0.05, 0.05]} size={[0.34, 0.06, 0.07]} color="#151a26" />
          <mesh position={[0, h / 2 + 0.05, 0.088]}>
            <circleGeometry args={[0.018, 16]} />
            <meshBasicMaterial color="#5a7bff" />
          </mesh>
        </>
      )}
    </group>
  );
}

function FeltSlats({ from, to, color }: { from: number; to: number; color: string }) {
  const count = Math.max(4, Math.round((to - from) / 0.22));
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Block key={i} position={[from + ((to - from) * (i + 0.5)) / count, 1.35, WALL_T / 2 + 0.03]} size={[0.11, 2.1, 0.06]} color={color} roughness={1} />
      ))}
    </>
  );
}

function FeltPanels({ xs }: { xs: number[] }) {
  return (
    <>
      {xs.map((x, i) => (
        <Block key={i} position={[x, 1.45 + (i % 2) * 0.18, WALL_T / 2 + 0.025]} size={[0.6, 0.6, 0.05]} color={i % 2 ? "#9fb1a3" : COMMON.felt} roughness={1} />
      ))}
    </>
  );
}

function Table({ table, pal }: { table: TableSpec; pal: Palette }) {
  const top = 0.74;
  if (table.kind === "round") {
    return (
      <group position={[table.x, 0, table.z]}>
        <Cyl position={[0, top, 0]} radius={table.w / 2} height={0.045} color={pal.wood} segments={40} roughness={0.5} />
        <Cyl position={[0, top / 2, 0]} radius={0.05} height={top} color={pal.metal} segments={12} metalness={0.6} roughness={0.35} />
        <Cyl position={[0, 0.015, 0]} radius={0.3} height={0.03} color={pal.metal} segments={28} metalness={0.6} roughness={0.35} />
      </group>
    );
  }
  const legInset = table.kind === "desk" ? 0.04 : 0.15;
  return (
    <group position={[table.x, 0, table.z]}>
      <Block position={[0, top, 0]} size={[table.w, 0.05, table.d]} color={pal.wood} roughness={0.5} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Block position={[s * (table.w / 2 - legInset), top / 2, 0]} size={[0.05, top - 0.03, table.d * 0.8]} color={pal.metal} metalness={0.6} roughness={0.4} />
          <Block position={[s * (table.w / 2 - legInset), 0.02, 0]} size={[0.09, 0.04, table.d * 0.88]} color={pal.metal} metalness={0.6} roughness={0.4} />
        </group>
      ))}
    </group>
  );
}

export function RoomDiorama({ spec }: { spec: RoomSpec }) {
  const { w, d, h } = roomDims(spec);
  const pal = PALETTES[spec.tone];
  const hero = spec.detail === "hero";
  const has = (f: RoomSpec["features"][number]) => spec.features.includes(f);
  const walls = useMemo(() => wallDefs(w, d), [w, d]);
  const { table, seats } = useMemo(() => furnitureLayout(spec), [spec]);

  const root = useRef<THREE.Group>(null);
  const wallRefs = useRef<(THREE.Group | null)[]>([]);
  const stubRefs = useRef<(THREE.Mesh | null)[]>([]);
  const camLocal = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ camera }) => {
    const g = root.current;
    if (!g) return;
    camLocal.copy(camera.position);
    g.worldToLocal(camLocal);
    walls.forEach((wd, i) => {
      const cut = isCutaway(camLocal, wd);
      const wall = wallRefs.current[i];
      const stub = stubRefs.current[i];
      if (wall) wall.visible = !cut;
      if (stub) stub.visible = cut;
    });
  });

  // ---- Wall fixtures (each in its wall's local frame; +z faces the room).
  const [back, front, left, right] = walls;
  const winX = hero ? table.x : 0;
  const winW = hero ? 3.4 : has("natural-light") ? Math.min(back.length * 0.62, 3.0) : Math.min(back.length * 0.42, 1.8);
  const windowOpening: Opening = { x0: winX - winW / 2, x1: winX + winW / 2, y0: 0.85, y1: h - 0.38 };
  const panes = winW > 2.2 ? 3 : 2;

  const doorW = has("accessible") ? 1.05 : 0.9;
  const doorX0 = hero ? 0.15 : right.length / 2 - doorW - 0.35;
  const doorOpening: Opening = { x0: doorX0, x1: doorX0 + doorW, y0: 0, y1: 2.1 };

  const hasBoard = has("whiteboard");
  const hasDisplay = has("display");
  const boardW = Math.min(1.6, left.length * 0.38);
  const displayW = Math.min(1.25, left.length * 0.3);

  const fixtures: Record<string, React.ReactNode> = {
    back: (
      <>
        <WindowFrame o={windowOpening} panes={panes} light={hero} />
        <Block position={[winX, windowOpening.y0 - 0.01, WALL_T / 2 + 0.09]} size={[winW + 0.2, 0.04, 0.2]} color={pal.wood} />
        <Skirting L={back.length} color={pal.trim} />
      </>
    ),
    left: (
      <>
        {hasBoard && <Whiteboard x={hasDisplay ? left.length * 0.2 : 0} w={boardW} />}
        {hasDisplay && <Display x={hasBoard ? -left.length * 0.24 : 0} w={displayW} conf={has("video-conf")} />}
        {!hasBoard && !hasDisplay && <FeltSlats from={-left.length * 0.3} to={left.length * 0.3} color={COMMON.felt} />}
        <Skirting L={left.length} color={pal.trim} />
      </>
    ),
    front: (
      <>
        {has("quiet") ? (
          <FeltPanels xs={[-0.75, 0, 0.75].filter((x) => Math.abs(x) < front.length / 2 - 0.5)} />
        ) : (
          <WallArt position={[hero ? 1.0 : 0, 1.55, WALL_T / 2]} w={hero ? 1.1 : 0.8} h={hero ? 0.8 : 0.6} />
        )}
        {(hero || spec.layout === "seminar") && <Clock position={[hero ? -1.6 : -1.4, 2.05, WALL_T / 2]} />}
        <Skirting L={front.length} color={pal.trim} />
      </>
    ),
    right: (
      <>
        <Door x0={doorX0} width={doorW} pal={pal} accessible={has("accessible")} />
        {hero && <Bookshelf position={[-1.35, 0, WALL_T / 2]} w={1.7} h={2.1} wood={pal.wood} woodDark={pal.woodDark} />}
        <Skirting L={right.length} color={pal.trim} gap={[doorX0, doorX0 + doorW]} />
      </>
    ),
  };
  const openings: Record<string, Opening | undefined> = { back: windowOpening, right: doorOpening };

  // ---- Table-top items
  const forward = (rot: number, dist: number): [number, number] => [-Math.sin(rot) * dist, -Math.cos(rot) * dist];
  const laptopSeats = seats.filter((_, i) => i % 2 === 0).slice(0, hero ? 3 : 3);
  const tableTop = 0.765;

  const rafters = hero ? [-1.6, table.z, 1.9] : spec.layout === "focus" ? [] : [table.z];
  const pendantXs =
    spec.layout === "pod" ? [table.x] : spec.layout === "focus" ? [] : hero ? [-0.8, 0, 0.8].map((o) => table.x + o) : [table.x - table.w / 4, table.x + table.w / 4];

  return (
    <group ref={root}>
      {/* Plinth, edge band and soft ground shadow */}
      <Block position={[0, -0.14, 0]} size={[w + 0.5, 0.28, d + 0.5]} color={pal.plinth} roughness={0.7} />
      <Block
        position={[0, -0.012, 0]}
        size={[w + 0.52, 0.02, d + 0.52]}
        color={pal.plinthEdge}
        emissive={hero ? pal.plinthEdge : undefined}
        emissiveIntensity={hero ? 0.9 : 0}
        cast={false}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.29, 0]}>
        <planeGeometry args={[(w + 0.5) * 1.7, (d + 0.5) * 1.7]} />
        <meshBasicMaterial map={blobShadowTexture()} transparent depthWrite={false} />
      </mesh>

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={plankTexture(w, d)} color={pal.floor} roughness={0.75} />
      </mesh>
      {(hero || spec.layout === "group" || spec.layout === "seminar") && (
        <Block position={[table.x, 0.008, table.z]} size={[table.w + 1.4, 0.012, table.d + 1.6]} color={hero ? "#b9ad9c" : pal.wallAlt} roughness={1} cast={false} />
      )}

      {/* Walls with cutaway stubs */}
      {walls.map((wd, i) => (
        <group key={wd.key}>
          <group
            ref={(el) => {
              wallRefs.current[i] = el;
            }}
            position={[wd.position[0], 0, wd.position[1]]}
            rotation={[0, wd.rotationY, 0]}
          >
            <WallBody L={wd.length} h={h} color={i % 2 ? pal.wallAlt : pal.wall} opening={openings[wd.key]} />
            {fixtures[wd.key]}
          </group>
          <mesh
            ref={(el) => {
              stubRefs.current[i] = el;
            }}
            visible={false}
            position={[wd.position[0], 0.11, wd.position[1]]}
            rotation={[0, wd.rotationY, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[wd.length, 0.22, WALL_T]} />
            <meshStandardMaterial color={i % 2 ? pal.wallAlt : pal.wall} roughness={0.85} />
          </mesh>
        </group>
      ))}

      {/* Exposed rafters and pendants */}
      {rafters.map((z) => (
        <Block key={z} position={[0, h + 0.07, z]} size={[w + 2 * WALL_T, 0.14, 0.12]} color={pal.woodDark} />
      ))}
      {pendantXs.map((x) => (
        <Pendant key={x} x={x} z={table.z} top={h} light={hero} />
      ))}

      {/* Furniture */}
      <Table table={table} pal={pal} />
      {seats.map((s, i) => (
        <Chair key={i} position={[s.x, 0, s.z]} rotation={s.rotation} color={pal.upholstery} metal={pal.metal} />
      ))}
      {laptopSeats.map((s, i) => {
        const [fx, fz] = forward(s.rotation, 0.64);
        return <Laptop key={i} position={[s.x + fx, tableTop, s.z + fz]} rotation={s.rotation} />;
      })}
      {spec.layout === "focus" && <DeskLamp position={[table.x + table.w / 2 - 0.2, tableTop, table.z - 0.12]} rotation={Math.PI} />}
      {spec.layout !== "pod" && <BookStack position={[table.x + table.w / 2 - 0.35, tableTop, table.z + (table.kind === "desk" ? 0 : 0.15)]} rotation={0.3} />}
      {hero && (
        <>
          <Mug position={[table.x - 0.1, tableTop, table.z - 0.18]} />
          <Block position={[table.x + 0.35, tableTop + 0.006, table.z + 0.22]} size={[0.22, 0.01, 0.3]} color={COMMON.paper} rotation={[0, 0.3, 0]} cast={false} />
        </>
      )}
      {has("power") && table.kind !== "desk" && (
        <>
          <PowerBox position={[table.x - table.w / 2 - 0.25, 0, table.z]} />
          {table.kind === "rect" && <Block position={[table.x, tableTop + 0.012, table.z]} size={[Math.min(0.9, table.w * 0.5), 0.02, 0.12]} color={COMMON.inkDeep} roughness={0.4} cast={false} />}
        </>
      )}

      <Plant position={[-w / 2 + 0.4, 0, d / 2 - 0.4]} scale={hero ? 1.1 : 0.9} />

      {hero && (
        <>
          {/* Window counter with stools */}
          <Block position={[winX, 0.74, -d / 2 + 0.26]} size={[winW, 0.045, 0.44]} color={pal.wood} roughness={0.5} />
          {[-1, 1].map((s) => (
            <Block key={s} position={[winX + s * (winW / 2 - 0.06), 0.37, -d / 2 + 0.26]} size={[0.05, 0.72, 0.4]} color={pal.metal} metalness={0.6} roughness={0.4} />
          ))}
          <DeskLamp position={[winX + winW / 2 - 0.35, 0.765, -d / 2 + 0.24]} rotation={Math.PI} />
          <Laptop position={[winX - 0.7, 0.765, -d / 2 + 0.3]} rotation={0} />
          <Stool position={[winX - 0.7, 0, -d / 2 + 0.78]} color={pal.upholstery} metal={pal.metal} />
          <Stool position={[winX + 0.5, 0, -d / 2 + 0.78]} color={pal.upholstery} metal={pal.metal} />

          {/* Lounge corner */}
          <Armchair position={[w / 2 - 1.05, 0, d / 2 - 0.95]} rotation={Math.atan2(w / 2 - 1.05 + 0.6, d / 2 - 0.95)} color="#b9694a" />
          <SideTable position={[w / 2 - 1.85, 0, d / 2 - 0.6]} />
          <FloorLamp position={[w / 2 - 0.35, 0, d / 2 - 0.35]} />
          <Plant position={[w / 2 - 0.4, 0, -d / 2 + 0.4]} scale={1.2} />
        </>
      )}
    </group>
  );
}
