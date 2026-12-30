import { listWallSteps } from "./broken-top";
import { listMerlons, MERLON_HEIGHT_MM, MERLON_WIDTH_MM } from "./merlons";
import { DIFFICULT_PAINTS, findPaint, isCurtainDrawn, isHatchOpen, isOpeningPassable, type AssetNode, type BridgeNode, type HatchNode, type RectHole, type RoofNode, type SlabNode, type StairsNode, type TerrainNode, type WallNode, type WorldNode, type WorldRuntime } from "./nodes";
import { findPropSize } from "./prop-size";
import { findPropSpec } from "./props";
import { buildRoofSlopes } from "./roof-shape";
import { buildSpiral, findWedgeBase, isSpiral, SPIRAL_LANDING_MM, SPIRAL_TREAD_MM } from "./spiral";
import { findPropReach } from "./tilt";
import { placeLocal, roundVec, type Vec3Mm } from "./units";
import { findVaultHeight } from "./vault-shape";
import { findWallEnd } from "./wall-ends";

export const BLOCKS_MOVE = 1;
export const BLOCKS_SIGHT = 2;
export const BLOCKS_EFFECT = 4;
/// Те, що спиняє ефект і без зубців: так підказка відрізняє зубець від стіни.
export const BLOCKS_PAST_MERLONS = 8;
const BLOCKS_ALL = BLOCKS_MOVE | BLOCKS_SIGHT | BLOCKS_EFFECT | BLOCKS_PAST_MERLONS;

/// Брус із прямокутною або круглою основою; верх і низ можуть лінійно підійматися вздовж локальної осі Z — цього досить для сходів, дахів і мостів.
export type Solid = {
  supportId: string;
  at: Vec3Mm;
  yaw: number;
  halfX: number;
  /// Схил вальми вужчає до хребта: на передньому краї половина ширини інша.
  halfXFront?: number;
  halfZ: number;
  isRound: boolean;
  bottomBack: number;
  bottomFront: number;
  topBack: number;
  topFront: number;
  blocks: number;
  isWalkable: boolean;
  isDifficult?: true;
};

type SolidShape = { center: Vec3Mm; halfX: number; halfZ: number; bottom: number; top: number; bottomFront?: number; topFront?: number };

const buildSolid = (node: WorldNode, shape: SolidShape, options: Partial<Pick<Solid, "isRound" | "blocks" | "isWalkable" | "yaw" | "halfXFront">> = {}): Solid => {
  const at = placeLocal(node.at, node.yaw, shape.center);
  return {
    supportId: node.id,
    at,
    yaw: node.yaw,
    halfX: shape.halfX,
    halfZ: shape.halfZ,
    isRound: false,
    bottomBack: at[1] + shape.bottom,
    bottomFront: at[1] + (shape.bottomFront ?? shape.bottom),
    topBack: at[1] + shape.top,
    topFront: at[1] + (shape.topFront ?? shape.top),
    blocks: BLOCKS_ALL,
    isWalkable: true,
    ...options,
  };
};

/// Половина ширини основи на глибині z.
export const findHalfX = ({ halfX, halfXFront = halfX, halfZ }: Solid, z: number) => halfX + ((halfXFront - halfX) * (z + halfZ)) / (2 * halfZ);

/// Розмір власної моделі на сцені: малюнок, рамка й перешкода беруть його лише звідси.
export const findAssetSize = ({ size: [width, height, depth], scale }: AssetNode): Vec3Mm => roundVec([width * scale, height * scale, depth * scale]);
export const findNodeSize = (node: WorldNode): Vec3Mm | null => (node.kind === "asset" ? findAssetSize(node) : "size" in node ? node.size : null);

export function buildNodeSolids(node: WorldNode, runtime: WorldRuntime): Solid[] {
  switch (node.kind) {
    case "slab": return buildSlabSolids(node);
    case "wall": return buildWallSolids(node, runtime);
    case "stairs": return buildStairsSolids(node);
    case "roof": return buildRoofSolids(node);
    case "bridge": return buildBridgeSolids(node);
    case "hatch": return isHatchOpen(node, runtime) ? [] : [buildHatchSolid(node)];
    case "block": return [buildBlockSolid(node)];
    case "asset": return node.isPassable ? [] : [buildAssetSolid(node)];
    case "prop": return buildPropSolids(node);
    default: return [];
  }
}

