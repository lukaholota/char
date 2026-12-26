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

type Awning = { reach: number; width: number; y: number; posts: number; front: number; name: string };
const AWNING_POST = 170;
/// Дашок на стовпах перед фасадом, що дивиться на південь.
function buildAwning({ reach, width, y, posts, front, name }: Awning, group: string): WorldNode[] {
  const postZ = front + reach - 180;
  const beam = (id: string, x: number, bottom: number, box: Vec3Mm): WorldNode => ({ id: `library-awning-${id}`, kind: "block", at: [x, bottom, postZ], yaw: 0, size: box, material: "darkwood", shape: "box", group });
  const spots = Array.from({ length: posts }, (_, index) => (index / (posts - 1) - 0.5) * (width - 400));
  return [
    { id: "library-awning-roof", kind: "roof", at: [0, y, front + reach / 2], yaw: 180, size: [width, 500, reach], material: "shingle", shape: "shed", name, group },
    beam("beam", 0, y - 130, [width - 200, 160, AWNING_POST]),
    ...spots.map((x, index) => beam(`post-${index + 1}`, x, 0, [AWNING_POST, y - 130, AWNING_POST])),
    ...spots.map((x, index): WorldNode => ({ id: `library-awning-footing-${index + 1}`, kind: "block", at: [x, -FLOOR_MM, postZ], yaw: 0, size: [380, 240, 380], material: "ashlar", shape: "box", group })),
  ];
}

const findFront = (house: readonly WorldNode[]) => { const { at, size } = findSideWall(house, "south", 0); return at[2] + size[2] / 2; };

const SMITHY_AWNING_MM = 2600;
/// Коваль працює і під навісом, тож кімната тягнеться туди й дашок відступає з камери разом із дахом.
const addSmithyAwning = (house: readonly WorldNode[]): WorldNode[] => [
  ...house.map((node): WorldNode => (node.kind === "zone" ? { ...node, at: [node.at[0], node.at[1], node.at[2] + SMITHY_AWNING_MM / 2], size: [node.size[0], node.size[1], node.size[2] + SMITHY_AWNING_MM] } : node)),
  ...buildAwning({ reach: SMITHY_AWNING_MM, width: 6600, y: 2180, posts: 3, front: findFront(house), name: "Навіс" }, "Кузня"),
];

const PORCH = { reach: 1700, width: 3200, y: 2300, posts: 2, name: "Ґанок" };
const SCREEN = { long: 1900, thick: 60, post: 110 };
const FOLD = { long: 640, step: 618, sway: 83, post: 45, yaws: [-15, 15, -15] };
type Screen = readonly [x: number, wallZ: number, high: number, isFolding?: true];
/// Перегородки між ліжками різні: рівний ряд однакових дощок згори читається як казарма.
const buildScreens = (y: number, spots: readonly Screen[], group: string): WorldNode[] => spots.flatMap(([x, wallZ, high, isFolding], index): WorldNode[] => {
  const inward = -Math.sign(wallZ);
  const part = (id: string, reach: number, size: Vec3Mm, material: "planks" | "darkwood" | "cloth", { yaw = 0, aside = 0, lift = 0 } = {}): WorldNode => ({ id: `library-screen-${id}-${index + 1}`, kind: "block", at: [x + aside, y + lift, wallZ + inward * reach], yaw, size, material, shape: "box", group });
  if (isFolding) return [
    ...FOLD.yaws.flatMap((yaw, fold) => {
      const lay = (id: string, size: Vec3Mm, material: "darkwood" | "cloth", lift: number) => part(`${id}-${fold + 1}`, 60 + FOLD.step * (fold + 0.5), size, material, { yaw, lift });
      return [lay("fold", [20, high - 240, FOLD.long - 40], "cloth", 160), lay("rail", [30, 50, FOLD.long - 40], "darkwood", high - 80), lay("foot", [30, 50, FOLD.long - 40], "darkwood", 110)];
    }),
    ...[0, 1, 2, 3].map((joint) => part(`stile-${joint + 1}`, 60 + FOLD.step * joint, [FOLD.post, high, FOLD.post], "darkwood", { aside: (joint % 2 ? -1 : 1) * inward * FOLD.sway })),
  ];
  return [
    part("boards", SCREEN.long / 2, [SCREEN.thick, high, SCREEN.long], "planks"),
    part("post", SCREEN.long + SCREEN.post / 2, [SCREEN.post, high + 160, SCREEN.post], "darkwood"),
  ];
});
const BEDROOM_SCREENS: readonly Screen[] = [[-2960, -4416, 1500], [700, -4416, 1350, true], [3180, -4416, 1500], [-2960, 4416, 1150], [780, 4416, 1500]];

