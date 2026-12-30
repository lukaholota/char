import { DEFAULT_WORLD_SETTINGS, type LightNode, type SlabNode, type StairsNode, type WallNode, type WorldDocument, type WorldMaterial, type WorldNode } from "../nodes";
import { buildRoom, ensureLevel } from "../edit/building";
import { applyEdits, type MakeId, type NodeEdits } from "../edit/document";
import { buildRoofOver } from "../edit/roofs";
import { addStairs, buildStairs } from "../edit/stairs";
import { buildWall, buildWallChain } from "../edit/walls";
import type { FlatPoint } from "../edit/outline";
import type { Vec3Mm } from "../units";
import type { Thing } from "./library-things";
import { createBlockMaker, createNumbers, cutOpening, findSideWall, furnish, hangLantern } from "./parts";

const GROUP = "Собор";
const FLOOR_MM = 60;
const HALF_WIDTH = 10_000;
const HALF_LENGTH = 17_000;
const WALL_MM = 10_000;
export const CATHEDRAL_GALLERY_MM = 4572;
export const CATHEDRAL_DAIS_MM = 660;
const COLUMN_X = 5400;
const COLUMN_ROWS = [-9000, -4500, 0, 4500, 9000];
const AISLE_WINDOWS = [-11_250, -6750, -2250, 2250, 6750, 11_250];
const BACK_GALLERY_Z = 12_000;

type Parts = { world: WorldDocument; apply: (edits: NodeEdits | null) => void; add: (...nodes: WorldNode[]) => void; makeId: MakeId };

export function buildCathedral(): WorldNode[] {
  const parts = createWorkbench();
  buildHall(parts);
  buildColonnade(parts);
  buildGalleries(parts);
  buildDais(parts);
  roofHall(parts);
  buildFront(parts);
  parts.add(...furnish(GROUP, THINGS, parts.makeId), ...hangLights(parts.makeId));
  return parts.world.nodes;
}

function createWorkbench(): Parts {
  const parts: Parts = {
    world: { settings: DEFAULT_WORLD_SETTINGS, nodes: [] },
    makeId: createNumbers(),
    apply: (edits) => { if (edits) parts.world = applyEdits(parts.world, edits); },
    add: (...nodes) => parts.apply({ put: nodes }),
  };
  return parts;
}

function buildHall(parts: Parts) {
  const { apply, add, makeId } = parts;
  const outline: FlatPoint[] = [[-HALF_WIDTH, -HALF_LENGTH], [HALF_WIDTH, -HALF_LENGTH], [HALF_WIDTH, HALF_LENGTH], [-HALF_WIDTH, HALF_LENGTH]];
  const edits = buildRoom(parts.world, { outline, y: 0, walls: { height: WALL_MM, thickness: 600, material: "ashlar", trim: "stone" }, floor: "cobble", name: GROUP, group: GROUP }, makeId);
  apply(edits);
  const walls = edits.put!.filter((node): node is WallNode => node.kind === "wall");
  for (const side of ["east", "west"] as const) {
    add(AISLE_WINDOWS.reduce((wall, at) => cutOpening(cutOpening(wall, "window", at, { width: 900, height: 1600, sill: 1600 }, makeId), "window", at, { width: 800, height: 2600, sill: 6000 }, makeId), findSideWall(walls, side, 0)));
  }
  const north = cutOpening(findSideWall(walls, "north", 0), "window", 0, { width: 3400, height: 5200, sill: 3400 }, makeId);
  add([-6800, 6800].reduce((wall, at) => cutOpening(wall, "window", at, { width: 1100, height: 5200, sill: 2400 }, makeId), north));
  const gate = cutOpening(findSideWall(walls, "south", 0), "gate", 0, { width: 3200, height: 4000 }, makeId);
  /// Далі від порталу стоять дзвіниці: двері там вели б у їхню глуху стіну.
  add([-3800, 3800].reduce((wall, at) => cutOpening(cutOpening(wall, "door", at, { width: 1400, height: 2600 }, makeId), "window", at, { width: 1200, height: 2800, sill: 5600 }, makeId), gate));
}

function buildColonnade({ add, makeId }: Parts) {
  const block = createBlockMaker(GROUP, makeId);
  const columns = [-COLUMN_X, COLUMN_X].flatMap((x) => COLUMN_ROWS.flatMap((z) => [
    block([x, FLOOR_MM, z], [1200, 420, 1200], "fieldstone"),
    block([x, 480, z], [800, 8700, 800], "ashlar", { shape: "round" }),
    block([x, 9180, z], [1200, 420, 1200], "fieldstone"),
  ]));
  const arches = [
    ...[-COLUMN_X, COLUMN_X].map((x) => block([x, 9600, 0], [500, 400, HALF_LENGTH * 2 - 600], "ashlar")),
    ...COLUMN_ROWS.map((z) => block([0, 9600, z], [COLUMN_X * 2, 400, 450], "darkwood")),
  ];
  add(...columns, ...arches);
}

