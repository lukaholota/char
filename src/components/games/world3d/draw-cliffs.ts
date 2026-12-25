import { Vector3, type BufferGeometry } from "three";
import type { TerrainNode } from "@/rules/world3d/nodes";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { buildCorners, findGroundNormal, isInCut, type Corner, type Ground } from "./build-terrain";

const STEEP = 1.15;
const BED = 1.15;
const JOINT = 1.7;
type Grain = { across: number; row: number; most: number };
const FINE: Grain = { across: 5, row: 0.28, most: 28 };
const COARSE: Grain = { across: 3, row: 0.56, most: 16 };
const TAPER = 0.45;
const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => [dx, dz] as const));

/// Поверх крутих клітинок лягає скельна шкіра: пласти на спільних рівнях і зсунуті брили замість гладкої завіси.
export function buildCliffs(ground: Ground, terrains: readonly TerrainNode[] = ground.terrains, isLight = false): BufferGeometry | null {
  const corners: Corner[] = [];
  const triangles: number[] = [];
  for (const node of terrains)
    for (let row = 0; row < node.rows; row += 1)
      for (let column = 0; column < node.columns; column += 1) coverCell(corners, triangles, ground, node, column, row, isLight ? COARSE : FINE);
  return triangles.length ? buildCorners(corners, triangles) : null;
}

const readCorners = (ground: Ground, x: number, z: number, cell: number) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => ground.findHeight(x + dx * cell, z + dz * cell) ?? ground.findHeight(x, z) ?? 0);
const findDrop = (heights: readonly number[]) => Math.max(...heights) - Math.min(...heights);

function coverCell(corners: Corner[], triangles: number[], ground: Ground, node: TerrainNode, column: number, row: number, grain: Grain) {
  const cell = node.cell / 1000;
  const [startX, startZ] = [node.at[0] / 1000 + column * cell, node.at[2] / 1000 + row * cell];
  const [a, b, c, d] = readCorners(ground, startX, startZ, cell);
  const drop = findDrop([a, b, c, d]);
  if (drop / cell < STEEP) return;
  if (ground.cuts.length && isInCut(ground.cuts, startX + cell / 2, (a + b + c + d) / 4, startZ + cell / 2)) return;
  const [wide, deep] = [[a - b, c - d], [a - c, b - d]].map((falls) => Math.min(grain.most, Math.max(Math.ceil(grain.across * cell), Math.ceil(Math.max(...falls.map(Math.abs)) / grain.row))));
  const facings = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => findGroundNormal(ground, startX + dx * cell, startZ + dz * cell));
  const gentle = AROUND.map(([dx, dz]) => [startX + dx * cell, startZ + dz * cell] as const).filter(([x, z]) => findDrop(readCorners(ground, x, z, cell)) / cell < STEEP);
  const findHold = (x: number, z: number) => Math.min(1, ...gentle.map(([fromX, fromZ]) => Math.hypot(Math.max(fromX - x, 0, x - fromX - cell), Math.max(fromZ - z, 0, z - fromZ - cell)) / TAPER));
  const place = (u: number, v: number) => {
    const [x, z] = [startX + (cell * u) / wide, startZ + (cell * v) / deep];
    return pushOut(ground, x, z, blendFacing(facings, u / wide, v / deep), ease(findHold(x, z)));
  };
  const spots = Array.from({ length: deep + 3 }, (_, v) => Array.from({ length: wide + 3 }, (_, u) => place(u - 1, v - 1)));
  const first = corners.length;
  for (let v = 1; v <= deep + 1; v += 1)
    for (let u = 1; u <= wide + 1; u += 1) {
      const { x, y, z } = spots[v][u];
      const normal = spots[v + 1][u].clone().sub(spots[v - 1][u]).cross(spots[v][u + 1].clone().sub(spots[v][u - 1])).normalize();
      const facing = blendFacing(facings, (u - 1) / wide, (v - 1) / deep);
      corners.push({ x, y, z, normal: steepen(normal, facing, 1 - 0.38 * ease(findHold(x, z))) });
    }
  for (let v = 0; v < deep; v += 1)
    for (let u = 0; u < wide; u += 1) {
      const at = first + v * (wide + 1) + u;
      const [here, next, below, across] = [at, at + 1, at + wide + 1, at + wide + 2];
      const isLevelAcross = Math.abs(corners[next].y - corners[below].y) <= Math.abs(corners[here].y - corners[across].y);
      if (isLevelAcross) triangles.push(here, below, next, across, next, below);
      else triangles.push(here, below, across, here, across, next);
    }
}

type Facing = readonly [number, number, number];

const blendFacing = ([a, b, c, d]: readonly Facing[], u: number, v: number): Facing => {
  const blend = (axis: 0 | 1 | 2) => (a[axis] * (1 - u) + b[axis] * u) * (1 - v) + (c[axis] * (1 - u) + d[axis] * u) * v;
  return [blend(0), blend(1), blend(2)];
};

/// Верх кожної брили — теж скеля: з прямовисною нормаллю шейдер стелив би на неї рівну плитку ґрунту.
function steepen({ x, y, z }: Vector3, [outX, , outZ]: Facing, most: number): Facing {
  const flat = Math.hypot(outX, outZ);
  if (y <= most || flat < 0.01) return [x, y, z];
  const share = Math.sqrt(1 - most * most) / flat;
  return [outX * share, most, outZ * share];
}

/// hold — нуль на межі з пологою клітинкою: полиця не зависає над травою.
function pushOut(ground: Ground, x: number, z: number, [nx, ny, nz]: Facing, hold: number): Vector3 {
  const y = ground.findHeight(x, z) ?? 0;
  const flat = Math.hypot(nx, nz);
  if (flat < 0.01) return new Vector3(x, y, z);
  const [outX, outZ] = [nx / flat, nz / flat];
  const reach = findLedge(x * outZ - z * outX, y, x, z) * Math.min(1, Math.max(0, (0.68 - ny) / 0.22)) * hold;
  return new Vector3(x + outX * reach, y + 0.02, z + outZ * reach);
}

const scatter = (a: number, b: number) => { const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return value - Math.floor(value); };
const ease = (value: number) => value * value * (3 - 2 * value);

/// Кожен пласт розбито тріщинами на брили, і кожна виступає зі стіни на свою глибину. Ті самі рівні пластів рахує шейдер ґрунту, щоб затемнити шви.
function findLedge(along: number, y: number, x: number, z: number): number {
  const even = (y + findNoise(x, z, 11) * 1.3) / BED;
  const level = even + 0.36 * Math.sin(even * 2.3);
  const bed = Math.floor(level);
  const share = level - bed;
  const readBlock = (row: number) => {
    const joint = along / JOINT + scatter(row, 3) * 5;
    const block = Math.floor(joint);
    const inside = joint - block;
    const crack = Math.min(1, Math.min(inside, 1 - inside) / 0.12);
    return (scatter(block, row) * 0.4 + scatter(row, 9) * 0.3 + 0.04) * (0.72 + 0.28 * crack);
  };
  const lip = ease(Math.min(1, share / 0.2));
  return 0.05 + (readBlock(bed - 1) * (1 - lip) + readBlock(bed) * lip) * (1 - 0.35 * ease(Math.max(0, (share - 0.7) / 0.3)));
}
