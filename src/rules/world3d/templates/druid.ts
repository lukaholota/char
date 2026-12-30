import type { MakeId } from "../edit/document";
import { applyEdits } from "../edit/document";
import { buildBridge } from "../edit/bridge";
import { buildRoom } from "../edit/building";
import { buildRoofOver } from "../edit/roofs";
import { buildStairs } from "../edit/stairs";
import { buildWall } from "../edit/walls";
import { DEFAULT_WORLD_SETTINGS, type SlabNode, type WorldDocument, type WorldNode } from "../nodes";
import type { FlatPoint } from "../edit/outline";
import type { Vec3Mm } from "../units";
import type { Thing } from "./library-things";
import { createBlockMaker, createNumbers, cutOpening, findSideWall, furnish, hangLantern, type Side } from "./parts";

const GROUP = "Дерево друїдів";
export const DRUID_DECK_MM = 4500;
const TRUNK_HALF = 1900;
const DECK_HALF = 6000;
const FAR_DECK = { x: 15_250, z: 1000, halfX: 3250, halfZ: 3500 };
const BRIDGE_Z = 1500;

type Hut = { x: number; z: number; width: number; depth: number; y: number; door: Side; window: Side };

const HUTS: readonly Hut[] = [
  { x: -3900, z: -4300, width: 3600, depth: 3000, y: DRUID_DECK_MM, door: "south", window: "west" },
  { x: 3900, z: -4300, width: 3600, depth: 3000, y: DRUID_DECK_MM, door: "south", window: "east" },
  { x: 16_400, z: -200, width: 3700, depth: 3600, y: DRUID_DECK_MM, door: "west", window: "south" },
  { x: -12_500, z: -2700, width: 4500, depth: 3600, y: 0, door: "east", window: "south" },
  { x: -11_500, z: 8500, width: 4000, depth: 4000, y: 0, door: "east", window: "south" },
  { x: 9800, z: -11_800, width: 4500, depth: 3700, y: 0, door: "south", window: "west" },
];

const DECK: Thing[] = [
  ["stool", -1500, 3600, 20, DRUID_DECK_MM], ["stool", 0, 4900, 0, DRUID_DECK_MM], ["stool", 1500, 3700, 340, DRUID_DECK_MM], ["roundTable", 3900, 3900, 0, DRUID_DECK_MM],
  ["clayJars", 5100, 3000, 10, DRUID_DECK_MM], ["basket", -4900, -900, 30, DRUID_DECK_MM], ["barrel", -5200, 5100, 0, DRUID_DECK_MM],
];

const INSIDE: readonly Thing[] = [
  ["bedroll", -4500, -5100, 90, DRUID_DECK_MM], ["chest", -2900, -5000, 0, DRUID_DECK_MM],
  ["bedroll", 4500, -5100, 90, DRUID_DECK_MM], ["clayJars", 2900, -5000, 180, DRUID_DECK_MM],
  ["bedroll", 17_100, -800, 0, DRUID_DECK_MM], ["bookStack", 17_500, 900, 0, DRUID_DECK_MM],
  ["cauldron", -13_900, -3800, 0, 60], ["sackPile", -13_300, -2300, 10, 60],
  ["bed", -12_200, 9400, 90, 60], ["crate", -12_900, 7100, 8, 60],
  ["table", 10_900, -12_600, 90, 60], ["stool", 9900, -12_600, 0, 60], ["kegRack", 8500, -13_000, 0, 60],
];

