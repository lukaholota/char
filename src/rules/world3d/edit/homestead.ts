import type { BlockNode, LightNode, PropNode, RoofNode, TerrainNode, WallNode, WorldDocument, WorldMaterial, WorldNode } from "../nodes";
import { findPropSpec } from "../props";
import { placeLocal, roundVec, type Vec3Mm } from "../units";
import { buildRoom, isBuildingZone, LEAN_TO } from "./building";
import { listChimneyRoofs, raiseChimneys } from "./chimney";
import { applyEdits, joinEdits, type MakeId, type NodeEdits } from "./document";
import { ARCHITECTURE_KITS, type ArchitectureKitId } from "./kits";
import { findNodeBox, isPointInBox, type NodeBox } from "./node-box";
import { addOpening, findWallPlace, type OpeningPreset } from "./openings";
import { furnishHome } from "./furnish-home";
import type { FlatPoint } from "./outline";
import { buildRoofOver } from "./roofs";
import { createDice, findWallGap, PLANTS } from "./scatter";
import { findGroundHeight, followTerrain, levelTerrain } from "./terrain-brush";
import { cleanYaw } from "./transform";
import { trimBuilding } from "./trim";
import { buildWallChain, type NodeMarks, type WallStyle } from "./walls";
import { dressYard, listFootprint } from "./yard";

export const HOMESTEAD = "homestead";
type Side = 1 | -1;
/// Місцеві осі: дім довкола нуля, вхід дивиться на +z.
type Shape = { width: number; depth: number; outline: readonly FlatPoint[]; plinth: number; door: FlatPoint; windows: readonly FlatPoint[]; leanTo?: Side };
export type HomesteadPlan = { at: Vec3Mm; yaw: number; seed: number; group: string };
export type SiteTrouble = { short: string; advice: string };
export type Homestead = HomesteadPlan & { edits: NodeEdits; floor: number; outline: readonly FlatPoint[]; footprint: readonly FlatPoint[] };

const LOOKS: readonly { kit: ArchitectureKitId; roof: WorldMaterial }[] = [{ kit: "timbered", roof: "shingle" }, { kit: "log", roof: "thatch" }, { kit: "timbered", roof: "thatch" }];
const [ROOF_RISE_MM, OVERHANG_MM] = [2850, 650];
const [FOOTING_MM, SUNK_MM] = [100, 400];
const [FLOOR_LIFT_MM, STEP_RISE_MM, STEP_DEPTH_MM, STEP_WIDTH_MM] = [60, 230, 320, 1600];
const LEAN = { reach: 2200, low: 1950, rise: 650, post: 160 };
const LANTERN = { lift: 2050, hook: 360, away: 350, back: 420 };
const [KEEP_OFF_MM, WORST_FALL_MM, HOUSE_TALL_MM] = [600, 2500, 6500];
const NO_LAND: SiteTrouble = { short: "Немає землі під хату", advice: "Ставте її на рельєф, а не на підлогу чи край карти." };
const TOO_STEEP: SiteTrouble = { short: "Закрутий схил", advice: "Вирівняйте місце пензлем рельєфу або візьміть пологіше." };
const TAKEN: SiteTrouble = { short: "Місце зайняте", advice: "Хаті заважають стіни, рідина або речі. Відсуньте її далі." };

const listRect = (left: number, right: number, back: number, front: number): FlatPoint[] => [[left, back], [right, back], [right, front], [left, front]];

function planShort(jitter: number, side: Side): Shape {
  const [width, depth] = [6400 + jitter, 5000];
  return { width, depth, outline: listRect(-width / 2, width / 2, -depth / 2, depth / 2), plinth: 300, door: [-800 * side, depth / 2], windows: [[1500 * side, depth / 2], [-1500, -depth / 2], [1500, -depth / 2]] };
}

function planLong(jitter: number, side: Side): Shape {
  const [width, depth] = [9400 + jitter, 5200];
  return { width, depth, outline: listRect(-width / 2, width / 2, -depth / 2, depth / 2), plinth: 450, door: [0, depth / 2], windows: [[-2900, depth / 2], [2900, depth / 2], [-2200, -depth / 2], [2200, -depth / 2], [(-side * width) / 2, 0]], leanTo: side };
}