/// Перегородки нагорі, ґанок над входом і комин надворі, спиною до вогнища: без ґанку й комина двоповерхова корчма здалеку — коробка.
function addTavernFront(house: readonly WorldNode[]): WorldNode[] {
  const stack = (id: string, x: number, y: number, size: Vec3Mm, material: "fieldstone" | "ashlar"): WorldNode => ({ id: `library-chimney-${id}`, kind: "block", at: [x, y, 1500], yaw: 0, size, material, shape: "box", group: "Таверна" });
  return [
    ...house,
    ...buildScreens(FLOOR_MM + STOREY_MM, BEDROOM_SCREENS, "Таверна"),
    ...buildAwning({ ...PORCH, front: findFront(house) }, "Таверна"),
    stack("base", -6650, -FLOOR_MM, [1000, 3400, 1800], "fieldstone"),
    stack("shoulder", -6600, 3340, [900, 240, 1420], "ashlar"),
    stack("stack", -6540, 3580, [760, 5150, 1000], "fieldstone"),
    { id: "library-chimney-top", kind: "prop", model: "village-chimney", at: [-6540, 8700, 1500], yaw: 0, scale: 1, group: "Таверна" },
  ];
}

const takeMill = () => takePart(buildMillWorld().nodes, "Млин", ["mill-", "gallery-", "cellar-"], MILL_THINGS, [[-3350, 1650, -7540]]);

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
  { name: "Таверна", note: "2 поверхи й погріб", build: () => addTavernFront(buildHouse({
    name: "Таверна", kit: "timbered", width: 12_192, depth: 9144, storeys: 2, rise: 3658, cellar: 3048, stairs: { at: [5100, 3600], yaw: 180 },
    holes: [["south", "door", 0], ["south", "window", -3500], ["south", "window", 3500], ["west", "window", 1500], ["north", "door", 2600], ["north", "window", -3600], ["south", "window", -3500, 1], ["south", "window", 0, 1], ["south", "window", 3500, 1], ["north", "window", -3600, 1], ["north", "window", 0, 1], ["west", "window", 0, 1], ["east", "window", 2500, 1]],
    things: TAVERN_THINGS, lanterns: [[3453, 2000, -3996], [-1500, STOREY_MM + 2300, 0]],
  })) },
  { name: "Кузня", note: "горно й майстерня під навісом", build: () => addSmithyAwning(buildHouse({
    name: "Кузня", kit: "stone", width: 7620, depth: 6096, rise: 2743, holes: [["south", "arch", -1729, 0, 2300], ["south", "arch", 1271, 0, 2300], ["east", "window", 0], ["west", "window", 1300], ["north", "door", 2300]],
    things: SMITHY_THINGS, lanterns: [[2300, 2400, 300]],
  })) },
  { name: "Склеп", note: "усипальниця з нижньою залою", build: () => buildHouse({
    name: "Склеп", kit: "stone", width: 7620, depth: 9144, rise: 1829, cellar: 3658, holes: [["south", "arch", 0], ["west", "slit", 0], ["east", "slit", 0]],
    things: CRYPT_THINGS,
  }) },
  { name: "Млин", note: "галерея, механізм і погріб", build: takeMill },
  { name: "Комора", note: "з горищем і драбиною", build: takeStore },
  { name: "Вежа", note: "3 яруси й дозорна вежичка", build: takeTower },
  { name: "Ґанок", note: "дашок на стовпах над входом", build: () => buildAwning({ ...PORCH, front: -PORCH.reach / 2 }, "Ґанок") },
  { name: "Табір", note: "намет, багаття й припаси", build: takeCamp },
];