function buildAssetSolid(node: AssetNode): Solid {
  const [width, height, depth] = findAssetSize(node);
  return buildSolid(node, { center: [0, 0, 0], halfX: width / 2, halfZ: depth / 2, bottom: 0, top: height });
}

/// Усе, що стоїть на сцені: зубці залежать від сусідніх стін, тож їх рахуємо разом.
export function buildSceneSolids(nodes: readonly WorldNode[], runtime: WorldRuntime): Solid[] {
  const walls = nodes.filter((node): node is WallNode => node.kind === "wall" && node.top !== "rail");
  return [...nodes.flatMap((node) => buildNodeSolids(node, runtime)), ...walls.filter(({ top }) => top === "crenels").flatMap((wall) => buildMerlonSolids(wall, walls))];
}

/// Ходи зубці не міняють: по верху стіни ходять, як і ходили.
const buildMerlonSolids = (node: WallNode, walls: readonly WallNode[]): Solid[] =>
  listMerlons(node, [findWallEnd(node, -1, walls), findWallEnd(node, 1, walls)]).map(({ at, scale }) =>
    buildSolid(node, { center: [at, 0, 0], halfX: (MERLON_WIDTH_MM * scale) / 2, halfZ: node.size[2] / 2, bottom: node.size[1], top: node.size[1] + MERLON_HEIGHT_MM }, { isWalkable: false, blocks: BLOCKS_SIGHT | BLOCKS_EFFECT }));

/// На стільки кожне тіло тонше для променя: він буває з точки просто на підлозі чи стіні.
export const RAY_EDGE_MM = 1;
/// Шматки одного тіла заходять один на одного, щоб промінь не прослизнув у шов: тоншають обидва, тож перекриття — понад подвійне звуження.
const SEAM_MM = 2 * RAY_EDGE_MM + 1;

/// Прямокутник без отворів ділиться на смуги, тож отвір будь-де лишається справжньою діркою.
export function splitRectByHoles(width: number, depth: number, holes: readonly RectHole[]): RectHole[] {
  const edges = (size: number, spans: [number, number][]) =>
    [...new Set([-size / 2, size / 2, ...spans.flat().map((edge) => Math.max(-size / 2, Math.min(size / 2, edge)))])].sort((a, b) => a - b);
  const rows = edges(depth, holes.map((hole) => [hole.z - hole.d / 2, hole.z + hole.d / 2]));
  return rows.slice(1).flatMap((to, index) => {
    const z = (rows[index] + to) / 2;
    const rowHoles = holes.filter((hole) => Math.abs(z - hole.z) < hole.d / 2);
    const columns = edges(width, rowHoles.map((hole) => [hole.x - hole.w / 2, hole.x + hole.w / 2]));
    return columns.slice(1).flatMap((right, column) => {
      const x = (columns[column] + right) / 2;
      return rowHoles.some((hole) => Math.abs(x - hole.x) < hole.w / 2) ? [] : [{ x, z, w: right - columns[column], d: to - rows[index] }];
    });
  });
}

function buildSlabSolids(node: SlabNode): Solid[] {
  const [width, thickness, depth] = node.size;
  if (node.isRound && !node.holes.length) return [buildSolid(node, { center: [0, 0, 0], halfX: width / 2, halfZ: width / 2, bottom: -thickness, top: 0 }, { isRound: true })];
  return splitRectByHoles(width, depth, node.holes).map((rect) => buildSolid(node, { center: [rect.x, 0, rect.z], halfX: rect.w / 2, halfZ: rect.d / 2 + (rect.w < width ? SEAM_MM : 0), bottom: -thickness, top: 0 }));
}

function buildHatchSolid(node: HatchNode): Solid {
  return buildSolid(node, { center: [0, 0, 0], halfX: node.size[0] / 2 + SEAM_MM, halfZ: node.size[2] / 2 + SEAM_MM, bottom: -node.size[1], top: 0 });
}

export type WallPiece = { x: number; width: number; bottom: number; top: number };

