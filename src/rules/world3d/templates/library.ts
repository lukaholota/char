import { DEFAULT_WORLD_SETTINGS, type PropNode, type WallNode, type WallOpening, type WorldDocument, type WorldNode } from "../nodes";
import { addStorey, buildCellar, buildRoom } from "../edit/building";
import { applyEdits, type MakeId, type NodeEdits } from "../edit/document";
import { ARCHITECTURE_KITS, type ArchitectureKitId } from "../edit/kits";
import { addOpening, changeOpening, type OpeningPreset } from "../edit/openings";
import { buildRoofOver } from "../edit/roofs";
import { addStairs, buildStairs, findRise } from "../edit/stairs";
import { buildPropLight } from "../prop-lights";
import type { Vec3Mm } from "../units";
import { buildMillWorld } from "./mill";
import { buildSaltWorld } from "./salt";
import { CAMP_THINGS, CRYPT_THINGS, HUT_THINGS, MILL_THINGS, SMITHY_THINGS, STORE_THINGS, TAVERN_THINGS, TOWER_THINGS, type Thing } from "./library-things";

export type LibraryAssembly = { name: string; note: string; build: () => WorldNode[] };

const FLOOR_MM = 60;
const STOREY_MM = 3048;
/// Сторона дому, якщо дивитися згори: north — менші Z.
type Side = "north" | "east" | "south" | "west";
type Hole = readonly [side: Side, preset: OpeningPreset, at: number, storey?: number, width?: number];
type HousePlan = {
  name: string; kit: ArchitectureKitId; width: number; depth: number; storeys?: number; rise: number; cellar?: number; holes: readonly Hole[]; things: readonly Thing[]; lanterns?: readonly Vec3Mm[]; stairs?: { at: readonly [x: number, z: number]; yaw: number };
};

/// Ліхтар під стелею чи на стіні: решту світла приносять самі речі.
const hangLantern = (at: Vec3Mm, group: string, makeId: MakeId): WorldNode => ({ id: makeId("light"), kind: "light", at, yaw: 0, style: "lantern", color: 0xffb765, power: 60, reach: 9000, group });

/// Дім із бібліотеки зводять ті самі операції, що й кнопки редактора: у сцені він правиться далі, як свій.
function buildHouse(plan: HousePlan): WorldNode[] {
  const { name, width, depth } = plan;
  const kit = ARCHITECTURE_KITS[plan.kit];
  const makeId = createNumbers();
  let world: WorldDocument = { settings: DEFAULT_WORLD_SETTINGS, nodes: [] };
  const apply = (edits: NodeEdits | null) => { if (edits) world = applyEdits(world, edits); };
  const [halfX, halfZ] = [width / 2, depth / 2];
  apply(buildRoom(world, { outline: [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ]], y: 0, walls: { height: STOREY_MM, ...kit.wall }, floor: kit.floor, name, group: name }, makeId));
  if (plan.cellar) apply(buildCellar(world, name, { depth: plan.cellar, walls: "fieldstone", floor: "cobble" }, makeId));
  for (let storey = 1; storey < (plan.storeys ?? 1); storey += 1) apply(addStorey(world, name, kit.storey, makeId));
  if (plan.stairs) {
    const at: Vec3Mm = [plan.stairs.at[0], FLOOR_MM, plan.stairs.at[1]];
    apply(addStairs(world.nodes, buildStairs({ at, yaw: plan.stairs.yaw, width: 1219, rise: findRise(world.nodes, at), turn: "none", material: kit.stairs, hasRail: true }, makeId("stairs"), { group: name }), makeId));
  }
  apply(buildRoofOver(world.nodes, name, { ...kit.roof, rise: plan.rise, overhang: 610 }, makeId));
  for (const [side, preset, at, storey = 0, width] of plan.holes) {
    const made = addOpening(findSideWall(world.nodes, side, storey * STOREY_MM), preset, at, makeId);
    const wall = made && (width ? changeOpening(made.wall, made.openingId, { width }) : made.wall);
    if (wall) apply({ put: [wall] });
  }
  return [
    ...world.nodes,
    ...furnish(name, plan.things, makeId),
    ...(plan.lanterns ?? []).map((at) => hangLantern(at, name, makeId)),
  ];
}

/// Свічник чи вогнище приносить своє світло так само, як коли його ставить майстер.
const furnish = (group: string, things: readonly Thing[], makeId: MakeId): WorldNode[] =>
  things.flatMap(([model, x, z, yaw = 0, y = 0, look]) => {
    const prop: PropNode = { id: makeId("prop"), kind: "prop", model, at: [x, y, z], yaw, scale: 1, ...look, group };
    return [prop, buildPropLight(prop, makeId("light")) ?? []].flat();
  });

