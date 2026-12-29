import { BufferAttribute, Vector3, type BufferGeometry } from "three";
import type { CutNode, RoofNode, TerrainNode, WorldNode } from "@/rules/world3d/nodes";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { buildCorners, findGroundNormal, isInCut, type Corner, type Ground } from "./build-terrain";
import { findBedLevel, findBlock, readBed, rollBed } from "./rock-beds";

const STEEP = 1.15;
type Spot = { at: Vector3; shade: number };
type Grain = { across: number; row: number; most: number };
const GRAINS = { high: { across: 4, row: 0.34, most: 24 }, light: { across: 2, row: 0.7, most: 14 } } as const satisfies Record<string, Grain>;
const TAPER = 0.45;
/// Два-три великі виступи на стіну, а між ними ніші: пласти то стоять полицями, то ховаються.
const SWELL_METERS = 2.4;
const [NICHE, BUTTRESS] = [0.22, 0.34];
const BUTTRESS_METERS = 0.45;
/// Відбите світло не знає нормалі: без тіні ніша зливалася б із виступом. Різкіший стрибок читався б світлою смугою на всю стіну.
const [NICHE_SHADE, BUTTRESS_SHADE] = [-0.28, 0.04];
/// Шкіра трохи над схилом: в одній площині вони блимали б.
const LIFT = 0.02;
const FAR_BELOW_MM = 100_000;
/// Брила скелі завширшки до чотирьох метрів звисала б крізь стелю й заходила в залу, тож печерна порода йде трохи далі за склепіння.
const [OVER_LID_MM, BESIDE_LID_MM] = [1500, 1000];
const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => [dx, dz] as const));

/// Під склепінням схили вкриває печерна порода, тож скелі просто неба тут не потрібні.
export const listCaveBoxes = (nodes: readonly WorldNode[]): CutNode[] => nodes
  .filter((node): node is RoofNode => node.kind === "roof" && node.shape === "vault")
  .map(({ id, at, yaw, size: [width, rise, depth] }) => ({ id: `${id}:cave`, kind: "cut", at: [at[0], at[1] - FAR_BELOW_MM, at[2]], yaw, size: [width + 2 * BESIDE_LID_MM, FAR_BELOW_MM + rise + OVER_LID_MM, depth + 2 * BESIDE_LID_MM] }) as CutNode);

export const buildCaveWalls = (...world: Parameters<typeof layCaveWalls>) => finishSteps(layCaveWalls(...world));

export function* layCaveWalls(ground: Ground, terrains: readonly TerrainNode[], boxes: readonly CutNode[], isLight = false): Steps<BufferGeometry | null> {
  if (!boxes.length) return null;
  const corners: Corner[] = [];
  const shades: number[] = [];
  const triangles: number[] = [];
  const grain = isLight ? GRAINS.light : GRAINS.high;
  for (const node of terrains)
    for (let row = 0; row < node.rows; row += 1)
      for (let column = 0; column < node.columns; column += 1) {
        const cell = node.cell / 1000;
        const [x, z] = [node.at[0] / 1000 + column * cell, node.at[2] / 1000 + row * cell];
        if (!isCaveWall(ground, boxes, x, z, cell)) continue;
        coverCell(corners, shades, triangles, ground, boxes, x, z, cell, grain);
        yield;
      }
  if (!triangles.length) return null;
  return buildCorners(corners, triangles).setAttribute("shade", new BufferAttribute(new Int8Array(shades.flatMap((shade) => [Math.round(shade * 127), 0, 0, 127])), 4, true));
}

const readCorners = (ground: Ground, x: number, z: number, cell: number) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => ground.findHeight(x + dx * cell, z + dz * cell) ?? ground.findHeight(x, z) ?? 0);

function isCaveWall(ground: Ground, boxes: readonly CutNode[], x: number, z: number, cell: number): boolean {
  const heights = readCorners(ground, x, z, cell);
  if ((Math.max(...heights) - Math.min(...heights)) / cell < STEEP) return false;
  const [middleX, height, middleZ] = [x + cell / 2, heights.reduce((sum, value) => sum + value) / 4, z + cell / 2];
  return isInCut(boxes, middleX, height, middleZ) && !isInCut(ground.cuts, middleX, height, middleZ);
}