/// Суцільні шматки стіни: простінки, підвіконня й перемички. Секретні закриті двері теж суцільні.
export function splitWallByOpenings(node: Parameters<typeof listWallSteps>[0]): WallPiece[] {
  const [length] = node.size;
  const steps = listWallSteps(node);
  const openings = [...node.openings].sort((a, b) => a.at - b.at);
  const pieces: WallPiece[] = [];
  let from = -length / 2;
  const addPiece = (left: number, right: number, bottom: number, top: number) => {
    if (right - left > 1 && top - bottom > 1) pieces.push({ x: (left + right) / 2, width: right - left, bottom, top });
  };
  const addToTop = (left: number, right: number, bottom: number) => steps.forEach((step) => addPiece(Math.max(left, step.from), Math.min(right, step.to), bottom, step.top));
  for (const opening of openings) {
    const left = Math.max(from, opening.at - opening.width / 2);
    const right = Math.min(length / 2, opening.at + opening.width / 2);
    addToTop(from, left, 0);
    addPiece(left, right, 0, opening.sill);
    addToTop(left, right, opening.sill + opening.height);
    from = Math.max(from, right);
  }
  addToTop(from, length / 2, 0);
  return pieces;
}

const LEAF_THICKNESS = 80;

function buildWallSolids(node: WallNode, runtime: WorldRuntime): Solid[] {
  const halfZ = node.size[2] / 2;
  const pieces = splitWallByOpenings(node).map((piece) => buildSolid(node, { center: [piece.x, 0, 0], halfX: piece.width / 2 + (piece.bottom > 0 || piece.top < node.size[1] ? SEAM_MM : 0), halfZ, bottom: piece.bottom, top: piece.top }, node.top === "rail" ? { blocks: BLOCKS_MOVE, isWalkable: false } : {}));
  const leaves = node.openings
    .filter((opening) => !isOpeningPassable(node, opening, runtime))
    .map((opening) =>
      buildSolid(node, { center: [opening.at, 0, 0], halfX: opening.width / 2 + SEAM_MM, halfZ: opening.isSecret ? halfZ : LEAF_THICKNESS / 2, bottom: opening.sill - SEAM_MM, top: opening.sill + opening.height + SEAM_MM }, {
        isWalkable: false,
        blocks: opening.kind === "window" ? BLOCKS_ALL & ~BLOCKS_SIGHT : BLOCKS_ALL,
      }),
    );
  const curtains = node.openings
    .filter((opening) => isCurtainDrawn(node, opening, runtime))
    .map((opening) => buildSolid(node, { center: [opening.at, 0, 0], halfX: opening.width / 2 + SEAM_MM, halfZ: LEAF_THICKNESS / 2, bottom: opening.sill - SEAM_MM, top: opening.sill + opening.height + SEAM_MM }, { isWalkable: false, blocks: BLOCKS_SIGHT }));
  return [...pieces, ...leaves, ...curtains, ...buildGableSolids(node)];
}

function buildGableSolids(node: WallNode): Solid[] {
  const [length, height, thickness] = node.size;
  if (!node.gable) return [];
  const half = (side: number): Solid => ({
    ...buildSolid(node, { center: [side * (length / 4), 0, 0], halfX: thickness / 2, halfZ: length / 4 + SEAM_MM, bottom: height - SEAM_MM, top: height + node.gable!, topFront: height }, { isWalkable: false }),
    yaw: node.yaw + side * 90,
  });
  return [half(1), half(-1)];
}

export type StairFlight = { from: Vec3Mm; yaw: number; width: number; rise: number; run: number; bottom: number };
export type StairLanding = { center: Vec3Mm; side: number };

/// size сходів: ширина, підйом, довжина маршу. З поворотом — два марші й площадка між ними. Гвинт тут — лише напрям виходу від осі, його форма в spiral.ts.
export function buildStairParts(node: Pick<StairsNode, "size" | "turn">): { flights: StairFlight[]; landing: StairLanding | null } {
  const [width, rise, run] = node.size;
  if (isSpiral(node)) {
    const { exitYaw, radius } = buildSpiral(node);
    return { flights: [{ from: [0, 0, 0], yaw: exitYaw, width: radius, rise, run: radius, bottom: 0 }], landing: null };
  }
  if (node.turn === "none") return { flights: [{ from: [0, 0, 0], yaw: 0, width, rise, run, bottom: 0 }], landing: null };
  const side = node.turn === "right" ? -1 : 1;
  const half = rise / 2;
  return {
    flights: [
      { from: [0, 0, 0], yaw: 0, width, rise: half, run, bottom: 0 },
      { from: [side * (width / 2), half, run + width / 2], yaw: side * 90, width, rise: half, run, bottom: 0 },
    ],
    landing: { center: [0, half, run + width / 2], side: width },
  };
}

