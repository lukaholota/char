import { describe, expect, it } from "vitest";
import type { BufferGeometry } from "three";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { buildOutskirts } from "@/components/games/world3d/build-outskirts";
import { readGround } from "@/components/games/world3d/build-terrain";
import { BENDS, FAR_RIVER_PARS, findRim, placeFar } from "@/components/games/world3d/far-river";
import { buildWaterSurface } from "@/components/games/world3d/water-surface";
import { finishSteps } from "@/rules/world3d/movement/steps";
import type { WaterNode, WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const NEAR = 0.02;
const EDGES = [
  { name: "квадрат", edge: { minX: -40, minZ: -40, maxX: 40, maxZ: 40 } },
  { name: "довга мапа не від нуля", edge: { minX: 10, minZ: -70, maxX: 58, maxZ: 26 } },
];
type Edge = (typeof EDGES)[number]["edge"];

const smoothstep = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/// Та сама формула, що у відеокарти: текст шейдера, переписаний на JS дослівно.
function readShader({ minX, minZ, maxX, maxZ }: Edge) {
  const body = FAR_RIVER_PARS.slice(FAR_RIVER_PARS.indexOf("{") + 1, FAR_RIVER_PARS.lastIndexOf("}")).replaceAll("float ", "var ").replace(/\b(abs|max|sign)\(/g, "Math.$1(");
  const run = new Function("p", "uGroundFrame", "uGroundScale", "clamp", "smoothstep", "vec2", body) as (...parts: unknown[]) => { x: number; y: number };
  const scale = 0.5;
  const frame = { x: minX, y: minZ, z: (maxX - minX) * scale, w: (maxZ - minZ) * scale };
  return (x: number, z: number) => run({ x, y: z }, frame, scale, (value: number, low: number, high: number) => Math.min(high, Math.max(low, value)), smoothstep, (x: number, y: number) => ({ x, y }));
}

const listRim = ({ minX, minZ, maxX, maxZ }: Edge) => Array.from({ length: 41 }, (_, index) => index / 40).flatMap((share): [number, number, "x" | "z"][] => {
  const [x, z] = [minX + (maxX - minX) * share, minZ + (maxZ - minZ) * share];
  return [[x, minZ, "x"], [x, maxZ, "x"], [minX, z, "z"], [maxX, z, "z"]];
});
const FARS = [0, 5, 13, 20, 36, 47, 60, 81, 100, 133, 160, 200, 240];

describe.each(EDGES)("русло за краєм карти: $name", ({ edge }) => {
  it("зсув туди й назад повертає в ту саму точку краю", () => {
    const misses = listRim(edge).flatMap(([x, z]) => FARS.map((far) => {
      const spot = placeFar(edge, x, z, far);
      const rim = findRim(edge, spot.x, spot.z);
      return Math.max(Math.hypot(rim.x - x, rim.z - z), Math.abs(rim.far - far));
    }));
    expect(Math.max(...misses)).toBeLessThan(NEAR);
  });

  it("фарба у відеокарти лежить там, де берег і вода", () => {
    const readHome = readShader(edge);
    /// У куті обидва боки рівноправні й фарбу зведено в одну точку, тож звіряємо решту краю.
    const misses = listRim(edge).slice(8, -8).flatMap(([x, z, along]) => FARS.filter((far) => far > 0).map((far) => {
      const spot = placeFar(edge, x, z, far);
      const home = readHome(spot.x, spot.z);
      return Math.abs(along === "x" ? home.x - x : home.y - z);
    }));
    expect(Math.max(...misses)).toBeLessThan(NEAR);
  });

  it("за кутом фарба не рветься по діагоналі, а відстань до краю та сама", () => {
    const readHome = readShader(edge);
    for (const [cornerX, signX] of [[edge.minX, -1], [edge.maxX, 1]])
      for (const [cornerZ, signZ] of [[edge.minZ, -1], [edge.maxZ, 1]])
        for (const far of FARS.slice(1)) {
          const aside = readHome(cornerX + signX * (far + 1e-4), cornerZ + signZ * far);
          const ahead = readHome(cornerX + signX * far, cornerZ + signZ * (far + 1e-4));
          expect(Math.hypot(aside.x - ahead.x, aside.y - ahead.y)).toBeLessThan(NEAR);
          expect(Math.abs(Math.hypot(aside.x - cornerX, aside.y - cornerZ) - far)).toBeLessThan(NEAR);
        }
  });

  it("у межах карти ніщо не зсувається", () => {
    const readHome = readShader(edge);
    for (const [shareX, shareZ] of [[0, 0], [0.5, 0.5], [0.013, 0.97], [1, 1], [0.999, 0.4]]) {
      const [x, z] = [edge.minX + (edge.maxX - edge.minX) * shareX, edge.minZ + (edge.maxZ - edge.minZ) * shareZ];
      expect(readHome(x, z)).toEqual({ x, y: z });
      expect(findRim(edge, x, z).far).toBe(0);
    }
  });
});

it("дорога й русло за краєм повертають плавно: не крутіше за 20°, а перші метри йдуть прямо", () => {
  expect(BENDS[0][1]).toBe(0);
  const turns = [0, ...BENDS.slice(1).map(([far, shift], index) => (Math.atan2(shift - BENDS[index][1], far - BENDS[index][0]) * 180) / Math.PI)];
  expect(Math.max(...turns.map(Math.abs))).toBeLessThanOrEqual(20);
  expect(Math.max(...turns.slice(1).map((turn, index) => Math.abs(turn - turns[index])))).toBeLessThanOrEqual(12);
  const place = (far: number) => placeFar(EDGES[0].edge, 0, 40, far).x;
  expect(place(13)).toBeCloseTo(0, 6);
  expect(Math.abs(place(240) - place(100))).toBeGreaterThan(5);
});

const RIVERS: { name: string; at: [number, number, number]; yaw: number; size: [number, number, number] }[] = [
  { name: "посередині", at: [0, -500, 0], yaw: 0, size: [8000, 1500, 32000] },
  { name: "збоку, як після пензля", at: [7000, -500, 0], yaw: 0, size: [6000, 1500, 32000] },
  { name: "поперек карти", at: [0, -500, -6000], yaw: 90, size: [6000, 1500, 32000] },
  { name: "кінець уже виходить за край", at: [5000, -500, 3000], yaw: 0, size: [6000, 1500, 42000] },
];
const HALF = 16;
const EDGE = { minX: -HALF, minZ: -HALF, maxX: HALF, maxZ: HALF };
const readSpots = (geometry: BufferGeometry) => {
  const spots = geometry.getAttribute("position");
  return Array.from({ length: spots.count }, (_, index) => ({ x: spots.getX(index), z: spots.getZ(index) }));
};

it.each(RIVERS)("$name: вода й дно за краєм тягнуться від одних і тих самих точок берега", ({ at, yaw, size }) => {
  const river: WaterNode = { id: "river", kind: "water", at, yaw, size, style: "river" };
  const [middle, half] = [yaw ? at[2] / 1000 : at[0] / 1000, size[0] / 2000];
  const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x, z) => (Math.abs((yaw ? z : x) / 1000 - middle) < half ? -2000 : 0), findPaint: () => "grass" }), river];
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  const [sin, cos] = [Math.sin((yaw * Math.PI) / 180), Math.cos((yaw * Math.PI) / 180)];
  const water = readSpots(finishSteps(buildWaterSurface({ node: river, ground, speed: 1, falls: [], brinks: [], obstacles: [] })))
    .map(({ x, z }) => ({ x: at[0] / 1000 + x * cos + z * sin, z: at[2] / 1000 + z * cos - x * sin }))
    .map((spot) => findRim(EDGE, spot.x, spot.z)).filter(({ far }) => far > 12);
  const across = water.map(({ x, z }) => (yaw ? z : x) - middle);
  expect(new Set(water.map(({ far }) => Math.round(far)))).toEqual(new Set(BENDS.map(([far]) => far)));
  expect(Math.max(...across.map(Math.abs))).toBeLessThan(half + NEAR);
  expect(Math.max(...across)).toBeGreaterThan(half * 0.6);

  const land = readSpots(buildOutskirts(ground)!).map(({ x, z }) => findRim(EDGE, x, z)).filter(({ far }) => far > 12);
  const isOnRim = ({ x, z }: { x: number; z: number }) => [x, z].some((side) => Math.abs(Math.abs(side) - HALF) < NEAR) && [x, z].some((side) => Math.abs(side / 0.5 - Math.round(side / 0.5)) < NEAR);
  expect(land.filter((spot) => !isOnRim(spot))).toEqual([]);
});
