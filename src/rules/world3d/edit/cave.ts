import { isHollow, isSameGrid, readHollow, UNCARVED_MM } from "../hollow";
import { findPaintCode, type HollowNode, type RoofNode, type TerrainNode, type TerrainPaint, type WaterNode, type WorldNode, type ZoneNode } from "../nodes";
import { findNoise, smooth } from "../templates/terrain";
import { formatFeet, MM_PER_FOOT, placeLocal, rotateFlat, type Vec3Mm } from "../units";
import { lightCave, listStrayLights, moveHallLights, type CaveGlow } from "./cave-lights";
import { bendPoint, findBend, findGrottoAway, GROTTO_REACH_MM, planGrottoes } from "./cave-shape";
import { joinEdits, type MakeId, type NodeEdits } from "./document";
import { findNodeBox, isPointInBox } from "./node-box";
import type { FlatPoint } from "./outline";
import { changeHeights, findGroundHeight, followTerrain } from "./terrain-brush";
import { findLineYaw } from "./walls";

/// Печера — овали зал і ходи між ними; усе, що далі за краєм, піднімається скелею. away — скільки до краю, усередині відʼємне.
export type CaveHall = { x: number; z: number; rx: number; rz: number };
export type CavePassage = { from: FlatPoint; to: FlatPoint; reach: number };

export const CEILING_MM = 7600;
export const VAULT_OVERLAP_MM = 2900;
/// Намальований рельєф вищий за низ із правил на цей запас.
const VAULT_RELIEF_MM = 2400;
const WALL_MM = 2600;

export const findHallAway = ({ x: hallX, z: hallZ, rx, rz }: CaveHall, x: number, z: number) => (Math.hypot((x - hallX) / rx, (z - hallZ) / rz) - 1) * Math.min(rx, rz);

export function findPassageSpot({ from, to, reach }: CavePassage, x: number, z: number): { share: number; away: number } {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const share = Math.min(1, Math.max(0, ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz)));
  return { share, away: Math.hypot(x - from[0] - dx * share, z - from[1] - dz * share) - reach };
}

const findCrag = (x: number, z: number) => findNoise(x, z, 3100) * 900 + findNoise(z, x, 1300) * 350;

/// Під стіною підлога підіймається пологими насипами: рівна до самої скелі, вона дала б пряму межу.
const findApron = (x: number, z: number, away: number) => smooth(-1500, 300, away) * Math.max(0, 180 + findNoise(x, z, 2300) * 420);

export const findCaveHeight = (x: number, z: number, floor: number, away: number) =>
  floor + findNoise(x, z, 2400) * 50 + findApron(x, z, away) + smooth(200, WALL_MM, away) * (CEILING_MM - floor + findCrag(x, z));

/// Край склепіння лежить у схилі стіни, тому щілини між ними немає.
export function sizeHallVault({ rx, rz }: CaveHall): [number, number] {
  const spread = 1 + VAULT_OVERLAP_MM / Math.min(rx, rz);
  return [Math.round((rx * spread) / 50) * 100, Math.round((rz * spread) / 50) * 100];
}

/// Зона ховає стелю, коли на героя дивляться згори.
export const placeVaultZone = (at: Vec3Mm, size: Vec3Mm, bottom: number): { at: Vec3Mm; size: Vec3Mm } => ({ at: [at[0], bottom, at[2]], size: [size[0], at[1] + size[1] + VAULT_RELIEF_MM - bottom, size[2]] });

export type CaveCut = { shape: CaveHall | { points: readonly FlatPoint[]; width: number }; floor: number; paint: TerrainPaint; light?: { glow: CaveGlow; group: string }; hasSky?: true };
/// Одна зала або одна ділянка ходу: де її підлога, наскільки далеко край і яке над нею склепіння.
type CavePart = { findSpot: (x: number, z: number) => { floor: number; away: number }; lowest: number; vault: Omit<RoofNode, "id"> };