function buildGalleries(parts: Parts) {
  const { apply, add, makeId } = parts;
  const { settings, levelId } = ensureLevel(parts.world.settings, CATHEDRAL_GALLERY_MM, WALL_MM - CATHEDRAL_GALLERY_MM, makeId);
  apply({ settings });
  const marks = { group: GROUP, level: levelId };
  const inner = HALF_WIDTH - 300;
  const floor = (x: number, z: number, width: number, depth: number): SlabNode => ({ id: makeId("slab"), kind: "slab", at: [x, CATHEDRAL_GALLERY_MM, z], yaw: 0, size: [width, 240, depth], material: "planks", holes: [], name: "Галерея", ...marks });
  const sideLength = HALF_LENGTH - 300 - COLUMN_ROWS[0];
  const sideZ = COLUMN_ROWS[0] + sideLength / 2;
  add(
    floor(-(inner + COLUMN_X) / 2, sideZ, inner - COLUMN_X, sideLength),
    floor((inner + COLUMN_X) / 2, sideZ, inner - COLUMN_X, sideLength),
    floor(0, (BACK_GALLERY_Z + HALF_LENGTH - 300) / 2, COLUMN_X * 2, HALF_LENGTH - 300 - BACK_GALLERY_Z),
  );
  const rail = (from: FlatPoint, to: FlatPoint) => buildWall(makeId("wall"), CATHEDRAL_GALLERY_MM, from, to, { height: 1000, thickness: 100, material: "darkwood", top: "rail", trim: "none" }, marks);
  add(
    rail([-COLUMN_X, COLUMN_ROWS[0]], [-COLUMN_X, BACK_GALLERY_Z]), rail([COLUMN_X, BACK_GALLERY_Z], [COLUMN_X, COLUMN_ROWS[0]]), rail([-COLUMN_X, BACK_GALLERY_Z], [COLUMN_X, BACK_GALLERY_Z]),
    rail([-inner, COLUMN_ROWS[0]], [-COLUMN_X, COLUMN_ROWS[0]]), rail([COLUMN_X, COLUMN_ROWS[0]], [inner, COLUMN_ROWS[0]]),
  );
  for (const x of [-8800, 8800]) {
    const stairs = buildStairs({ at: [x, FLOOR_MM, 8000], yaw: 180, width: 1400, rise: CATHEDRAL_GALLERY_MM - FLOOR_MM, turn: "none", material: "darkwood", hasRail: true }, makeId("stairs"), { group: GROUP });
    apply(addStairs(parts.world.nodes, stairs, makeId));
  }
}

function buildDais({ add, makeId }: Parts) {
  const dais: SlabNode = { id: makeId("slab"), kind: "slab", at: [0, CATHEDRAL_DAIS_MM, -14_350], yaw: 0, size: [10_000, CATHEDRAL_DAIS_MM - FLOOR_MM, 4700], material: "slate", holes: [], name: "Вівтарне підвищення", group: GROUP };
  const steps: StairsNode = buildStairs({ at: [0, FLOOR_MM, -11_250], yaw: 180, width: 6000, rise: CATHEDRAL_DAIS_MM - FLOOR_MM, turn: "none", material: "ashlar", hasRail: false }, makeId("stairs"), { group: GROUP });
  add(dais, steps);
}

/// Дах накривають, доки дзвіниці не стоять: інакше найвищими стінами будівлі стали б вони.
function roofHall(parts: Parts) {
  parts.apply(buildRoofOver(parts.world.nodes, GROUP, { shape: "gable", material: "slate", rise: 5500, overhang: 610 }, parts.makeId));
}