const createNumbers = (): MakeId => {
  let next = 0;
  return (kind) => `library-${kind}-${(next += 1)}`;
};

const SIDE_REACH: Record<Side, (wall: WallNode) => number> = { north: ({ at }) => -at[2], south: ({ at }) => at[2], west: ({ at }) => -at[0], east: ({ at }) => at[0] };

function findSideWall(nodes: readonly WorldNode[], side: Side, y: number): WallNode {
  const walls = nodes.filter((node): node is WallNode => node.kind === "wall" && node.top !== "rail" && Math.abs(node.at[1] - y) < 100);
  return walls.reduce((best, wall) => (SIDE_REACH[side](wall) > SIDE_REACH[side](best) ? wall : best));
}

/// Копія стає на землю низом стін. У млині подвірʼя нижче за підлогу, а на рівному вона злилася б із травою.
const sinkGroundWall = (node: WorldNode): WorldNode =>
  node.kind === "wall" && node.at[1] === 0 ? { ...node, at: [node.at[0], -FLOOR_MM, node.at[2]], size: [node.size[0], node.size[1] + FLOOR_MM, node.size[2]] } : node;

/// Меблі в шаблонах без групи, тож частину світу впізнаємо ще й за початком id.
function takePart(nodes: readonly WorldNode[], group: string, prefixes: readonly string[], things: readonly Thing[], lanterns: readonly Vec3Mm[] = []): WorldNode[] {
  const makeId = createNumbers();
  const own = nodes.filter((node) => node.group === group || prefixes.some((prefix) => node.id.startsWith(prefix)));
  return [...own.map((node) => ({ ...sinkGroundWall(node), group })), ...furnish(group, things, makeId), ...lanterns.map((at) => hangLantern(at, group, makeId))];
}

const [AWNING_REACH, AWNING_WIDTH, AWNING_Y, POST] = [2600, 6600, 2180, 170];
/// Дашок на стовпах перед фасадом. Кімната тягнеться під нього, тож він відступає з камери разом із дахом.
function addAwning(house: readonly WorldNode[], group: string): WorldNode[] {
  const { at, size } = findSideWall(house, "south", 0);
  const front = at[2] + size[2] / 2;
  const postZ = front + AWNING_REACH - 180;
  const beam = (id: string, x: number, y: number, box: Vec3Mm): WorldNode => ({ id: `library-awning-${id}`, kind: "block", at: [x, y, postZ], yaw: 0, size: box, material: "darkwood", shape: "box", group });
  const posts = [-1, 0, 1].map((side) => side * (AWNING_WIDTH / 2 - 200));
  return [
    ...house.map((node): WorldNode => (node.kind === "zone" ? { ...node, at: [node.at[0], node.at[1], node.at[2] + AWNING_REACH / 2], size: [node.size[0], node.size[1], node.size[2] + AWNING_REACH] } : node)),
    { id: "library-awning-roof", kind: "roof", at: [0, AWNING_Y, front + AWNING_REACH / 2], yaw: 180, size: [AWNING_WIDTH, 500, AWNING_REACH], material: "shingle", shape: "shed", name: "Навіс", group },
    beam("beam", 0, AWNING_Y - 130, [AWNING_WIDTH - 200, 160, POST]),
    ...posts.map((x, index) => beam(`post-${index + 1}`, x, 0, [POST, AWNING_Y - 130, POST])),
    ...posts.map((x, index): WorldNode => ({ id: `library-awning-footing-${index + 1}`, kind: "block", at: [x, -FLOOR_MM, postZ], yaw: 0, size: [380, 240, 380], material: "ashlar", shape: "box", group })),
  ];
}

const takeMill = () => takePart(buildMillWorld().nodes, "Млин", ["mill-", "gallery-", "cellar-"], MILL_THINGS);

const LOFT_WINDOW: WallOpening = { id: "loft-window", kind: "window", at: 0, width: 900, height: 1000, sill: 900 };
/// Під солом'яним дахом темні стіни з двома вікнами гасять усе горище.
const lightenLoft = (node: WorldNode): WorldNode =>
  node.kind === "wall" && node.id.startsWith("store-upper-") ? { ...node, material: "timber", openings: node.id === "store-upper-west" ? [...node.openings, LOFT_WINDOW] : node.openings } : node;
const takeStore = () => takePart(buildMillWorld().nodes, "Комора", ["store-"], STORE_THINGS, [[-12_460, 2050, 15_750]]).map(lightenLoft);