export const CAVE_FLOOR = { least: -12_000, most: 2800 } as const;
export const LEAST_HALL_MM = 3000;
const VAULT_FOOT_MM = 5200;
/// Нижче за залу: за цим підйомом і впізнаємо склепіння ходу.
const PASSAGE_RISE_MM = 800;
const ZONE_BELOW_MM = 2300;
const MOST_VAULT_MM = 128_000;
const MOST_SLOPE = 0.7;
const SAME_FLOOR_MM = 400;
const NEAR_MM = 1500;
/// Дрібні нерівності підлоги не мають опускати хід із кожним повтором.
const FLOOR_ROUND_MM = 200;
const STEP_MM = 250;
const TURN_BLEND_MM = 500;
const TUCK_MM = 300;
/// Стільки скелі від краю склепіння вже закриває схил стіни.
const BURIED_MM = 900;
/// Не менше за відстань між пробами: клаптик неба, що сховався між ними, все одно знайдеться.
const PROBE_SPARE_MM = 300;

/// Дія над рельєфом: нова порожнина обʼєднується з наявними, тож повтор нічого не псує, а розвилка виходить сама. Рядок — чому не можна.
export function cutCave(nodes: readonly WorldNode[], cut: CaveCut, makeId: MakeId): NodeEdits | string {
  const land = nodes.filter((node): node is TerrainNode => node.kind === "terrain" && !node.isLocked);
  if (!land.length) return "Тут немає землі, у якій можна прорізати печеру.";
  const rock = cut.hasSky ? openLand(land, nodes) : liftLand(land, nodes.some(isCaveVault));
  const parts = "points" in cut.shape ? planPassage(cut.shape, cut.floor, rock, nodes) : [planHall(cut.shape, cut.floor, rock)];
  if (typeof parts === "string") return parts;
  if (parts.some(({ vault }) => Math.max(vault.size[0], vault.size[2]) > MOST_VAULT_MM)) return "Завелика порожнина: поділіть її на кілька менших.";
  const reach = findReach(parts);
  if (!isOnLand(land, parts, reach)) return "Печера виходить за край землі або на замкнену ділянку. Додайте землі з цього боку чи посуньте печеру.";
  const cave = new Map(changeHeights(rock, reach.center, reach.radius, (height, x, z) => Math.min(height, findCut(parts, x, z))).map((tile) => [tile.id, tile]));
  const painted = rock.map((tile) => {
    const carved = cave.get(tile.id);
    return carved ? paintCave(tile, carved, cut.paint) : tile;
  });
  const after = painted.filter((tile, index) => tile !== land[index]);
  const shaft = { rock, carved: rock.map((tile) => cave.get(tile.id) ?? tile), nodes };
  const stray = listStrayLights(shaft);
  const moved = moveHallLights(shaft, stray, makeId);
  const lights = cut.light ? lightCave({ ...shaft, nodes: [...nodes.filter((node) => !stray.includes(node)), ...moved] }, cut.light.glow, cut.light.group, makeId, "rx" in cut.shape ? Math.PI * cut.shape.rx * cut.shape.rz : 0) : [];
  const lamps = { put: [...moved, ...lights], remove: stray.map(({ id }) => id) };
  if (cut.hasSky) return joinEdits({ put: keepUnderHill(nodes, land, painted, rock, makeId) }, raiseCaveZones(nodes, parts, makeId), lamps);
  return joinEdits({ put: [...after, ...followTerrain(nodes, land, after)] }, raiseVaults(nodes, parts, makeId), lamps);
}

/// Просто неба гора лишається цілою. Щоб прорізати далі, дивимося на неї вже з наявною порожниною.
function openLand(land: readonly TerrainNode[], nodes: readonly WorldNode[]): readonly TerrainNode[] {
  const hollows = nodes.filter(isHollow);
  return land.map((tile) => {
    const hollow = hollows.find((candidate) => isSameGrid(tile, candidate));
    if (!hollow) return tile;
    const { open, cover } = readHollow(tile, hollow);
    const paint = [...tile.paint].map((code, cell) => (cover[cell] ? open.paint[cell] : code)).join("");
    return { ...tile, heights: open.heights.map((height) => height + open.at[1] - tile.at[1]), paint };
  });
}

function keepUnderHill(nodes: readonly WorldNode[], land: readonly TerrainNode[], carved: readonly TerrainNode[], before: readonly TerrainNode[], makeId: MakeId): HollowNode[] {
  return carved.flatMap((tile, index) => {
    if (tile === before[index]) return [];
    const known = nodes.find((node): node is HollowNode => isHollow(node) && isSameGrid(node, tile));
    const { growth: _, kind: __, name: ___, ...grid } = tile;
    const heights = tile.heights.map((height, corner) => (height < land[index].heights[corner] ? height : UNCARVED_MM));
    return [{ ...grid, kind: "hollow", id: known?.id ?? makeId("hollow"), heights }];
  });
}

