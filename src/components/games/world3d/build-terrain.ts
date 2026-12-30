import { BufferAttribute, BufferGeometry } from "three";
import { findGrowth, findPaint, type Biome, type BridgeNode, type CutNode, type PropNode, type RoofNode, type StairsNode, type TerrainNode, type TerrainPaint, type WaterNode, type WorldNode } from "@/rules/world3d/nodes";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { rotateFlat } from "@/rules/world3d/units";
import type { GroundMap } from "./ground-map";
import { isNesting } from "./undergrowth";
import { listYards, type Edge, type Yard } from "./yards";

export type Growth = { biome: Biome | null; share: number; seed: number };
const WILD: Growth = { biome: null, share: 1, seed: 0 };
/// findMown — яскравість намальованої на 2D-мапі луки, 0 — її тут немає: там росте лише низька трава й квіти.
export type Ground = { findMown?: (x: number, z: number) => number; map: GroundMap | null; findHeight: (x: number, z: number) => number | null; findPaint: (x: number, z: number) => TerrainPaint | null; findGrowth: (x: number, z: number) => Growth; terrains: TerrainNode[]; cuts: CutNode[]; vaults: RoofNode[]; bridges: BridgeNode[]; stairs: StairsNode[]; waters: WaterNode[]; trees: PropNode[]; wheels: PropNode[]; edge: Edge | null; yards: Yard[] };

function createFinder(terrains: readonly TerrainNode[]) {
  const isInside = (node: TerrainNode, x: number, z: number) => x >= node.at[0] && z >= node.at[2] && x <= node.at[0] + node.columns * node.cell && z <= node.at[2] + node.rows * node.cell;
  let recent: TerrainNode | undefined = terrains[0];
  return (x: number, z: number) => (recent && isInside(recent, x, z) ? recent : (recent = terrains.find((node) => isInside(node, x, z))));
}

const createHeightReader = (findAt: ReturnType<typeof createFinder>): Ground["findHeight"] => (x, z) => {
  const node = findAt(x * 1000, z * 1000);
  const height = node ? findTerrainHeight(node, x * 1000, z * 1000) : null;
  return height === null ? null : height / 1000;
};