const TURRET: Vec3Mm = [21_950, 3200, -19_050];
/// Кругла вежичка на розі й контрфорси: без них вежа здалеку — коробка.
const buildTurret = (): WorldNode[] => [
  { id: "library-turret-shaft", kind: "block", at: [TURRET[0], TURRET[1] - 300, TURRET[2]], yaw: 0, size: [2400, 11_900, 2400], material: "ashlar", shape: "round", group: "Вежа" },
  { id: "library-turret-crown", kind: "block", at: [TURRET[0], TURRET[1] + 11_300, TURRET[2]], yaw: 0, size: [2740, 420, 2740], material: "ashlar", shape: "round", group: "Вежа" },
  { id: "library-turret-roof", kind: "roof", at: [TURRET[0], TURRET[1] + 11_700, TURRET[2]], yaw: 0, size: [2960, 2300, 2960], material: "shingle", shape: "hip", name: "Дах вежички", group: "Вежа" },
  { id: "library-brazier-slab", kind: "block", at: [27_200, 11_600, -15_800], yaw: 0, size: [1200, 40, 1200], material: "iron", shape: "box", group: "Вежа" },
];
const TURRET_DOOR: WallOpening = { id: "turret-door", kind: "door", at: 1900, width: 900, height: 1950, sill: 60, isBarred: true };
const addTurretDoor = (node: WorldNode): WorldNode => (node.kind === "wall" && node.id === "tower-west" ? { ...node, openings: [...node.openings, TURRET_DOOR] } : node);
const TURRET_TOP_MM = 14_100;
const TOWER_LEFTOVERS = ["tower-bones", "tower-column"];
const takeTower = (): WorldNode[] => [
  ...takePart(buildMillWorld().nodes, "Вежа", ["tower-"], TOWER_THINGS).filter(({ id }) => !TOWER_LEFTOVERS.includes(id)).map((node): WorldNode => (node.kind === "zone" ? { ...node, size: [node.size[0], TURRET_TOP_MM, node.size[2]] } : addTurretDoor(node))),
  ...buildTurret(),
];

const SALT_CAMP = /^salt-(tent|campfire|bedroll|light-camp)$/;
const CAMP_LIGHT_MM = 500;
/// У печері кожна річ стоїть на своїй висоті, а в бібліотеці табір лежить на рівному.
const takeCamp = (): WorldNode[] => [
  ...buildSaltWorld().nodes.filter(({ id }) => SALT_CAMP.test(id)).map((node): WorldNode => ({ ...node, at: [node.at[0], node.kind === "light" ? CAMP_LIGHT_MM : 0, node.at[2]], group: "Табір" })),
  ...furnish("Табір", CAMP_THINGS, createNumbers()),
];

export const LIBRARY_ASSEMBLIES: readonly LibraryAssembly[] = [
  { name: "Хата", note: "одна кімната", build: () => buildHouse({
    name: "Хата", kit: "log", width: 6096, depth: 4572, rise: 2743, holes: [["south", "door", 0], ["west", "window", -1150], ["north", "window", 0], ["east", "window", 0]],
    things: HUT_THINGS,
  }) },
  { name: "Таверна", note: "2 поверхи й погріб", build: () => buildHouse({
    name: "Таверна", kit: "timbered", width: 12_192, depth: 9144, storeys: 2, rise: 3658, cellar: 3048, stairs: { at: [5100, 3600], yaw: 180 },
    holes: [["south", "door", 0], ["south", "window", -3500], ["south", "window", 3500], ["west", "window", 1500], ["north", "door", 2600], ["north", "window", -3600], ["south", "window", -3500, 1], ["south", "window", 0, 1], ["south", "window", 3500, 1], ["north", "window", -3600, 1], ["north", "window", 0, 1], ["west", "window", 0, 1], ["east", "window", 2500, 1]],
    things: TAVERN_THINGS, lanterns: [[1000, 2500, -1400], [-1500, STOREY_MM + 2300, 0]],
  }) },
  { name: "Кузня", note: "горно й майстерня під навісом", build: () => addAwning(buildHouse({
    name: "Кузня", kit: "stone", width: 7620, depth: 6096, rise: 2743, holes: [["south", "arch", -1729, 0, 2300], ["south", "arch", 1271, 0, 2300], ["east", "window", 0], ["west", "window", 1300], ["north", "door", 2300]],
    things: SMITHY_THINGS, lanterns: [[2300, 2400, 300]],
  }), "Кузня") },
  { name: "Склеп", note: "усипальниця з нижньою залою", build: () => buildHouse({
    name: "Склеп", kit: "stone", width: 7620, depth: 9144, rise: 1829, cellar: 3658, holes: [["south", "arch", 0], ["west", "slit", 0], ["east", "slit", 0]],
    things: CRYPT_THINGS,
  }) },
  { name: "Млин", note: "галерея, механізм і погріб", build: takeMill },
  { name: "Комора", note: "з горищем і драбиною", build: takeStore },
  { name: "Вежа", note: "3 яруси й дозорна вежичка", build: takeTower },
  { name: "Табір", note: "намет, багаття й припаси", build: takeCamp },
];