/// Під горою стелею є сама гора, тож замість склепінь лишаються тільки зали: за ними видно, коли герой усередині.
const HOLLOW_ZONE_MM = 2600;
function raiseCaveZones(nodes: readonly WorldNode[], parts: readonly CavePart[], makeId: MakeId): NodeEdits {
  const known = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "interior");
  const zones = parts.map(({ vault, lowest }): ZoneNode => {
    const bottom = Math.floor(lowest) - ZONE_BELOW_MM;
    return { id: makeId("zone"), kind: "zone", use: "interior", at: [vault.at[0], bottom, vault.at[2]], size: [vault.size[0], ZONE_BELOW_MM + HOLLOW_ZONE_MM, vault.size[2]], yaw: vault.yaw, name: isPassageVault(vault) ? "Печерний хід" : "Печерна зала" };
  });
  return { put: zones.filter((zone) => !known.some((other) => isSameList(other.at, zone.at) && isSameList(other.size, zone.size) && other.yaw === zone.yaw)) };
}

const isSameList = (left: readonly number[], right: readonly number[]) => left.every((value, index) => value === right[index]);

const isCaveVault = (node: WorldNode): node is RoofNode => node.kind === "roof" && node.shape === "vault" && !node.group && node.at[1] === VAULT_FOOT_MM;
const isPassageVault = ({ size }: Pick<RoofNode, "size">) => size[1] === PASSAGE_RISE_MM;

/// Перше прорізання: рівне поле стає суцільною скелею, а виліплене руками лишається.
function liftLand(land: readonly TerrainNode[], hasCave: boolean): readonly TerrainNode[] {
  const level = hasCave ? null : findFlatLevel(land);
  if (level === null || level > CAVE_FLOOR.most) return land;
  return land.map((tile) => {
    const stride = tile.columns + 1;
    const isFlat = (index: number) => tile.at[1] + tile.heights[index] === level;
    if (!tile.heights.some((_, index) => isFlat(index))) return tile;
    const { growth: _, ...bare } = tile;
    const heights = tile.heights.map((height, index) => (isFlat(index) ? Math.round(CEILING_MM + findCrag(tile.at[0] + (index % stride) * tile.cell, tile.at[2] + Math.floor(index / stride) * tile.cell) - tile.at[1]) : height));
    return { ...bare, heights, paint: repaint(tile, (corners, code) => (corners.some(isFlat) ? findPaintCode("rock") : code)) };
  });
}

function findFlatLevel(land: readonly TerrainNode[]): number | null {
  const counts = new Map<number, number>();
  for (const tile of land) for (const height of tile.heights) counts.set(tile.at[1] + height, (counts.get(tile.at[1] + height) ?? 0) + 1);
  const [level, count] = [...counts].reduce((best, next) => (next[1] > best[1] ? next : best));
  return count * 2 >= land.reduce((sum, { heights }) => sum + heights.length, 0) ? level : null;
}

function repaint(tile: TerrainNode, findCode: (corners: number[], code: string) => string): string {
  return [...tile.paint].map((code, cell) => {
    const corner = cell + Math.floor(cell / tile.columns);
    return findCode([corner, corner + 1, corner + tile.columns + 1, corner + tile.columns + 2], code);
  }).join("");
}

function paintCave(before: TerrainNode, after: TerrainNode, paint: TerrainPaint): TerrainNode {
  const painted = repaint(after, (corners, code) => {
    if (corners.every((index) => after.heights[index] === before.heights[index])) return code;
    const heights = corners.map((index) => after.at[1] + after.heights[index]);
    const isWall = (Math.max(...heights) - Math.min(...heights)) / after.cell > MOST_SLOPE || heights.reduce((sum, height) => sum + height, 0) / 4 > CEILING_MM - 2000;
    return findPaintCode(isWall ? "rock" : paint);
  });
  return { ...after, paint: painted };
}