const TREAD_THICKNESS = 220;

function buildSpiralSolids(node: StairsNode): Solid[] {
  const { radius, post, steps, landing } = buildSpiral(node);
  const { outer, depth } = findWedgeBase(radius);
  const wedges = steps.map(({ yaw, top }) => buildSolid(node, { center: placeLocal([0, 0, 0], yaw, [0, 0, depth / 2]), halfX: outer, halfZ: depth / 2, bottom: top - SPIRAL_TREAD_MM, top }, { yaw: node.yaw + yaw + 180, halfXFront: 0 }));
  const { center: [x, top, z], width, depth: length, yaw } = landing;
  return [
    ...wedges,
    buildSolid(node, { center: [x, 0, z], halfX: width / 2 + SEAM_MM, halfZ: length / 2 + SEAM_MM, bottom: top - SPIRAL_LANDING_MM, top }, { yaw: node.yaw + yaw }),
    buildSolid(node, { center: [0, 0, 0], halfX: post, halfZ: post, bottom: 0, top }, { isRound: true, isWalkable: false }),
  ];
}

function buildStairsSolids(node: StairsNode): Solid[] {
  if (isSpiral(node)) return buildSpiralSolids(node);
  const { flights, landing } = buildStairParts(node);
  const solids = flights.map((flight): Solid => {
    const center = placeLocal(flight.from, flight.yaw, [0, 0, flight.run / 2]);
    const solid = buildSolid(node, { center: [center[0], 0, center[2]], halfX: flight.width / 2, halfZ: flight.run / 2, bottom: 0, top: 0 }, { yaw: node.yaw + flight.yaw });
    const topBack = node.at[1] + flight.from[1];
    const topFront = topBack + flight.rise;
    return { ...solid, topBack, topFront, bottomBack: node.isSolid ? node.at[1] - 50 : topBack - TREAD_THICKNESS, bottomFront: node.isSolid ? node.at[1] - 50 : topFront - TREAD_THICKNESS };
  });
  if (!landing) return solids;
  const [x, top, z] = landing.center;
  return [...solids, buildSolid(node, { center: [x, 0, z], halfX: landing.side / 2 + SEAM_MM, halfZ: landing.side / 2 + SEAM_MM, bottom: node.isSolid ? 0 : top - TREAD_THICKNESS, top })];
}

const ROOF_THICKNESS = 220;

const buildRoofSolids = (node: RoofNode): Solid[] => (node.shape === "vault" ? buildVaultSolids(node) : buildSlopeSolids(node));

const VAULT_CELL_MM = 2000;
const VAULT_COVER_MM = 600;
/// Плити заходять одна на одну, щоб погляд не прослизнув у шов.
const VAULT_SEAM_MM = 5;

/// Склепіння — плити до спільного верху; низ кожної бере найнижчий кут, тож голова не заходить у камінь.
function buildVaultSolids(node: RoofNode): Solid[] {
  const [width, rise, depth] = node.size;
  const [columns, rows] = [width, depth].map((side) => Math.ceil(side / VAULT_CELL_MM));
  const [halfX, halfZ] = [width / columns / 2, depth / rows / 2];
  return Array.from({ length: columns * rows }, (_, index) => {
    const [x, z] = [(index % columns) * 2 * halfX + halfX - width / 2, Math.floor(index / columns) * 2 * halfZ + halfZ - depth / 2];
    return buildSolid(node, { center: [x, 0, z], halfX: halfX + VAULT_SEAM_MM, halfZ: halfZ + VAULT_SEAM_MM, bottom: findVaultHeight(node, Math.abs(x) + halfX, Math.abs(z) + halfZ), top: rise + VAULT_COVER_MM }, { isWalkable: false });
  });
}