/// Крило виходить наперед одним боком, і вхід у його торці.
function planCorner(jitter: number, side: Side): Shape {
  const [width, depth, wing, main] = [8800 + jitter, 8000, 4200, 4600];
  const [half, front, inner] = [width / 2, depth / 2, -depth / 2 + main];
  const edge = half - wing;
  const outline = ([[-half, -front], [half, -front], [half, front], [edge, front], [edge, inner], [-half, inner]] as const).map(([x, z]): FlatPoint => [x * side, z]);
  return { width, depth, outline: side > 0 ? outline : outline.reverse(), plinth: 150, door: [side * (half - wing / 2), front], windows: [[(side * (edge - half)) / 2, inner], [-2200, -front], [2200, -front], [side * half, front - 2400], [-side * half, inner - main / 2]] };
}

const SHAPES = [planShort, planLong, planCorner];

/// Хата з цоколем, вікнами, дахом і ліхтарем при вході. Сусідні seed різняться планом, довжиною, цоколем і матеріалами. Або причина, чому тут не можна.
export function buildHomestead(document: WorldDocument, plan: HomesteadPlan, makeId: MakeId): Homestead | SiteTrouble {
  const { seed, group, yaw } = plan;
  const tiles = document.nodes.filter(isTerrain);
  const ground = findGroundHeight(tiles, plan.at[0], plan.at[2]);
  if (ground === null) return NO_LAND;
  const at: Vec3Mm = [plan.at[0], Math.round(ground), plan.at[2]];
  const roll = createDice(seed * 7919 + 17);
  const shape = SHAPES[seed % SHAPES.length](Math.round(roll() * 12 - 6) * 100, roll() < 0.5 ? -1 : 1);
  const toWorld = ([x, z]: FlatPoint, lift = 0) => roundVec(placeLocal(at, yaw, [x, lift, z]));
  const box = findFootprint(shape, at, yaw);
  const site = clearSite(document.nodes, tiles, box, ground);
  if ("short" in site) return site;

  const look = LOOKS[(seed + Math.floor(seed / 3)) % LOOKS.length];
  const { wall, floor } = ARCHITECTURE_KITS[look.kit];
  const outline = shape.outline.map((point): FlatPoint => { const [x, , z] = toWorld(point); return [x, z]; });
  const style: WallStyle = { height: 2750 + Math.round(roll() * 3) * 100, ...wall };
  const room = buildRoom(document, { outline, y: at[1] + shape.plinth, walls: style, floor, name: group, group }, makeId);
  const opened = [{ preset: "door" as const, point: shape.door }, ...shape.windows.map((point) => ({ preset: "window" as const, point }))]
    .reduce((nodes, { preset, point }) => openWall(nodes, toWorld(point), preset, makeId), [...(room.put ?? [])]);
  const roof = buildRoofOver(opened, group, { shape: "gable", material: look.roof, rise: ROOF_RISE_MM, overhang: OVERHANG_MM }, makeId);
  const marks: NodeMarks = { group, level: opened.find(({ kind }) => kind === "wall")?.level };
  const build: Build = { shape, at, yaw, style, marks, makeId };
  const extra = [...layFooting(outline, at[1], build), ...laySteps(build), ...hangLantern(build), ...(shape.leanTo ? leanShed(build, shape.leanTo, look.roof) : [])];
  const edits = joinEdits({ put: opened, settings: room.settings, remove: site.plants }, roof ?? {}, { put: extra });
  return { ...plan, at, edits, floor: at[1] + shape.plinth + FLOOR_LIFT_MM, outline, footprint: listCorners(box) };
}