function planHall(hall: CaveHall, floor: number, land: readonly TerrainNode[]): CavePart {
  const grottoes = planGrottoes(hall, land);
  const bend = findBend(Math.min(hall.rx, hall.rz));
  const spare = Math.ceil(bend + (grottoes.length ? GROTTO_REACH_MM : 0)) * 2;
  const [width, depth] = sizeHallVault(hall).map((side) => side + spare);
  const rise = Math.round(Math.min(3600, Math.max(1200, Math.min(hall.rx, hall.rz) * 0.35)) / 50) * 50;
  const findAway = (x: number, z: number) => Math.min(findHallAway(hall, x, z), findGrottoAway(grottoes, x, z));
  return { findSpot: (x, z) => ({ floor, away: findAway(...bendPoint(x, z, bend)) }), lowest: floor, vault: describeVault([hall.x, hall.z], 0, [width, rise, depth], "Склепіння зали") };
}

const describeVault = ([x, z]: FlatPoint, yaw: number, size: Vec3Mm, name: string): CavePart["vault"] => ({ kind: "roof", shape: "vault", at: [Math.round(x), VAULT_FOOT_MM, Math.round(z)], yaw, size, material: "rock", name });

/// Кінець у наявній печері бере її підлогу, у скелі — задану; між ними хід іде рівним схилом.
function planPassage({ points, width }: { points: readonly FlatPoint[]; width: number }, floor: number, land: readonly TerrainNode[], nodes: readonly WorldNode[]): CavePart[] | string {
  const lines = points.slice(1).map((to, index) => ({ from: points[index], to, length: Math.hypot(to[0] - points[index][0], to[1] - points[index][1]) })).filter(({ length }) => length > 0);
  const total = lines.reduce((sum, { length }) => sum + length, 0);
  if (!total) return "Хід закороткий: відведіть другу точку далі.";
  const waters = nodes.filter((node): node is WaterNode => node.kind === "water");
  const track = lines.flatMap(({ from, to, length }) => Array.from({ length: Math.ceil(length / STEP_MM) }, (_, index): FlatPoint => [from[0] + ((to[0] - from[0]) * index * STEP_MM) / length, from[1] + ((to[1] - from[1]) * index * STEP_MM) / length]));
  const floors = [...track, points[points.length - 1]].map(([x, z]) => findCaveFloor(land, waters, x, z));
  const [start, end] = [findOpenStretch(floors, floor), findOpenStretch(floors.toReversed(), floor)];
  const free = Math.max(1, total - start.length - end.length);
  const rise = Math.abs(end.floor - start.floor);
  if (rise > Math.max(SAME_FLOOR_MM, free * MOST_SLOPE)) {
    const need = Math.ceil(rise / MOST_SLOPE / MM_PER_FOOT) * MM_PER_FOOT;
    const isFloorChosen = floors[0] === null || floors[floors.length - 1] === null;
    return `Хід вийшов би закрутим: підлога на початку ${formatFeet(start.floor)}, у кінці ${formatFeet(end.floor)}, а скелі між ними ${formatFeet(free)}. Відведіть кінець далі, щоб було хоча б ${formatFeet(need)}${isFloorChosen ? ", або змініть «Висоту підлоги»" : ""}.`;
  }
  const findFloor = (gone: number) => start.floor + (end.floor - start.floor) * Math.min(1, Math.max(0, (gone - start.length) / free));
  const reach = Math.max(width / 2, Math.max(...land.map(({ cell }) => cell)) * 0.75);
  const bend = findBend(reach);
  const starts = lines.map((_, index) => lines.slice(0, index).reduce((sum, { length }) => sum + length, 0));
  /// Підлога — суміш найближчих відрізків: найнижчий з них на повороті давав би уступ, яким не пройти.
  const findSpot = (x: number, z: number) => {
    const [bentX, bentZ] = bendPoint(x, z, bend);
    const spots = lines.map(({ from, to, length }, index) => {
      const { share, away } = findPassageSpot({ from, to, reach }, bentX, bentZ);
      return { floor: findFloor(starts[index] + share * length), away };
    });
    const away = Math.min(...spots.map((spot) => spot.away));
    const weights = spots.map((spot) => Math.exp((away - spot.away) / TURN_BLEND_MM));
    return { floor: spots.reduce((sum, spot, index) => sum + spot.floor * weights[index], 0) / weights.reduce((sum, weight) => sum + weight, 0), away };
  };
  return lines.map(({ from, to, length }, index): CavePart => {
    const before = starts[index];
    const side = 2 * Math.round(reach + bend + VAULT_OVERLAP_MM);
    return {
      findSpot,
      lowest: Math.min(findFloor(before), findFloor(before + length)),
      vault: describeVault([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], findLineYaw(to[0] - from[0], to[1] - from[1]), [Math.round(length) + side, PASSAGE_RISE_MM, side], "Склепіння ходу"),
    };
  });
}

