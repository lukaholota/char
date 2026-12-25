import { BufferAttribute, BufferGeometry } from "three";
import { findGrowth, findPaint, type Biome, type CutNode, type PropNode, type TerrainNode, type TerrainPaint, type WorldNode } from "@/rules/world3d/nodes";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { rotateFlat } from "@/rules/world3d/units";
import type { GroundMap } from "./ground-map";
import { listYards, type Edge, type Yard } from "./yards";

export type Growth = { biome: Biome | null; share: number; seed: number };
const WILD: Growth = { biome: null, share: 1, seed: 0 };
export type Ground = { map: GroundMap | null; findHeight: (x: number, z: number) => number | null; findPaint: (x: number, z: number) => TerrainPaint | null; findGrowth: (x: number, z: number) => Growth; terrains: TerrainNode[]; cuts: CutNode[]; wheels: PropNode[]; edge: Edge | null; yards: Yard[] };

export function readGround(nodes: readonly WorldNode[]): Ground {
  const terrains = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const cuts = nodes.filter((node): node is CutNode => node.kind === "cut");
  const isInside = (node: TerrainNode, x: number, z: number) => x >= node.at[0] && z >= node.at[2] && x <= node.at[0] + node.columns * node.cell && z <= node.at[2] + node.rows * node.cell;
  let recent: TerrainNode | undefined = terrains[0];
  const findAt = (x: number, z: number) => (recent && isInside(recent, x, z) ? recent : (recent = terrains.find((node) => isInside(node, x, z))));
  const edge = terrains.length ? {
    minX: Math.min(...terrains.map((node) => node.at[0])) / 1000, minZ: Math.min(...terrains.map((node) => node.at[2])) / 1000,
    maxX: Math.max(...terrains.map((node) => node.at[0] + node.columns * node.cell)) / 1000, maxZ: Math.max(...terrains.map((node) => node.at[2] + node.rows * node.cell)) / 1000,
  } : null;
  return {
    map: null, terrains, cuts, wheels: nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "millWheel"), edge, yards: edge ? listYards(nodes, edge) : [],
    findHeight: (x, z) => {
      const node = findAt(x * 1000, z * 1000);
      const height = node ? findTerrainHeight(node, x * 1000, z * 1000) : null;
      return height === null ? null : height / 1000;
    },
    findPaint: (x, z) => {
      const node = findAt(x * 1000, z * 1000);
      return node ? findPaint(node.paint[findCell(node, x, z)]) : null;
    },
    findGrowth: (x, z) => {
      const node = findAt(x * 1000, z * 1000);
      return node?.growth ? { ...findGrowth(node, findCell(node, x, z)), seed: node.growth.seed } : WILD;
    },
  };
}

function findCell(node: TerrainNode, x: number, z: number): number {
  const column = Math.min(node.columns - 1, Math.floor((x * 1000 - node.at[0]) / node.cell));
  return Math.min(node.rows - 1, Math.floor((z * 1000 - node.at[2]) / node.cell)) * node.columns + column;
}

export const isInCut = (cuts: readonly CutNode[], x: number, y: number, z: number) =>
  cuts.some((cut) => {
    const local = rotateFlat(x * 1000 - cut.at[0], z * 1000 - cut.at[2], -cut.yaw);
    return Math.abs(local.x) <= cut.size[0] / 2 && Math.abs(local.z) <= cut.size[2] / 2 && y * 1000 >= cut.at[1] - 50 && y * 1000 <= cut.at[1] + cut.size[1];
  });

/// Більший крок біля виїмки заходить за стіну погреба завтовшки 400 мм.
const CUT_STEP_MM = 500;

export type Corner = { x: number; y: number; z: number; normal: readonly [number, number, number] };