/// Вирівняна земля, бурʼян під стінами, стежка від порога, двір і речі господаря. Рахується раз, коли хату вже ставлять.
export function dressHomestead(document: WorldDocument, { edits, floor, outline, footprint, at, group, seed }: Homestead, makeId: MakeId): WorldNode[] {
  const tiles = document.nodes.filter(isTerrain);
  const levelled = levelTerrain(tiles, footprint, at[1]);
  const land = trimBuilding(replaceTiles(tiles, levelled), outline);
  const gone = new Set(edits.remove);
  const moved = followTerrain(document.nodes.filter(({ id }) => !gone.has(id)), tiles, levelled);
  const built = applyEdits(document, joinEdits({ put: moved }, edits)).nodes.filter((node) => !isTerrain(node));
  const { trails, yard } = dressYard([...built, ...land], group, seed + Math.floor(seed / 3), makeId);
  const level = built.find((node) => node.kind === "wall" && node.group === group)?.level;
  const home = furnishHome(built, { at: [at[0], floor, at[2]], seed, group, ...(level && { level }) }, makeId);
  return [...replaceTiles(land, trails).filter((tile, index) => tile !== tiles[index]), ...moved, ...yard, ...home, ...raiseChimneys(built, home, listChimneyRoofs(built.filter((node) => node.group === group)), makeId)];
}

const isTerrain = (node: WorldNode): node is TerrainNode => node.kind === "terrain";
const replaceTiles = (tiles: readonly TerrainNode[], changed: readonly TerrainNode[]) => tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);

function findFootprint({ width, depth, leanTo }: Shape, at: Vec3Mm, yaw: number): NodeBox {
  const reach = leanTo ? LEAN.reach : 0;
  return { center: placeLocal(at, yaw, [((leanTo ?? 0) * reach) / 2, HOUSE_TALL_MM / 2, 0]), size: [width + reach, HOUSE_TALL_MM, depth], yaw };
}

const listCorners = ({ center, size: [width, , depth], yaw }: NodeBox) =>
  listRect(-width / 2, width / 2, -depth / 2, depth / 2).map(([x, z]): FlatPoint => { const [worldX, , worldZ] = placeLocal(center, yaw, [x, 0, z]); return [worldX, worldZ]; });

const BUILT = new Set<WorldNode["kind"]>(["wall", "block", "stairs", "bridge", "slab", "water", "cut", "asset"]);

/// Дерева й кущі хата витісняє сама, а чуже й замкнене — ні.
function clearSite(nodes: readonly WorldNode[], tiles: readonly TerrainNode[], box: NodeBox, ground: number): { plants: string[] } | SiteTrouble {
  const spots = listFootprint(box);
  const heights = spots.map(([x, z]) => findGroundHeight(tiles, x, z));
  if (heights.some((height) => height === null)) return NO_LAND;
  if (heights.some((height) => Math.abs((height ?? ground) - ground) > WORST_FALL_MM)) return TOO_STEEP;
  const plants = nodes.filter((node): node is PropNode => node.kind === "prop" && !node.isLocked && (PLANTS as readonly string[]).includes(node.model) && isPointInBox(box, node.at[0], node.at[2], findWallGap(node.model, node.scale)));
  const known = new Set<WorldNode>(plants);
  const isTaken = nodes.some((node) => {
    const isSolid = node.kind === "prop" ? !known.has(node) && findPropSpec(node.model)?.body === "solid" : BUILT.has(node.kind) || isBuildingZone(node);
    if (!isSolid) return false;
    const other = findNodeBox(node);
    const isBeside = other.center[1] + other.size[1] / 2 > ground - WORST_FALL_MM && other.center[1] - other.size[1] / 2 < ground + HOUSE_TALL_MM;
    return isBeside && (isPointInBox(box, node.at[0], node.at[2]) || spots.some(([x, z]) => isPointInBox(other, x, z, KEEP_OFF_MM)));
  });
  return isTaken ? TAKEN : { plants: plants.map(({ id }) => id) };
}

function openWall(nodes: readonly WorldNode[], point: Vec3Mm, preset: OpeningPreset, makeId: MakeId): WorldNode[] {
  const wall = nodes.find((node): node is WallNode => node.kind === "wall" && isPointInBox(findNodeBox(node), point[0], point[2]));
  const opened = wall && addOpening(wall, preset, findWallPlace(wall, point), makeId)?.wall;
  return nodes.map((node) => (opened && node === wall ? opened : node));
}

type Build = { shape: Shape; at: Vec3Mm; yaw: number; style: WallStyle; marks: NodeMarks; makeId: MakeId };

