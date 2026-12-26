import type { BlockNode, RoofNode, SlabNode, WallNode, WorldMaterial, WorldNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import { findWallEnd, type WallCorner, type WallEnd } from "@/rules/world3d/wall-ends";
import type { SurfaceLayer } from "./surface-layers";

export { isLogWall, type WallCorner, type WallEnd } from "@/rules/world3d/wall-ends";

type Cover = RoofNode | SlabNode;
/// openSides — боки під небом: лише там росте мох, а в кімнаті мур чистий. Двері на це не впливають. isFooted — цоколем їй служить камінна брила під нею.
export type WallSite = { openSides: readonly number[]; ivySides: readonly number[]; ends: readonly [left: WallEnd, right: WallEnd]; isBareTop: boolean; isFooted: boolean; facade?: Facade; rooms?: readonly RoomRow[] };
/// Бік стіни надвір: каміння й балки лежать уздовж нього від from до to. corners — опуклі роги, які кладе саме ця стіна; tips — вільні торці.
export type FacadeRow = { side: number; from: number; to: number; corners: readonly number[]; tips: readonly number[] };
/// Бік стіни над підлогами кімнат: у вежі їх кілька одна над одною.
export type RoomRow = Pick<FacadeRow, "side" | "from" | "to"> & { floors: readonly number[] };
/// isUpper — під стіною інша стіна, а не земля.
export type Facade = { rows: readonly FacadeRow[]; isUpper: boolean };

/// На стільки стійка фахверку виступає над тиньком: річ, повішена на неї, відходить від стіни далі.
export const POST_PROUD_MM = 70;

/// Стійки фахверку вздовж стіни, від її середини: краї, коло отворів і проміжні в довгих панелях.
export function listFramePosts({ size: [length], openings }: Pick<WallNode, "size" | "openings">): number[] {
  const main = [...new Set([-length / 2 + 120, length / 2 - 120, ...openings.flatMap(({ at, width }) => [at - width / 2 - 100, at + width / 2 + 100])])].sort((left, right) => left - right);
  return main.flatMap((x, index) => {
    const gap = main[index + 1] - x;
    const isOpening = openings.some(({ at, width }) => Math.abs(at - x - gap / 2) < width / 2);
    const bays = !isOpening && gap > 2100 ? Math.round(gap / 1500) : 1;
    return Array.from({ length: bays }, (_, bay) => x + (bay && (gap * bay) / bays));
  });
}

const CLIMBED: readonly SurfaceLayer[] = ["fieldstone", "ashlar", "brick"];
const BUILT: readonly SurfaceLayer[] = [...CLIMBED, "plaster", "timber", "darkwood", "planks"];
const FOOTING: readonly WorldMaterial[] = ["fieldstone", "ashlar", "cobble", "rock", "brick"];
const NOTHING_NEAR_MM = 1500;

export type WallNeighbours = { covers: readonly Cover[]; walls: readonly WallNode[]; footings?: readonly BlockNode[] };
export const listNeighbours = (nodes: readonly WorldNode[]): WallNeighbours => ({
  covers: nodes.filter((node): node is Cover => node.kind === "roof" || node.kind === "slab"),
  walls: nodes.filter((node): node is WallNode => node.kind === "wall" && node.top !== "rail"),
  footings: nodes.filter((node): node is BlockNode => node.kind === "block" && node.shape === "box" && FOOTING.includes(node.material)),
});

export function findWallSite(node: WallNode, soil: number | null, { covers, walls, footings = [] }: WallNeighbours): WallSite {
  const isFooted = footings.some((footing) => isStandingOn(node, footing));
  const ground = isFooted ? node.at[1] : soil;
  const openSides = findOpenSides(node, covers);
  const facade = findFacade(node, ground, openSides, covers, walls);
  const rooms = findRooms(node, covers, walls);
  return { openSides, ivySides: canClimb(node, ground) ? openSides : [], ends: [findWallEnd(node, -1, walls), findWallEnd(node, 1, walls)], isBareTop: CLIMBED.includes(node.material) && !node.gable && !isCovered(node, [...covers, ...walls]), isFooted, ...(facade && { facade }), ...(rooms.length > 0 && { rooms }) };
}

const isOnGround = ({ at }: WallNode, ground: number | null) => Math.abs((ground ?? Infinity) - at[1]) < 700;
const canClimb = (node: WallNode, ground: number | null) => node.size[1] > 1800 && CLIMBED.includes(node.material) && isOnGround(node, ground);

/// Без даху над нею кімнату видає підлога: з її боку цоколя немає.
function findFacade(node: WallNode, ground: number | null, openSides: readonly number[], covers: readonly Cover[], walls: readonly WallNode[]): Facade | undefined {
  const [length, height] = node.size;
  const isUpper = !isOnGround(node, ground) && walls.some((other) => Math.abs(other.at[1] + other.size[1] - node.at[1]) < 400 && isAbove(node, other));
  if (height < 1800 || !BUILT.includes(node.material) || !(isUpper || isOnGround(node, ground))) return;
  const ends = findCorners(node, walls);
  const rows = openSides.filter((side) => !hasFloor(node, side, covers)).map((side): FacadeRow => ({
    ...findRow(node, side, ends),
    corners: ends.filter(({ end }) => typeof end === "object" && end.outer === side && end.turn === 0).map(({ tip, end }) => tip * (length / 2 + (end as WallCorner).reach)),
    tips: ends.filter(({ end }) => end === "open").map(({ tip }) => tip),
  }));
  return rows.length ? { rows, isUpper } : undefined;
}

function findRooms(node: WallNode, covers: readonly Cover[], walls: readonly WallNode[]): RoomRow[] {
  if (node.size[1] < 1800 || !BUILT.includes(node.material)) return [];
  const slabs = covers.filter((cover): cover is SlabNode => cover.kind === "slab" && isBesideWall(node, cover));
  const ends = slabs.length ? findCorners(node, walls) : [];
  return [1, -1].flatMap((side) => {
    const floors = [...new Set(slabs.filter((slab) => isFloorOf(node, side, slab)).map(({ at }) => Math.max(0, at[1] - node.at[1])))];
    return floors.length ? [{ ...findRow(node, side, ends), floors }] : [];
  });
}

const isBesideWall = ({ at, size }: WallNode, floor: SlabNode) => floor.at[1] > at[1] - 300 && floor.at[1] < at[1] + size[1] + 1000;
const hasFloor = (node: WallNode, side: number, covers: readonly Cover[]) => covers.some((cover) => cover.kind === "slab" && Math.abs(cover.at[1] - node.at[1]) < 300 && isFloorOf(node, side, cover));

function isFloorOf({ at, size, yaw }: WallNode, side: number, floor: SlabNode) {
  const rise = floor.at[1] - at[1];
  if (rise <= -300 || rise > Math.max(299, size[1] - 1800)) return false;
  const probe = rotateFlat(0, side * (size[2] / 2 + 300), yaw);
  const local = rotateFlat(at[0] + probe.x - floor.at[0], at[2] + probe.z - floor.at[2], -floor.yaw);
  return Math.abs(local.x) <= floor.size[0] / 2 && Math.abs(local.z) <= floor.size[2] / 2;
}

const findCorners = (node: WallNode, walls: readonly WallNode[]) => ([-1, 1] as const).map((tip) => ({ tip, end: findWallEnd(node, tip, walls, () => true) }));

function findRow({ size: [length] }: WallNode, side: number, corners: ReturnType<typeof findCorners>) {
  const [from, to] = corners.map(({ tip, end }) => tip * (length / 2 + (typeof end === "object" ? end.reach - (end.outer === side ? 0 : end.width) : 0)));
  return { side, from, to };
}

/// Уздовж схилу брил кілька, тож досить тієї, що під будь-якою частиною стіни.
function isStandingOn(node: WallNode, { at, size, yaw }: BlockNode) {
  if (Math.abs(at[1] + size[1] - node.at[1]) > 60) return false;
  return [-0.4, 0, 0.4].some((share) => {
    const along = rotateFlat(node.size[0] * share, 0, node.yaw);
    const local = rotateFlat(node.at[0] + along.x - at[0], node.at[2] + along.z - at[2], -yaw);
    return Math.abs(local.x) <= size[0] / 2 && Math.abs(local.z) <= size[2] / 2;
  });
}

function isAbove({ at }: WallNode, other: WallNode) {
  const local = rotateFlat(at[0] - other.at[0], at[2] - other.at[2], -other.yaw);
  return Math.abs(local.x) < other.size[0] / 2 && Math.abs(local.z) < other.size[2];
}

/// Небо видно за метр від стіни: звис власного даху бік не закриває.
function findOpenSides(node: WallNode, covers: readonly Cover[]): readonly number[] {
  return [1, -1].filter((side) => ![-0.4, 0, 0.4].some((share) => {
    const probe = rotateFlat(node.size[0] * share, side * (node.size[2] / 2 + 1100), node.yaw);
    return isUnderCover([node.at[0] + probe.x, node.at[1], node.at[2] + probe.z], covers);
  }));
}

export const isUnderCover = ([x, y, z]: readonly number[], covers: readonly Cover[]) => covers.some(({ at, size, yaw }) => {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  return at[1] > y + 1800 && Math.abs(local.x) <= size[0] / 2 && Math.abs(local.z) <= size[2] / 2;
});

/// Голий верх мокне: лише йому потрібні накривні камені.
function isCovered({ id, at, size }: WallNode, above: readonly (Cover | WallNode)[]): boolean {
  const top = at[1] + size[1];
  return above.some((other) => {
    const local = rotateFlat(at[0] - other.at[0], at[2] - other.at[2], -other.yaw);
    return other.id !== id && other.at[1] > top - 400 && other.at[1] < top + NOTHING_NEAR_MM && Math.abs(local.x) <= other.size[0] / 2 + 400 && Math.abs(local.z) <= other.size[2] / 2 + 400;
  });
}