/// Кожна клітинка ділиться навпіл так само, як у правилах; фарби читає матеріал із мапи ґрунту.
/// Дрібніший поділ лише згладжує світло, а легкому профілю потрібен тільки там, де землю вирізано під погріб.
export function buildTerrainGeometry(node: TerrainNode, ground: Ground, isLight = false): BufferGeometry {
  const hasCut = ground.cuts.some(({ at, size }) => {
    const reach = Math.hypot(size[0], size[2]) / 2;
    return at[0] + reach >= node.at[0] && at[2] + reach >= node.at[2] && at[0] - reach <= node.at[0] + node.columns * node.cell && at[2] - reach <= node.at[2] + node.rows * node.cell;
  });
  const split = hasCut ? Math.ceil(node.cell / CUT_STEP_MM) : node.cell >= 1000 && !isLight ? 2 : 1;
  const step = node.cell / 1000 / split;
  const [columns, rows] = [node.columns * split, node.rows * split];
  const [startX, startZ] = [node.at[0] / 1000, node.at[2] / 1000];
  const corners: Corner[] = [];
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      const [x, z] = [startX + column * step, startZ + row * step];
      corners.push({ x, z, y: (findTerrainHeight(node, x * 1000, z * 1000) ?? 0) / 1000, normal: findGroundNormal(ground, x, z) });
    }
  const triangles: number[] = [];
  const findCorner = (row: number, column: number) => row * (columns + 1) + column;
  const isDug = (row: number, column: number) => {
    const [a, d] = [corners[findCorner(row, column)], corners[findCorner(row + 1, column + 1)]];
    return ground.cuts.length > 0 && isInCut(ground.cuts, (a.x + d.x) / 2, (a.y + d.y) / 2, (a.z + d.z) / 2);
  };
  const cover = (row: number, column: number) => {
    if (isDug(row, column)) return;
    const [a, b, c, d] = [findCorner(row, column), findCorner(row, column + 1), findCorner(row + 1, column), findCorner(row + 1, column + 1)];
    triangles.push(a, c, b, d, b, c);
  };
  /// Рівну клітинку дрібний поділ не міняє: висоти ті самі, а нормалі й так лежать посередині.
  const isWhole = (row: number, column: number) => {
    const parts = Array.from({ length: split * split }, (_, part) => [row + Math.floor(part / split), column + (part % split)] as const);
    return !parts.some(([partRow, partColumn]) => isDug(partRow, partColumn)) && (isLight || split > 2 || isEvenCell(corners, findCorner(row, column), columns + 1));
  };
  const wholes = split === 1 ? [] : Array.from({ length: node.rows }, (_, row) => Array.from({ length: node.columns }, (_, column) => isWhole(row * split, column * split)));
  for (let row = 0; row < rows; row += split)
    for (let column = 0; column < columns; column += split) {
      const [cellRow, cellColumn] = [row / split, column / split];
      if (split > 1 && wholes[cellRow][cellColumn]) {
        /// Сусід лишився дрібним — його вершина посеред ребра має бути і в нас, інакше крізь шов світить небо.
        /// Про сусідню ділянку звідси не видно, тож на її межі вершина є завжди; телефону там ділити нема чого.
        /// shortcut: лише для поділу навпіл, поширити, коли погріб вириють на карті з клітинкою понад метр.
        const needsMiddle = (dRow: number, dColumn: number) => split === 2 && !(wholes[cellRow + dRow]?.[cellColumn + dColumn] ?? isLight);
        coverWhole(triangles, findCorner(row, column), columns + 1, split, needsMiddle);
        continue;
      }
      for (let part = 0; part < split * split; part += 1) cover(row + Math.floor(part / split), column + (part % split));
    }
  return buildCorners(corners, triangles);
}

/// Косинус пів градуса: такої різниці світла не видно.
const EVEN = 0.99996;
function isEvenCell(corners: readonly Corner[], first: number, line: number): boolean {
  const read = (row: number, column: number) => corners[first + row * line + column].normal;
  return ([[0, 1, 0, 0, 0, 2], [1, 0, 0, 0, 2, 0], [1, 1, 0, 2, 2, 0], [1, 2, 0, 2, 2, 2], [2, 1, 2, 0, 2, 2]] as const).every(([row, column, fromRow, fromColumn, toRow, toColumn]) => {
    const [middle, from, to] = [read(row, column), read(fromRow, fromColumn), read(toRow, toColumn)];
    const sum = from.map((value, axis) => value + to[axis]);
    return sum.reduce((share, value, axis) => share + value * middle[axis], 0) >= EVEN * Math.hypot(...sum);
  });
}

/// Дві половини клітинки; половина з вершинами посеред ребер розкладається віялом від першої з них.
function coverWhole(triangles: number[], a: number, line: number, size: number, needsMiddle: (dRow: number, dColumn: number) => boolean) {
  const [b, c, d] = [a + size, a + line * size, a + (line + 1) * size];
  const listEdge = (from: number, to: number, isNeeded: boolean) => (isNeeded ? [from, (from + to) / 2] : [from]);
  for (const edge of [
    [...listEdge(a, c, needsMiddle(0, -1)), c, ...listEdge(b, a, needsMiddle(-1, 0))],
    [...listEdge(d, b, needsMiddle(0, 1)), b, ...listEdge(c, d, needsMiddle(1, 0))],
  ]) {
    const start = Math.max(0, edge.findIndex((corner) => ![a, b, c, d].includes(corner)));
    const fan = [...edge.slice(start), ...edge.slice(0, start)];
    for (let next = 1; next < fan.length - 1; next += 1) triangles.push(fan[0], fan[next], fan[next + 1]);
  }
}

export function buildCorners(corners: readonly Corner[], triangles: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(corners.flatMap(({ x, y, z }) => [x, y, z])), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(corners.flatMap(({ normal }) => normal)), 3));
  geometry.setIndex(triangles);
  return geometry;
}

export function findGroundNormal(ground: Ground, x: number, z: number): readonly [number, number, number] {
  const here = ground.findHeight(x, z) ?? 0;
  const read = (dx: number, dz: number) => ground.findHeight(x + dx, z + dz) ?? here;
  const reach = 0.7;
  const [nx, nz] = [(read(-reach, 0) - read(reach, 0)) / (2 * reach), (read(0, -reach) - read(0, reach)) / (2 * reach)];
  const length = Math.hypot(nx, 1, nz);
  return [nx / length, 1 / length, nz / length];
}
