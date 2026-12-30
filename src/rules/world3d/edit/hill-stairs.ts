import { DENSITY_CODES, findPaintCode, type StairsNode, type TerrainNode, type WorldMaterial, type WorldNode } from "../nodes";
import { findFlatDistanceMm, roundVec, type Vec3Mm } from "../units";
import type { MakeId, NodeEdits } from "./document";
import { buildStairs, type StairsTrouble } from "./stairs";
import { findGroundHeight, followTerrain } from "./terrain-brush";

/// Крутіше сходами вже не піднятись: стільки ж, скільки в домі.
const STEEPEST = 0.8;
const FLIGHT_MM = 2000;
const LEAST_RISE_MM = 150;
/// Земля під сходами трохи нижча за сходинки, інакше трава пробивається крізь камінь.
const UNDER_TREAD_MM = 60;
const HILL_STAIRS = "Сходи по схилу";

const OFF_LAND: StairsTrouble = { short: "Сходи виходять за край землі", advice: "Проведіть їх по землі." };
const TOO_STEEP: StairsTrouble = { short: "Занадто круто", advice: "Ведіть довше, навскоси по схилу: вийдуть сходи зигзагом." };
const FLAT: StairsTrouble = { short: "Тут рівно, сходи не потрібні", advice: "Проведіть від підніжжя вгору по схилу." };

export type HillStairsPlan = { points: readonly Vec3Mm[]; width: number; material: WorldMaterial; hasRail: boolean };
type Spot = { x: number; y: number; z: number; along: number };

/// Проведена по горі лінія стає камʼяними сходами: у скелі вирубується пологий хід, по ньому лягають марші.
export function layHillStairs(nodes: readonly WorldNode[], plan: HillStairsPlan, makeId: MakeId): { edits: NodeEdits } | { trouble: StairsTrouble } {
  const tiles = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const path = samplePath(tiles, plan.points);
  if (!path || path.length < 2) return { trouble: OFF_LAND };
  const ramp = easeRamp(path);
  if (!ramp) return { trouble: TOO_STEEP };
  const flights = buildFlights(ramp, plan, findFreeName(nodes), makeId);
  if (!flights.length) return { trouble: FLAT };
  const carved = carveRamp(tiles, ramp, plan.width);
  return { edits: { put: [...carved, ...followTerrain(nodes, tiles, carved), ...flights] } };
}

function samplePath(tiles: readonly TerrainNode[], points: readonly Vec3Mm[]): Spot[] | null {
  const spots: Spot[] = [];
  let along = 0;
  for (const [index, to] of points.entries()) {
    const from = points[index - 1] ?? to;
    const length = findFlatDistanceMm(from, to);
    const count = index ? Math.ceil(length / FLIGHT_MM) : 1;
    for (let step = 1; step <= count; step += 1) {
      const share = step / count;
      const [x, z] = [from[0] + (to[0] - from[0]) * share, from[2] + (to[2] - from[2]) * share];
      const y = findGroundHeight(tiles, x, z);
      if (y === null) return null;
      spots.push({ x, y, z, along: along + length * share });
    }
    along += length;
  }
  return spots;
}

/// Кінці лишаються на землі, а між ними хід іде за схилом, але ніде не крутіше, ніж ходять ногами.
function easeRamp(path: readonly Spot[]): Spot[] | null {
  const [start, end] = [path[0], path[path.length - 1]];
  if (Math.abs(end.y - start.y) > STEEPEST * end.along + 1) return null;
  let [y, along] = [start.y, 0];
  return path.map((spot) => {
    const [reach, left] = [STEEPEST * (spot.along - along), STEEPEST * (end.along - spot.along)];
    y = clamp(clamp(spot.y, y - reach, y + reach), end.y - left, end.y + left);
    along = spot.along;
    return { ...spot, y: Math.round(y) };
  });
}

const clamp = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

/// Марш завжди росте від нижньої точки до верхньої, куди б не вели лінію.
function buildFlights(ramp: readonly Spot[], { width, material, hasRail }: HillStairsPlan, group: string, makeId: MakeId): StairsNode[] {
  return ramp.slice(1).flatMap((spot, index) => {
    const [low, high] = [ramp[index], spot].sort((a, b) => a.y - b.y);
    const run = Math.round(Math.hypot(high.x - low.x, high.z - low.z));
    if (high.y - low.y < LEAST_RISE_MM || !run) return [];
    const yaw = Math.round((Math.atan2(high.x - low.x, high.z - low.z) * 180) / Math.PI + 360) % 360;
    const at = roundVec([low.x, low.y, low.z]);
    const flight = buildStairs({ at, yaw, width, rise: high.y - low.y, turn: "none", material, hasRail }, makeId("stairs"), { group });
    return [{ ...flight, size: [width, high.y - low.y, run] as Vec3Mm, isSolid: true }];
  });
}

function findFreeName(nodes: readonly WorldNode[]): string {
  const taken = new Set(nodes.map((node) => node.group));
  let number = 1;
  while (taken.has(`${HILL_STAIRS} ${number}`)) number += 1;
  return `${HILL_STAIRS} ${number}`;
}

function findRampAt(ramp: readonly Spot[], x: number, z: number): { away: number; y: number } {
  let nearest = { away: Infinity, y: 0 };
  for (let index = 1; index < ramp.length; index += 1) {
    const [from, to] = [ramp[index - 1], ramp[index]];
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const share = clamp(((x - from.x) * dx + (z - from.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const away = Math.hypot(x - from.x - dx * share, z - from.z - dz * share);
    if (away < nearest.away) nearest = { away, y: from.y + (to.y - from.y) * share };
  }
  return nearest;
}

/// Лише ті плитки, що змінились: вершини під ходом сідають на його висоту, клітинки стають щебенем без рослин.
function carveRamp(tiles: readonly TerrainNode[], ramp: readonly Spot[], width: number): TerrainNode[] {
  const gravel = findPaintCode("gravel");
  return tiles.flatMap((tile) => {
    const { at, cell, columns, rows, growth } = tile;
    const heights = tile.heights.map((height, vertex) => {
      const [x, z] = [at[0] + (vertex % (columns + 1)) * cell, at[2] + Math.floor(vertex / (columns + 1)) * cell];
      const { away, y } = findRampAt(ramp, x, z);
      return away <= width / 2 + cell * 0.75 ? Math.round(y - UNDER_TREAD_MM - at[1]) : height;
    });
    const isPath = Array.from({ length: columns * rows }, (_, square) => findRampAt(ramp, at[0] + (square % columns + 0.5) * cell, at[2] + (Math.floor(square / columns) + 0.5) * cell).away <= width / 2 + cell / 2);
    if (!isPath.includes(true) && heights.every((height, vertex) => height === tile.heights[vertex])) return [];
    const paint = [...tile.paint].map((code, square) => (isPath[square] ? gravel : code)).join("");
    const density = growth && [...growth.density].map((code, square) => (isPath[square] ? DENSITY_CODES[0] : code)).join("");
    return [{ ...tile, heights, paint, ...(growth && { growth: { ...growth, density: density! } }) }];
  });
}