/// Схили продовжено за хребет тими самими площинами: інакше на вальмі зсунулися б ребра.
const buildSlopeSolids = (node: RoofNode): Solid[] =>
  buildRoofSlopes(node).map(({ eave, yaw, run, rise, halfEave, halfRidge }) => {
    const [lift, narrowing] = [rise, halfEave - halfRidge].map((change) => (change / run) * SEAM_MM);
    return buildSolid(node, { center: placeLocal(eave, yaw, [0, 0, run / 2]), halfX: halfEave + narrowing, halfZ: run / 2 + SEAM_MM, bottom: -lift - ROOF_THICKNESS, bottomFront: rise + lift - ROOF_THICKNESS, top: -lift, topFront: rise + lift }, {
      yaw: node.yaw + yaw,
      ...(narrowing ? { halfXFront: Math.max(0, halfRidge - narrowing) } : {}),
    });
  });

const BRIDGE_SEGMENTS = 10;
export const findBridgeHeight = (node: Pick<BridgeNode, "size" | "rise" | "drop">, z: number) =>
  node.rise * (1 - (2 * z / node.size[2]) ** 2) + (node.drop ?? 0) * (z / node.size[2] + 0.5);

function buildBridgeSolids(node: BridgeNode): Solid[] {
  const [width, thickness, length] = node.size;
  const step = length / BRIDGE_SEGMENTS;
  return Array.from({ length: BRIDGE_SEGMENTS }, (_, index) => {
    const back = -length / 2 + index * step;
    const topBack = findBridgeHeight(node, back);
    const topFront = findBridgeHeight(node, back + step);
    return buildSolid(node, { center: [0, 0, back + step / 2], halfX: width / 2, halfZ: step / 2 + SEAM_MM, bottom: topBack - thickness, bottomFront: topFront - thickness, top: topBack, topFront });
  });
}

function buildBlockSolid(node: Extract<WorldNode, { kind: "block" }>): Solid {
  const [width, height, depth] = node.size;
  const isRound = node.shape === "round" || node.shape === "cone" || node.shape === "rock";
  const isWedge = node.shape === "wedge";
  return buildSolid(node, { center: [0, 0, 0], halfX: width / 2, halfZ: (isRound ? width : depth) / 2, bottom: 0, top: isWedge ? 0 : height, topFront: height }, { isRound, isWalkable: node.shape !== "cone" && node.shape !== "rock" });
}

function buildPropSolids(node: Extract<WorldNode, { kind: "prop" }>): Solid[] {
  const spec = findPropSpec(node.model);
  if (!spec || spec.body === "none") return [];
  const size = findPropSize(node);
  const { x, y, z } = findPropReach(size, node.tilt);
  return [buildSolid(node, { center: [(x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2], halfX: (x[1] - x[0]) / 2, halfZ: (z[1] - z[0]) / 2, bottom: y[0], top: y[1] }, { isRound: spec.size[0] === spec.size[2] && size[0] === size[2] && !node.tilt, isWalkable: false, blocks: spec.seeThrough ? BLOCKS_MOVE : BLOCKS_ALL })];
}

/// Висота рельєфу — той самий поділ клітинки на два трикутники, що й у моделі, інакше ноги висять над схилом.
export function findTerrainHeight(node: Pick<TerrainNode, "at" | "cell" | "columns" | "rows" | "heights">, x: number, z: number): number | null {
  const localX = (x - node.at[0]) / node.cell;
  const localZ = (z - node.at[2]) / node.cell;
  if (localX < 0 || localZ < 0 || localX > node.columns || localZ > node.rows) return null;
  const column = Math.min(node.columns - 1, Math.floor(localX));
  const row = Math.min(node.rows - 1, Math.floor(localZ));
  const u = localX - column;
  const v = localZ - row;
  const corner = row * (node.columns + 1) + column;
  const a = node.heights[corner];
  const b = node.heights[corner + 1];
  const c = node.heights[corner + node.columns + 1];
  const d = node.heights[corner + node.columns + 2];
  const height = u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  return node.at[1] + height;
}

export function isTerrainDifficult(node: Pick<TerrainNode, "at" | "cell" | "columns" | "rows" | "paint">, x: number, z: number): boolean {
  const column = Math.min(node.columns - 1, Math.max(0, Math.floor((x - node.at[0]) / node.cell)));
  const row = Math.min(node.rows - 1, Math.max(0, Math.floor((z - node.at[2]) / node.cell)));
  return DIFFICULT_PAINTS.includes(findPaint(node.paint[row * node.columns + column]));
}