const GROUNDS: readonly Thing[] = [
  ["campfire", 7000, 11_000, 0, 0], ["log", 7000, 13_100, 90, 0], ["log", 4700, 11_000, 0, 0], ["log", 9300, 10_800, 6, 0], ["stump", 5500, 9300, 0, 0], ["stump", 8100, 8800, 40, 0], ["cauldron", 9500, 13_100, 0, 0],
  ["font", -2000, -13_000, 0, 0],
  ["mushrooms", 2300, 2100, 0, 0], ["mushrooms", -2400, -1900, 120, 0], ["fern", -2400, 2100, 0, 0], ["fern", 2500, -2000, 60, 0], ["bush", -5200, -7400, 0, 0], ["bush", 5600, -7200, 90, 0], ["bush", -8200, 2500, 0, 0],
  ["fern", -7600, -6500, 0, 0], ["fern", 10_800, 6200, 0, 0], ["bush", 17_500, 7500, 0, 0], ["log", -7000, -9800, 40, 0], ["mushrooms", -6000, -10_200, 0, 0], ["firewood", -9700, 1100, 90, 0],
];

/// Великий дуб із настилом довкола стовбура, хатинками на ньому й унизу, мотузяним мостом і колом каменів.
export function buildDruidTree(): WorldNode[] {
  const makeId = createNumbers();
  return [
    { id: makeId("prop"), kind: "prop", model: "oak", at: [0, 0, 0], yaw: 0, scale: 3.5, group: GROUP },
    ...buildDecks(makeId),
    ...buildClimbs(makeId),
    ...HUTS.flatMap((hut) => buildHut(hut, makeId)),
    ...buildStoneCircle(makeId),
    ...furnish(GROUP, [...DECK, ...INSIDE, ...GROUNDS], makeId),
    ...hangLights(makeId),
  ];
}

function buildDecks(makeId: MakeId): WorldNode[] {
  const deck = (x: number, z: number, width: number, depth: number): SlabNode => ({ id: makeId("slab"), kind: "slab", at: [x, DRUID_DECK_MM, z], yaw: 0, size: [width, 240, depth], material: "planks", holes: [], name: "Настил", group: GROUP });
  const side = (DECK_HALF + TRUNK_HALF) / 2;
  const rail = (from: FlatPoint, to: FlatPoint) => buildWall(makeId("wall"), DRUID_DECK_MM, from, to, { height: 950, thickness: 100, material: "timber", top: "rail", trim: "none" }, { group: GROUP });
  const block = createBlockMaker(GROUP, makeId);
  const post = (x: number, z: number) => block([x, 0, z], [420, DRUID_DECK_MM - 240, 420], "timber", { shape: "round" });
  const [edge, west, east] = [DECK_HALF - 50, FAR_DECK.x - FAR_DECK.halfX, FAR_DECK.x + FAR_DECK.halfX];
  const [back, front] = [FAR_DECK.z - FAR_DECK.halfZ, FAR_DECK.z + FAR_DECK.halfZ];
  return [
    deck(0, -side, DECK_HALF * 2, DECK_HALF - TRUNK_HALF), deck(0, side, DECK_HALF * 2, DECK_HALF - TRUNK_HALF),
    deck(-side, 0, DECK_HALF - TRUNK_HALF, TRUNK_HALF * 2), deck(side, 0, DECK_HALF - TRUNK_HALF, TRUNK_HALF * 2),
    deck(FAR_DECK.x, FAR_DECK.z, FAR_DECK.halfX * 2, FAR_DECK.halfZ * 2),
    rail([-edge, edge], [-4900, edge]), rail([-3100, edge], [edge, edge]), rail([-edge, -edge], [edge, -edge]), rail([-edge, -edge], [-edge, edge]),
    rail([edge, -edge], [edge, BRIDGE_Z - 800]), rail([edge, BRIDGE_Z + 800], [edge, edge]),
    rail([west + 50, back + 50], [west + 50, BRIDGE_Z - 800]), rail([west + 50, BRIDGE_Z + 800], [west + 50, front - 50]),
    rail([west + 50, back + 50], [east - 50, back + 50]), rail([west + 50, front - 50], [east - 50, front - 50]), rail([east - 50, back + 50], [east - 50, front - 50]),
    ...[-5600, 0, 5600].flatMap((x) => [post(x, -5600), post(x, 5600)]), post(-5600, 0), post(5600, -1500),
    ...[west + 300, east - 300].flatMap((x) => [post(x, back + 300), post(x, front - 300)]),
  ];
}