function coverCell(corners: Corner[], shades: number[], triangles: number[], ground: Ground, boxes: readonly CutNode[], startX: number, startZ: number, cell: number, grain: Grain) {
  const [a, b, c, d] = readCorners(ground, startX, startZ, cell);
  const [wide, deep] = [[a - b, c - d], [a - c, b - d]].map((falls) => Math.min(grain.most, Math.max(Math.ceil(grain.across * cell), Math.ceil(Math.max(...falls.map(Math.abs)) / grain.row))));
  const facings = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => findGroundNormal(ground, startX + dx * cell, startZ + dz * cell));
  const bare = AROUND.map(([dx, dz]) => [startX + dx * cell, startZ + dz * cell] as const).filter(([x, z]) => !isCaveWall(ground, boxes, x, z, cell));
  /// Нуль на межі з голою клітинкою: полиця не зависає над підлогою.
  const findHold = (x: number, z: number) => ease(Math.min(1, ...bare.map(([fromX, fromZ]) => Math.hypot(Math.max(fromX - x, 0, x - fromX - cell), Math.max(fromZ - z, 0, z - fromZ - cell)) / TAPER)));
  const place = (u: number, v: number) => {
    const [x, z] = [startX + (cell * u) / wide, startZ + (cell * v) / deep];
    return pushOut(ground, x, z, blendFacing(facings, u / wide, v / deep), findHold(x, z));
  };
  const spots = Array.from({ length: deep + 3 }, (_, v) => Array.from({ length: wide + 3 }, (_, u) => place(u - 1, v - 1)));
  const first = corners.length;
  for (let v = 1; v <= deep + 1; v += 1)
    for (let u = 1; u <= wide + 1; u += 1) {
      const { at: { x, y, z }, shade } = spots[v][u];
      const normal = spots[v + 1][u].at.clone().sub(spots[v - 1][u].at).cross(spots[v][u + 1].at.clone().sub(spots[v][u - 1].at)).normalize();
      corners.push({ x, y, z, normal: steepen(normal, blendFacing(facings, (u - 1) / wide, (v - 1) / deep), 1 - 0.38 * findHold(x, z)) });
      shades.push(shade);
    }
  for (let v = 0; v < deep; v += 1)
    for (let u = 0; u < wide; u += 1) {
      const here = first + v * (wide + 1) + u;
      const [next, below, across] = [here + 1, here + wide + 1, here + wide + 2];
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

/// Верх полиці — теж скеля: з прямовисною нормаллю шейдер стелив би на неї підлогу.
function steepen({ x, y, z }: Vector3, [outX, , outZ]: Facing, most: number): Facing {
  const flat = Math.hypot(outX, outZ);
  if (y <= most || flat < 0.01) return [x, y, z];
  const share = Math.sqrt(1 - most * most) / flat;
  return [outX * share, most, outZ * share];
}

function pushOut(ground: Ground, x: number, z: number, [nx, ny, nz]: Facing, hold: number): Spot {
  const y = ground.findHeight(x, z) ?? 0;
  const flat = Math.hypot(nx, nz);
  if (flat < 0.01) return { at: new Vector3(x, y, z), shade: 0 };
  const [outX, outZ] = [nx / flat, nz / flat];
  const share = Math.min(1, Math.max(0, (0.68 - ny) / 0.22)) * hold;
  const ledge = findCaveLedge(x, y, z, Math.abs(outX) > Math.abs(outZ));
  const shade = share * (NICHE_SHADE + (BUTTRESS_SHADE - NICHE_SHADE) * ease((ledge - 0.08) / 0.42));
  return { at: new Vector3(x + outX * ledge * share, y + LIFT, z + outZ * ledge * share), shade };
}

const ease = (value: number) => { const share = Math.min(1, Math.max(0, value)); return share * share * (3 - 2 * share); };

/// Край виступу зсувається на кожному пласті: рівний зверху донизу читався б пілястрою.
const findSwell = (x: number, y: number, z: number, layer: number) => {
  const jog = 1.5 * rollBed(layer * 3.1 + 0.7);
  return ease(findNoise(x + y * 0.3 + jog, z - y * 0.25 + jog, SWELL_METERS) * 5 + 0.5);
};

/// Кожна брила пласта виступає на свою глибину, а сусідні переходять одна в одну похило, без прямовисного стику.
export function findCaveLedge(x: number, y: number, z: number, isFacingX: boolean): number {
  const level = findBedLevel(x, y, z);
  const { bed, above, thick } = readBed(level);
  const along = isFacingX ? z : x;
  const findDepth = (layer: number, height: number) => {
    const spot = findBlock(layer, height, along);
    const block = Math.floor(spot);
    const findReach = (index: number) => 0.45 * rollBed(index * 1.7 + layer * 5.3) + 0.25 * rollBed(layer * 2.3 + 0.11);
    const share = ease((spot - block - 0.45) / 0.55);
    const swell = findSwell(x, y, z, layer);
    return swell * BUTTRESS_METERS + (findReach(block) * (1 - share) + findReach(block + 1) * share) * (NICHE + (BUTTRESS - NICHE) * swell);
  };
  const lip = ease(above / Math.min(0.36, thick * 0.55));
  const depth = findDepth(bed - 1, readBed(level - above - 0.001).thick) * (1 - lip) + findDepth(bed, above) * lip;
  return 0.05 + depth * (1 - 0.35 * ease(1 - (thick - above) / 0.25));
}