export function readGround(nodes: readonly WorldNode[]): Ground {
  const vaults = nodes.filter((node): node is RoofNode => node.kind === "roof" && node.shape === "vault");
  const terrains = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const cuts = nodes.filter((node): node is CutNode => node.kind === "cut");
  const findAt = createFinder(terrains);
  const edge = terrains.length ? {
    minX: Math.min(...terrains.map((node) => node.at[0])) / 1000, minZ: Math.min(...terrains.map((node) => node.at[2])) / 1000,
    maxX: Math.max(...terrains.map((node) => node.at[0] + node.columns * node.cell)) / 1000, maxZ: Math.max(...terrains.map((node) => node.at[2] + node.rows * node.cell)) / 1000,
  } : null;
  return {
    map: null, terrains, cuts, vaults, bridges: nodes.filter((node): node is BridgeNode => node.kind === "bridge"), stairs: nodes.filter((node): node is StairsNode => node.kind === "stairs"), waters: nodes.filter((node): node is WaterNode => node.kind === "water"), trees: nodes.filter((node): node is PropNode => node.kind === "prop" && isNesting(node)),
    wheels: nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "millWheel"), edge, yards: edge ? listYards(nodes, edge) : [],
    findHeight: createHeightReader(findAt),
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

export const isUnderVault = (vaults: readonly RoofNode[], x: number, y: number, z: number) =>
  vaults.some(({ at, size, yaw }) => {
    const local = rotateFlat(x * 1000 - at[0], z * 1000 - at[2], -yaw);
    return Math.abs(local.x) <= size[0] / 2 && Math.abs(local.z) <= size[2] / 2 && y * 1000 <= at[1] + size[1];
  });

/// Більший крок біля виїмки заходить за стіну погреба завтовшки 400 мм.
const CUT_STEP_MM = 500;
/// Стільки рядів вершин між паузами.
const PAUSE_ROWS = 8;

export type Corner = { x: number; y: number; z: number; normal: readonly [number, number, number] };

/// Кожна клітинка ділиться навпіл так само, як у правилах; фарби читає матеріал із мапи ґрунту.
/// Дрібніший поділ лише згладжує світло, а легкому профілю потрібен тільки там, де землю вирізано під погріб.
/// before — та сама плитка до правки: вершини, далекі від changes, беруться з неї.
export const buildTerrainGeometry = (...asked: Parameters<typeof layTerrainGeometry>) => finishSteps(layTerrainGeometry(...asked));

/// keeps — які клітинки сітки малювати: над печерою гору складають із кількох частин.
export function* layTerrainGeometry(node: Pick<TerrainNode, "at" | "cell" | "columns" | "rows" | "heights">, ground: Ground, isLight = false, before?: { geometry: BufferGeometry; changes: readonly Edge[] }, keeps?: (column: number, row: number) => boolean): Steps<BufferGeometry> {
  const cuts = ground.cuts.filter(({ at, size }) => {
    const reach = Math.hypot(size[0], size[2]) / 2;
    return at[0] + reach >= node.at[0] && at[2] + reach >= node.at[2] && at[0] - reach <= node.at[0] + node.columns * node.cell && at[2] - reach <= node.at[2] + node.rows * node.cell;
  });
  const hasCut = cuts.length > 0;
  const split = hasCut ? Math.ceil(node.cell / CUT_STEP_MM) : node.cell >= 1000 && !isLight ? 2 : 1;
  const step = node.cell / 1000 / split;
  const [columns, rows] = [node.columns * split, node.rows * split];
  const [startX, startZ] = [node.at[0] / 1000, node.at[2] / 1000];
  const size = (columns + 1) * (rows + 1) * 3;
  const known = before?.geometry.getAttribute("position").array.length === size ? before : null;
  const [position, normal] = ["position", "normal"].map((name) => (known ? Float32Array.from(known.geometry.getAttribute(name).array) : new Float32Array(size)));
  const lay = function* (fromRow: number, toRow: number, fromColumn: number, toColumn: number): Steps<void> {
    for (let row = fromRow; row <= toRow; row += 1) {
      for (let column = fromColumn; column <= toColumn; column += 1) {
        const [x, z, at] = [startX + column * step, startZ + row * step, (row * (columns + 1) + column) * 3];
        position[at] = x;
        position[at + 1] = (findTerrainHeight(node, x * 1000, z * 1000) ?? 0) / 1000;
        position[at + 2] = z;
        normal.set(findGroundNormal(ground, x, z), at);
      }
      if (row % PAUSE_ROWS === 0) yield;
    }
  };
  const findLine = (value: number, start: number, most: number) => Math.min(most, Math.max(0, value - start) / step);
  if (known) for (const { minX, minZ, maxX, maxZ } of known.changes) yield* lay(Math.floor(findLine(minZ - NORMAL_REACH, startZ, rows)), Math.ceil(findLine(maxZ + NORMAL_REACH, startZ, rows)), Math.floor(findLine(minX - NORMAL_REACH, startX, columns)), Math.ceil(findLine(maxX + NORMAL_REACH, startX, columns)));
  else yield* lay(0, rows, 0, columns);
  const triangles: number[] = [];
  const findCorner = (row: number, column: number) => row * (columns + 1) + column;
  const dug = new Uint8Array(hasCut ? columns * rows : 0);
  for (const cut of cuts) {
    const reach = Math.hypot(cut.size[0], cut.size[2]) / 2000;
    const [centerX, centerZ] = [cut.at[0] / 1000, cut.at[2] / 1000];
    for (let row = Math.floor(findLine(centerZ - reach, startZ, rows - 1)); row <= findLine(centerZ + reach, startZ, rows - 1); row += 1)
      for (let column = Math.floor(findLine(centerX - reach, startX, columns - 1)); column <= findLine(centerX + reach, startX, columns - 1); column += 1) {
        const [a, d] = [findCorner(row, column) * 3, findCorner(row + 1, column + 1) * 3];
        if (isInCut([cut], (position[a] + position[d]) / 2, (position[a + 1] + position[d + 1]) / 2, (position[a + 2] + position[d + 2]) / 2)) dug[row * columns + column] = 1;
      }
  }
  const isDug = (row: number, column: number) => hasCut && dug[row * columns + column] === 1;
  /// Сусідня ділянка на телефоні не поділена: зайва вершина на спільній межі лишає щілину, крізь яку світить небо.
  const findSharedCorner = (row: number, column: number) => {
    const [isSide, isEnd] = [column % columns === 0, row % rows === 0];
    if (!isLight || split === 1 || isSide === isEnd) return findCorner(row, column);
    const [fromRow, fromColumn] = [row - (row % split), column - (column % split)];
    const isPitOnRim = Array.from({ length: split }, (_, part) =>
      isSide ? isDug(fromRow + part, Math.min(column, columns - 1)) : isDug(Math.min(row, rows - 1), fromColumn + part),
    ).includes(true);
    return isPitOnRim ? findCorner(row, column) : findCorner(fromRow, fromColumn);
  };
  const cover = (row: number, column: number) => {
    if (isDug(row, column)) return;
    const [a, b, c, d] = [findSharedCorner(row, column), findSharedCorner(row, column + 1), findSharedCorner(row + 1, column), findSharedCorner(row + 1, column + 1)];
    if (a !== b && b !== c && a !== c) triangles.push(a, c, b);
    if (d !== b && b !== c && d !== c) triangles.push(d, b, c);
  };
  /// Рівну клітинку дрібний поділ не міняє: висоти ті самі, а нормалі й так лежать посередині.
  const isWhole = (row: number, column: number) => {
    for (let part = 0; hasCut && part < split * split; part += 1) if (isDug(row + Math.floor(part / split), column + (part % split))) return false;
    return isLight || split > 2 || isEvenCell(normal, findCorner(row, column), columns + 1);
  };
  const wholes = new Uint8Array(split === 1 ? 0 : node.columns * node.rows);
  for (let cell = 0; cell < wholes.length; cell += 1) wholes[cell] = isWhole(Math.floor(cell / node.columns) * split, (cell % node.columns) * split) ? 1 : 0;
  /// Сусід лишився дрібним — його вершина посеред ребра має бути і в нас, інакше крізь шов світить небо.
  /// Про сусідню ділянку звідси не видно, тож на її межі вершина є завжди; телефону там ділити нема чого.
  /// shortcut: лише для поділу навпіл, поширити, коли погріб вириють на карті з клітинкою понад метр.
  const needsMiddle = (row: number, column: number) => split === 2 && (row < 0 || column < 0 || row >= node.rows || column >= node.columns ? !isLight : !wholes[row * node.columns + column]);
  for (let row = 0; row < rows; row += split)
    for (let column = 0; column < columns; column += split) {
      const [cellRow, cellColumn] = [row / split, column / split];
      if (keeps && !keeps(cellColumn, cellRow)) continue;
      if (split > 1 && wholes[cellRow * node.columns + cellColumn]) {
        const [isBack, isRight, isFront, isLeft] = [needsMiddle(cellRow - 1, cellColumn), needsMiddle(cellRow, cellColumn + 1), needsMiddle(cellRow + 1, cellColumn), needsMiddle(cellRow, cellColumn - 1)];
        if (isBack || isRight || isFront || isLeft) coverWhole(triangles, findCorner(row, column), columns + 1, split, isBack, isRight, isFront, isLeft);
        else {
          const [a, c] = [findCorner(row, column), findCorner(row + split, column)];
          triangles.push(a, c, a + split, c + split, a + split, c);
        }
        continue;
      }
      for (let part = 0; part < split * split; part += 1) cover(row + Math.floor(part / split), column + (part % split));
    }
  return joinCorners(position, normal, triangles);
}

/// Косинус пів градуса: такої різниці світла не видно.
const EVEN = 0.99996;
const MIDDLES = [[0, 1, 0, 0, 0, 2], [1, 0, 0, 0, 2, 0], [1, 1, 0, 2, 2, 0], [1, 2, 0, 2, 2, 2], [2, 1, 2, 0, 2, 2]] as const;
function isEvenCell(normal: Float32Array, first: number, line: number): boolean {
  for (const [row, column, fromRow, fromColumn, toRow, toColumn] of MIDDLES) {
    const middle = (first + row * line + column) * 3;
    const from = (first + fromRow * line + fromColumn) * 3;
    const to = (first + toRow * line + toColumn) * 3;
    const x = normal[from] + normal[to];
    const y = normal[from + 1] + normal[to + 1];
    const z = normal[from + 2] + normal[to + 2];
    if (!(x * normal[middle] + y * normal[middle + 1] + z * normal[middle + 2] >= EVEN * Math.sqrt(x * x + y * y + z * z))) return false;
  }
  return true;
}

/// Дві половини клітинки; половина з вершинами посеред ребер розкладається віялом від першої з них.
function coverWhole(triangles: number[], a: number, line: number, size: number, isBack: boolean, isRight: boolean, isFront: boolean, isLeft: boolean) {
  const [b, c, d] = [a + size, a + line * size, a + (line + 1) * size];
  const listEdge = (from: number, to: number, isNeeded: boolean) => (isNeeded ? [from, (from + to) / 2] : [from]);
  for (const edge of [
    [...listEdge(a, c, isLeft), c, ...listEdge(b, a, isBack)],
    [...listEdge(d, b, isRight), b, ...listEdge(c, d, isFront)],
  ]) {
    const start = Math.max(0, edge.findIndex((corner) => ![a, b, c, d].includes(corner)));
    const fan = [...edge.slice(start), ...edge.slice(0, start)];
    for (let next = 1; next < fan.length - 1; next += 1) triangles.push(fan[0], fan[next], fan[next + 1]);
  }
}

export const buildCorners = (corners: readonly Corner[], triangles: number[]) =>
  joinCorners(new Float32Array(corners.flatMap(({ x, y, z }) => [x, y, z])), new Float32Array(corners.flatMap(({ normal }) => normal)), triangles);

const joinCorners = (position: Float32Array, normal: Float32Array, triangles: number[]) =>
  new BufferGeometry().setAttribute("position", new BufferAttribute(position, 3)).setAttribute("normal", new BufferAttribute(normal, 3)).setIndex(triangles);

const NORMAL_REACH = 0.7;
/// Плитка читає землю для нормалей трохи за своїм краєм.
export const isTileTouched = ({ at, cell, columns, rows }: TerrainNode, { minX, minZ, maxX, maxZ }: Edge) =>
  maxX + NORMAL_REACH >= at[0] / 1000 && maxZ + NORMAL_REACH >= at[2] / 1000 && minX - NORMAL_REACH <= (at[0] + columns * cell) / 1000 && minZ - NORMAL_REACH <= (at[2] + rows * cell) / 1000;

export function findGroundNormal(ground: Ground, x: number, z: number): readonly [number, number, number] {
  const here = ground.findHeight(x, z) ?? 0;
  const read = (dx: number, dz: number) => ground.findHeight(x + dx, z + dz) ?? here;
  const reach = NORMAL_REACH;
  const [nx, nz] = [(read(-reach, 0) - read(reach, 0)) / (2 * reach), (read(0, -reach) - read(0, reach)) / (2 * reach)];
  const length = Math.hypot(nx, 1, nz);
  return [nx / length, 1 / length, nz / length];
}