const TOWER = { x: 7900, z: 19_300, half: 2000, height: 15_000 };
function buildFront({ add, makeId }: Parts) {
  for (const x of [-TOWER.x, TOWER.x]) {
    const outline: FlatPoint[] = [[x - TOWER.half, TOWER.z - TOWER.half], [x + TOWER.half, TOWER.z - TOWER.half], [x + TOWER.half, TOWER.z + TOWER.half], [x - TOWER.half, TOWER.z + TOWER.half]];
    add(...buildWallChain(outline, true, 0, { height: TOWER.height, thickness: 400, material: "ashlar", trim: "stone" }, makeId, { group: GROUP }).map((wall) =>
      cutOpening(cutOpening(cutOpening(wall, "slit", 0, { sill: 3500 }, makeId), "slit", 0, { sill: 7800 }, makeId), "arch", 0, { width: 1800, height: 2800, sill: 11_200 }, makeId)));
    add({ id: makeId("roof"), kind: "roof", at: [x, TOWER.height, TOWER.z], yaw: 0, size: [4900, 5200, 4900], material: "slate", shape: "hip", name: "Дах дзвіниці", group: GROUP });
  }
  add(...[-1, 1].flatMap((side) => COLUMN_ROWS.map((z): WorldNode => ({ id: makeId("prop"), kind: "prop", model: "fortress-buttress", at: [side * (HALF_WIDTH + 300), 0, z], yaw: -side * 90, scale: 2, group: GROUP }))));
}

const pew = (x: number, z: number, yaw = 0): Thing => ["pew", x, z, yaw, FLOOR_MM];
const PEW_ROWS = [-6000, -3600, -1200, 1200, 3600];
/// Дві лави зсунуті вбік, а сусідні прибрані: у рівних рядах нема де розминутися.
const PEWS: readonly Thing[] = [
  ...PEW_ROWS.flatMap((z) => [-3700, -1800, 1800, 3700].filter((x) => !((z === 1200 && x < 0) || (z === -3600 && x > 0))).map((x) => pew(x, z))),
  pew(-2600, 1300, 24), pew(2800, -3500, -18),
];
const DAIS = CATHEDRAL_DAIS_MM;
const GALLERY = CATHEDRAL_GALLERY_MM;

/// Бійцям є за чим сховатися всюди: лави в наві, гробниці й повалена колона в бічних проходах, скрині стрільців на галереї.
const THINGS: readonly Thing[] = [
  ...PEWS,
  ["altar", 0, -15_300, 180, DAIS], ["candelabra", -1700, -15_400, 0, DAIS], ["candelabra", 1700, -15_400, 0, DAIS], ["statue", -4000, -15_700, 180, DAIS], ["statue", 4000, -15_700, 180, DAIS], ["lectern", -3400, -13_000, 160, DAIS],
  ["banner", -2900, -16_450, 0, DAIS], ["banner", 2900, -16_450, 0, DAIS],
  ["brazier", -5900, -11_600, 0, FLOOR_MM], ["brazier", 5900, -11_600, 0, FLOOR_MM],
  ["statue", -8200, -15_700, 160, FLOOR_MM], ["statue", 8200, -15_700, 200, FLOOR_MM],
  ["sarcophagus", -7000, -2250, 0, FLOOR_MM], ["sarcophagus", -7000, -13_000, 0, FLOOR_MM], ["sarcophagus", 7000, 2250, 0, FLOOR_MM], ["sarcophagus", 7000, -13_000, 0, FLOOR_MM],
  ["ruin-column", 7300, -6600, 35, FLOOR_MM], ["ruin-pile", 8500, -9000, 70, FLOOR_MM], ["stones", -8300, -7600, 20, FLOOR_MM],
  ["font", -2900, 14_200, 0, FLOOR_MM], ["candelabra", -2400, 10_400, 0, FLOOR_MM], ["candelabra", 2400, 10_400, 0, FLOOR_MM],
  ["chandelier", 0, -7200, 0, 5600], ["chandelier", 0, 0, 0, 5600], ["chandelier", 0, 7200, 0, 5600],
  ["bench", -8800, -5000, 90, GALLERY], ["crate", 8800, -3000, 8, GALLERY], ["crate", 8700, -1600, 40, GALLERY], ["barrel", -8900, 14_800, 0, GALLERY], ["arrowBarrel", 8900, 13_800, 0, GALLERY], ["crate", 1600, 13_200, 15, GALLERY],
];

const glow = (at: Vec3Mm, color: number, makeId: MakeId): LightNode => ({ id: makeId("light"), kind: "light", at, yaw: 0, style: "bare", color, power: 45, reach: 11_000, group: GROUP });
function hangLights(makeId: MakeId): WorldNode[] {
  const chain = createBlockMaker(GROUP, makeId);
  const material: WorldMaterial = "iron";
  return [
    ...[-7200, 0, 7200].map((z) => chain([0, 6240, z], [60, 3360, 60], material)),
    ...[-8900, 8900].flatMap((x) => [-6750, 2250, 11_250].map((z) => hangLantern([x, 3600, z], GROUP, makeId))),
    glow([0, 5200, -15_600], 0x8fb0ff, makeId), glow([-8800, 6600, -2250], 0xe59a7a, makeId), glow([8800, 6600, 2250], 0x9bd8a0, makeId),
  ];
}