/// Найнижче поруч: точка під самою стіною теж належить залі. Над озером хід починається від води, а не від дна.
function findCaveFloor(land: readonly TerrainNode[], waters: readonly WaterNode[], x: number, z: number): number | null {
  const heights = [[0, 0], [NEAR_MM, 0], [-NEAR_MM, 0], [0, NEAR_MM], [0, -NEAR_MM]].flatMap(([dx, dz]) => findGroundHeight(land, x + dx, z + dz) ?? []);
  const level = Math.max(Math.round(Math.min(...heights) / FLOOR_ROUND_MM) * FLOOR_ROUND_MM, ...waters.filter((water) => isUnder(water, x, z)).map(({ at }) => at[1]));
  return level <= CAVE_FLOOR.most ? level : null;
}

function findOpenStretch(floors: readonly (number | null)[], floor: number): { floor: number; length: number } {
  const own = floors[0];
  if (own === null) return { floor, length: 0 };
  const count = floors.findIndex((next) => next === null || Math.abs(next - own) > SAME_FLOOR_MM);
  return { floor: own, length: (count < 0 ? floors.length : count) * STEP_MM };
}

const findCut = (parts: readonly CavePart[], x: number, z: number) => Math.min(...parts.map(({ findSpot }) => {
  const { floor, away } = findSpot(x, z);
  return away < WALL_MM ? findCaveHeight(x, z, floor, away) : Infinity;
}));

/// Кінці стіни заводять у скелю, а стоїть вона на підлозі ходу.
export function findCaveWallBase(nodes: readonly WorldNode[], points: readonly FlatPoint[], y: number): number {
  const land = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const caves = nodes.filter((node) => node.kind === "zone" && node.use === "interior" && !node.group).map(findNodeBox);
  if (!caves.length) return y;
  const heights = points.slice(1).flatMap((to, index) => {
    const from = points[index];
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP_MM));
    return Array.from({ length: steps + 1 }, (_, step): FlatPoint => [from[0] + ((to[0] - from[0]) * step) / steps, from[1] + ((to[1] - from[1]) * step) / steps]);
  }).flatMap(([x, z]) => (caves.some((cave) => isPointInBox(cave, x, z)) ? (findGroundHeight(land, x, z) ?? []) : []));
  return Math.round(Math.min(y, ...heights));
}

type Reach = { center: Vec3Mm; radius: number };