/// Сходи з південного боку й мотузяний міст на східний настил.
function buildClimbs(makeId: MakeId): WorldNode[] {
  const marks = { group: GROUP };
  const run = DRUID_DECK_MM / 0.8;
  const stairs = buildStairs({ at: [-4000, 0, DECK_HALF + run], yaw: 180, width: 1600, rise: DRUID_DECK_MM, turn: "none", material: "timber", hasRail: true }, makeId("stairs"), marks);
  const bridge = buildBridge({ from: [DECK_HALF, DRUID_DECK_MM, BRIDGE_Z], to: [FAR_DECK.x - FAR_DECK.halfX, DRUID_DECK_MM, BRIDGE_Z], width: 1400, style: "rope", rise: 0 }, makeId("bridge"))!;
  return [stairs, { ...bridge, ...marks }];
}

/// Хатинку складаємо на порожньому: дах інакше накрив би всі стіни групи разом.
function buildHut(hut: Hut, makeId: MakeId): WorldNode[] {
  const empty: WorldDocument = { settings: DEFAULT_WORLD_SETTINGS, nodes: [] };
  const [halfX, halfZ] = [hut.width / 2, hut.depth / 2];
  const outline: FlatPoint[] = [[hut.x - halfX, hut.z - halfZ], [hut.x + halfX, hut.z - halfZ], [hut.x + halfX, hut.z + halfZ], [hut.x - halfX, hut.z + halfZ]];
  const room = applyEdits(empty, buildRoom(empty, { outline, y: hut.y, walls: { height: 2500, thickness: 200, material: "planks", trim: "timber" }, floor: hut.y ? null : "planks", name: GROUP, group: GROUP }, makeId));
  const door = findSideWall(room.nodes, hut.door, hut.y);
  const window = findSideWall(room.nodes, hut.window, hut.y);
  const opened = applyEdits(room, { put: [cutOpening(door, "door", 0, { width: 1100 }, makeId), cutOpening(window, "window", 0, { width: 800, height: 800, sill: 1000 }, makeId)] });
  return applyEdits(opened, buildRoofOver(opened.nodes, GROUP, { shape: "hip", material: "thatch", rise: 1600, overhang: 450 }, makeId)!).nodes;
}

function buildStoneCircle(makeId: MakeId): WorldNode[] {
  const block = createBlockMaker(GROUP, makeId);
  const [x, z, radius] = [-2000, -13_000, 2900];
  return Array.from({ length: 7 }, (_, index) => {
    const angle = (index / 7) * Math.PI * 2 + 0.3;
    const at: Vec3Mm = [Math.round(x + Math.sin(angle) * radius), 0, Math.round(z + Math.cos(angle) * radius)];
    return block(at, [850, 1500 + (index % 3) * 350, 600], "fieldstone", { shape: "rock", yaw: Math.round((angle * 180) / Math.PI) });
  });
}

function hangLights(makeId: MakeId): WorldNode[] {
  const glow = (at: Vec3Mm, color: number): WorldNode => ({ id: makeId("light"), kind: "light", at, yaw: 0, style: "bare", color, power: 40, reach: 9000, group: GROUP });
  return [
    ...[[-3800, 3900], [3800, -1200], [-3800, -1200], [3800, 4200]].map(([x, z]) => hangLantern([x, DRUID_DECK_MM - 700, z], GROUP, makeId)),
    hangLantern([0, DRUID_DECK_MM + 2600, 2600], GROUP, makeId), hangLantern([13_000, DRUID_DECK_MM + 2200, 3200], GROUP, makeId),
    glow([2300, 700, 2100], 0x8fe3a0), glow([-2400, 700, -1900], 0x8fe3a0), glow([-2000, 1700, -13_000], 0x9fd8ff),
  ];
}