const buildBlock = ({ marks, makeId }: Build, name: string, material: WorldMaterial, at: Vec3Mm, yaw: number, size: Vec3Mm): BlockNode =>
  ({ id: makeId("block"), kind: "block", shape: "box", name, material, at: roundVec(at), yaw: cleanYaw(yaw), size: roundVec(size), ...marks });

/// Цоколь — кільце під стінами, ширше за них: під підлогою лишається місце для погреба.
function layFooting(outline: readonly FlatPoint[], ground: number, build: Build): BlockNode[] {
  const { shape, style, marks, makeId } = build;
  const ring = buildWallChain(outline, true, ground - SUNK_MM, { height: shape.plinth + SUNK_MM, thickness: style.thickness + FOOTING_MM * 2, material: "fieldstone" }, makeId, marks);
  return ring.map(({ at, yaw, size }) => buildBlock(build, "Цоколь", "fieldstone", at, yaw, size));
}

function laySteps(build: Build): BlockNode[] {
  const { shape: { plinth, door: [x, z] }, at, yaw, style } = build;
  const total = plinth + FLOOR_LIFT_MM;
  const count = Math.max(1, Math.ceil(total / STEP_RISE_MM) - 1);
  const face = z + style.thickness / 2 + FOOTING_MM;
  return Array.from({ length: count }, (_, index) => {
    const height = (total * (index + 1)) / (count + 1);
    return buildBlock(build, "Сходинка", "fieldstone", placeLocal(at, yaw, [x, -FOOTING_MM, face + (count - index - 0.5) * STEP_DEPTH_MM]), yaw, [STEP_WIDTH_MM, height + FOOTING_MM, STEP_DEPTH_MM]);
  });
}

function hangLantern({ shape: { plinth, door: [x, z] }, at, yaw, style, marks, makeId }: Build): WorldNode[] {
  const spot = [x - 600 - LANTERN.away, plinth + LANTERN.lift, z + style.thickness / 2 + LANTERN.back] as const;
  const own = { yaw: cleanYaw(yaw + 180), ...marks };
  const light: LightNode = { id: makeId("light"), kind: "light", style: "lantern", color: 0xffb765, power: 60, reach: 9144, at: roundVec(placeLocal(at, yaw, [...spot])), ...own };
  const hook: PropNode = { id: makeId("prop"), kind: "prop", model: "lanternHook", scale: 1, at: roundVec(placeLocal(at, yaw, [spot[0], spot[1] + LANTERN.hook, spot[2]])), ...own };
  return [light, hook];
}

/// Навіс при торці: схил від стіни на трьох стовпах, а під ним дрова й бочка.
function leanShed(build: Build, side: Side, material: WorldMaterial): WorldNode[] {
  const { shape: { width, depth, plinth }, at, yaw, style, marks, makeId } = build;
  const outward = yaw + 90 * side;
  const [wide, low, face] = [depth - 400, plinth + LEAN.low, width / 2 + style.thickness / 2];
  const place = (along: number, lift: number, out: number) => placeLocal(placeLocal(at, yaw, [side * face, 0, 0]), outward, [along, lift, out]);
  const roof: RoofNode = { id: makeId("roof"), kind: "roof", shape: "shed", name: LEAN_TO, material, at: roundVec(place(0, low, LEAN.reach / 2)), yaw: cleanYaw(outward + 180), size: [wide, LEAN.rise, LEAN.reach], ...marks };
  const [edge, top] = [LEAN.reach - 350, low - LEAN.post / 2];
  const posts = [-1, 0, 1].map((spot) => buildBlock(build, "Стовп", "timber", place(spot * (wide / 2 - 250), -FOOTING_MM, edge), outward, [LEAN.post, top + FOOTING_MM, LEAN.post]));
  const beam = buildBlock(build, "Балка", "timber", place(0, top, edge), outward, [wide - 100, LEAN.post, LEAN.post]);
  const store = [["firewood", -1100, 480], ["firewood", 750, 480], ["barrel", 1900, 700]] as const;
  return [roof, ...posts, beam, ...store.map(([model, along, out]): PropNode => ({ id: makeId("prop"), kind: "prop", model, scale: 1, at: roundVec(place(along, 0, out)), yaw: cleanYaw(outward + 180), ...marks }))];
}