function findReach(parts: readonly CavePart[]): Reach {
  const [xs, zs] = [parts.map(({ vault }) => vault.at[0]), parts.map(({ vault }) => vault.at[2])];
  const center: Vec3Mm = [(Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2];
  return { center, radius: Math.max(...parts.map(({ vault: { at, size } }) => Math.hypot(at[0] - center[0], at[2] - center[2]) + Math.hypot(size[0], size[2]) / 2)) };
}

function isOnLand(land: readonly TerrainNode[], parts: readonly CavePart[], { center, radius }: Reach): boolean {
  for (let x = center[0] - radius; x <= center[0] + radius; x += 1000) {
    for (let z = center[2] - radius; z <= center[2] + radius; z += 1000) {
      if (parts.some(({ findSpot }) => findSpot(x, z).away < WALL_MM) && findGroundHeight(land, x, z) === null) return false;
    }
  }
  return true;
}

function isUnder({ at, yaw, size }: Pick<RoofNode, "at" | "yaw" | "size">, x: number, z: number, spare = 5): boolean {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  return Math.abs(local.x) <= size[0] / 2 + spare && Math.abs(local.z) <= size[2] / 2 + spare;
}

/// Низьке склепіння ходу під куполом зали висіло б плитою, тож воно лишається тільки там, де нікого вищого немає.
function raiseVaults(nodes: readonly WorldNode[], parts: readonly CavePart[], makeId: MakeId): NodeEdits {
  const standing = nodes.filter(isCaveVault);
  const put: WorldNode[] = [];
  const covers: Pick<RoofNode, "at" | "yaw" | "size">[] = [...standing];
  const add = (vault: CavePart["vault"], lowest: number) => {
    put.push({ ...vault, id: makeId("roof") }, buildVaultZone(vault, Math.floor(lowest) - ZONE_BELOW_MM, makeId));
    covers.push(vault);
  };
  for (const { vault, lowest } of parts) {
    if (isPassageVault(vault)) listOpenSpans(vault, covers).forEach((span) => add(span, lowest));
    else if (!covers.some((cover) => isInside(vault, cover))) add(vault, lowest);
  }
  const halls = put.filter((node): node is RoofNode => node.kind === "roof" && !isPassageVault(node));
  const remove = standing.filter((vault) => !vault.isLocked).flatMap((vault) => {
    const spans = isPassageVault(vault) ? listOpenSpans(vault, halls) : halls.some((hall) => isInside(vault, hall)) ? [] : [vault];
    if (spans[0] === vault) return [];
    const zone = nodes.find((node): node is ZoneNode => node.kind === "zone" && node.use === "interior" && node.yaw === vault.yaw && [0, 2].every((axis) => node.at[axis] === vault.at[axis] && node.size[axis] === vault.size[axis]));
    const { id, ...bare } = vault;
    for (const span of spans) put.push({ ...bare, ...span, id: makeId("roof") }, ...(zone ? [buildVaultZone(span, zone.at[1], makeId)] : []));
    return zone ? [id, zone.id] : [id];
  });
  return { put, remove };
}

const buildVaultZone = (vault: CavePart["vault"], bottom: number, makeId: MakeId): ZoneNode => ({ id: makeId("zone"), kind: "zone", use: "interior", ...placeVaultZone(vault.at, vault.size, bottom), yaw: vault.yaw, name: isPassageVault(vault) ? "Печерний хід" : "Печерна зала" });

const isInside = (vault: CavePart["vault"], cover: Pick<RoofNode, "at" | "yaw" | "size">) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([across, along]) => {
  const [x, , z] = placeLocal(vault.at, vault.yaw, [(across * vault.size[0]) / 2, 0, (along * vault.size[2]) / 2]);
  return isUnder(cover, x, z);
});

/// Ділянки вздовж ходу, чий поперечник ще ніхто не накрив; те саме склепіння, якщо відкрите все.
function listOpenSpans<Vault extends CavePart["vault"]>(vault: Vault, covers: readonly Pick<RoofNode, "at" | "yaw" | "size">[]): Vault[] {
  const [half, side] = [vault.size[0] / 2, vault.size[2] / 2 - BURIED_MM];
  const lanes = Array.from({ length: Math.ceil(side / STEP_MM) + 1 }, (_, index) => Math.min(side, index * 2 * STEP_MM - side));
  const isOpen = (along: number) => lanes.some((across) => {
    const [x, , z] = placeLocal(vault.at, vault.yaw, [Math.min(half - BURIED_MM, Math.max(BURIED_MM - half, along)), 0, across]);
    return !covers.some((cover) => isUnder(cover, x, z, -PROBE_SPARE_MM));
  });
  const stops = [...Array.from({ length: Math.ceil((half * 2) / STEP_MM) }, (_, index) => index * STEP_MM - half), half];
  const spans: [number, number][] = [];
  stops.forEach((along, index) => {
    if (!isOpen(along)) return;
    const [from, to] = [Math.max(-half, along - TUCK_MM), Math.min(half, along + TUCK_MM)];
    const last = spans.at(-1);
    if (last && index && isOpen(stops[index - 1])) last[1] = to;
    else spans.push([from, to]);
  });
  if (spans.length === 1 && spans[0][0] === -half && spans[0][1] === half) return [vault];
  return spans.map(([from, to]) => {
    const [x, , z] = placeLocal(vault.at, vault.yaw, [(from + to) / 2, 0, 0]);
    return { ...vault, at: [Math.round(x), VAULT_FOOT_MM, Math.round(z)], size: [Math.round(to - from), PASSAGE_RISE_MM, vault.size[2]] };
  });
}
