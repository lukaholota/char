import type { LightNode, PropNode, WallNode, WorldNode } from "../nodes";
import { buildPropLight } from "../prop-lights";
import { findFlatDistanceMm, placeLocal, rotateFlat, roundVec, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { findNodeBox, type NodeBox } from "./node-box";
import { createDice } from "./scatter";
import { cleanYaw } from "./transform";
import { VIGNETTES, type Vignette, type VignettePart } from "./vignette-sets";
import { buildVignette } from "./vignettes";

export const HALL = "hall";
export type HallTrouble = { short: string; advice: string };
/// findHook — точка підвісу під балкою чи стелею над цим місцем; назви груп дає редактор, щоб вони не збіглися з наявними.
export type HallPlan = { at: Vec3Mm; seed: number; level?: string; nameGroup: (name: string) => string; findHook: (at: Vec3Mm) => Vec3Mm | null };
export type Hall = { nodes: WorldNode[]; covers: (at: Vec3Mm) => boolean };

const NO_ROOM: HallTrouble = { short: "Тут немає кімнати", advice: "Натисніть на підлогу між стінами, що замикаються." };
const TOO_TIGHT: HallTrouble = { short: "Тісно для столу", advice: "Приберіть зайве або візьміть більшу кімнату: між меблями лишається прохід 5 фт." };
const IS_FULL: HallTrouble = { short: "Зала вже повна", advice: "Ще один стіл поставить сценка «Накритий стіл»." };

/// Стільки вільно між меблями й перед дверима; під стіною досить, щоб протиснутися одному.
export const PASSAGE_MM = 1500;
export const WALL_GAP_MM = 900;
type Gaps = { passage: number; wall: number };
const WIDE: Gaps = { passage: PASSAGE_MM, wall: WALL_GAP_MM };
/// Другий стіл важливіший за обхід попід стіною, але прохід між гуртами лишається.
const CLOSE: Gaps = { passage: PASSAGE_MM, wall: 350 };
/// У кімнатці під один стіл проходять боком.
const SNUG: Gaps = { passage: 700, wall: 350 };
const [CELL_MM, MOST_CELLS, STEP_MM] = [250, 8000, 500];
const [TABLE_AREA_M2, PAIR_FROM_M2, MOST_TABLES, SPREAD_MM, STRAY_MM] = [34, 40, 6, 5000, 900];
/// Від лави до килима перед вогнищем.
const RUG_GAP_MM = 600;
const [UNDERFOOT_MM, REACH_UP_MM, FLAT_MM] = [400, 1300, 150];
const [LIT_MM, STOREY_MM, ATTEMPTS] = [3000, 3500, 40];
/// Різні столи: коли один склад не стає, стає інший.
const TABLE_KINDS = VIGNETTES.setTable.variants.length;
const HOOK_TRIES = [[0, 0], [600, 0], [-600, 0], [0, 600], [0, -600]] as const;
/// Слабший за ліхтар із панелі: головним у залі лишається вогнище, а кути темніші.
const LAMP = { style: "lantern", color: 0xffb765, power: 26, reach: 5500 } as const;

const put = (model: VignettePart["model"], x: number, z: number, yaw = 180, above = 0): VignettePart => ({ model, at: [x, z], yaw, ...(above && { above }) });
const BAR_FROM_M2 = 70;
const buildCorner = (name: string, parts: readonly VignettePart[]): Vignette => ({ name, place: "indoor", variants: [{ parts }] });
/// Осі кутка: стіна на z = 0, зала — у бік +z.
const HEARTH = buildCorner("Вогнище", [put("hearth", 0, 470), put("firewood", 1950, 320), put("rug", 0, 2150), put("armchair", -950, 2350, 335), put("armchair", 950, 2350, 25)]);
/// Коли з кріслами й килимом другому столові тісно, лишається саме вогнище.
const SMALL_HEARTH = buildCorner("Вогнище", HEARTH.variants[0].parts.slice(0, 2));
const BAR = buildCorner("Шинквас", [put("kegRack", -850, 450), put("cupboard", 750, 290), put("counter", 0, 2250), put("tankards", -600, 2250, 160, 1080), put("bottles", 700, 2250, 200, 1080), put("stool", -700, 2950), put("stool", 100, 3000), put("stool", 850, 2950)]);
const CORNERS: readonly { corner: Vignette; has: readonly string[]; fromM2: number }[] = [{ corner: HEARTH, has: ["hearth", "campfire"], fromM2: 40 }, { corner: BAR, has: ["counter"], fromM2: BAR_FROM_M2 }];
const LAMP_ON_TABLE = put("candlestick", 700, 0, 0, 784);

/// taken — усе, що обминають: меблі, прорізи в підлозі й двері.
type Room = { cells: Vec3Mm[]; has: (at: Vec3Mm) => boolean; walls: WallNode[]; wallBoxes: NodeBox[]; taken: NodeBox[]; rugs: NodeBox[]; areaM2: number };
type Group = { parts: NodeBox[]; rugs: NodeBox[]; nodes: WorldNode[] };
type Corner = { corner: Vignette; at: Vec3Mm; yaw: number } & Omit<Group, "nodes">;
type Seat = { seed: number; yaw: number; at: Vec3Mm; parts: NodeBox[] };
type Layout = { corners: Corner[]; seats: Seat[] };

/// Велика зала без вогнища й шинквасу отримує їх під стінами, будь-яка — столи із сидіннями. Наявні меблі лишаються, де стояли.
export function furnishHall(nodes: readonly WorldNode[], plan: HallPlan, makeId: MakeId): Hall | HallTrouble {
  const room = findRoom(nodes, plan.at);
  if (!room) return NO_ROOM;
  const models = nodes.flatMap((node) => (node.kind === "prop" && Math.abs(node.at[1] - plan.at[1]) < UNDERFOOT_MM && room.has(node.at) ? [node.model] : []));
  const wanted = Math.min(Math.max(Math.round(room.areaM2 / TABLE_AREA_M2), findLeastTables(room)), MOST_TABLES);
  const present = models.filter((model) => model === "table" || model === "roundTable").length;
  const missing = CORNERS.filter(({ has, fromM2 }) => room.areaM2 >= fromM2 && !models.some((model) => has.includes(model))).map(({ corner }) => corner);
  const { corners, seats } = arrange(nodes, room, missing, wanted - present, plan);
  if (!corners.length && !seats.length) return present >= wanted ? IS_FULL : TOO_TIGHT;
  const added = corners.flatMap(({ corner, at, yaw }) => buildGroup(nodes, corner, 0, at, yaw, plan, plan.nameGroup(corner.name), makeId, true).nodes);
  added.push(...setTables([...nodes, ...added], seats, plan, makeId));
  return { nodes: added, covers: (at) => Math.abs(at[1] - plan.at[1]) < FLAT_MM && room.has(at) };
}

const findLeastTables = ({ areaM2 }: Room) => (areaM2 < PAIR_FROM_M2 ? 1 : 2);

/// Столи важливіші за шинквас і вогнище: куток, що не лишає їм місця, не ставимо.
function arrange(nodes: readonly WorldNode[], room: Room, missing: readonly Vignette[], tables: number, plan: HallPlan): Layout {
  const least = Math.min(tables, findLeastTables(room));
  let best: Layout | null = null;
  const smaller = missing.includes(HEARTH) ? [[HEARTH], [SMALL_HEARTH]] : [];
  for (const corners of [missing, ...smaller, []]) {
    if (best && best.seats.length >= least) break;
    const next = arrangeWith(nodes, room, corners, tables, plan);
    if (!best || next.seats.length > best.seats.length) best = next;
  }
  return best ?? { corners: [], seats: [] };
}

function arrangeWith(nodes: readonly WorldNode[], room: Room, wanted: readonly Vignette[], tables: number, plan: HallPlan): Layout {
  const corners: Corner[] = [];
  const findTaken = (): Room => ({ ...room, taken: [...room.taken, ...corners.flatMap(({ parts }) => parts)], rugs: corners.flatMap(({ rugs }) => rugs) });
  for (const corner of wanted) corners.push(...(placeCorner(nodes, findTaken(), corner, plan) ?? []));
  const least = Math.min(tables, findLeastTables(room));
  let seats: Seat[] = [];
  for (const gaps of room.areaM2 < TABLE_AREA_M2 ? [WIDE, SNUG] : [WIDE, CLOSE]) {
    const next = seats.length < least ? seatTables(nodes, findTaken(), tables, plan, gaps) : [];
    if (next.length > seats.length) seats = next;
  }
  return { corners, seats };
}

/// Заливка підлоги від точки до стін: отвір у стіні теж межа. Клітини прибиті до світу, тож з будь-якого місця кімнати план той самий.
function findRoom(nodes: readonly WorldNode[], at: Vec3Mm): Room | null {
  const floor = at[1];
  const walls = nodes.filter((node): node is WallNode => node.kind === "wall").filter(({ at: [, y], size }) => y < floor + REACH_UP_MM && y + size[1] > floor + REACH_UP_MM);
  const isWalls = walls.map(buildInside);
  const key = (column: number, row: number) => `${column}:${row}`;
  const seen = new Set<string>();
  const queue = [[Math.round(at[0] / CELL_MM), Math.round(at[2] / CELL_MM)]];
  const cells: Vec3Mm[] = [];
  for (let next = queue.pop(); next; next = queue.pop()) {
    const [column, row] = next;
    const [x, z] = [column * CELL_MM, row * CELL_MM];
    if (seen.has(key(column, row)) || isWalls.some((isInside) => isInside(x, z))) continue;
    if (cells.length >= MOST_CELLS) return null;
    seen.add(key(column, row));
    cells.push([x, floor, z]);
    queue.push([column + 1, row], [column - 1, row], [column, row + 1], [column, row - 1]);
  }
  if (!cells.length) return null;
  const doors = walls.flatMap((wall) => wall.openings.filter(({ kind }) => kind !== "window").map(({ at: along, width }): NodeBox => ({ center: placeLocal(wall.at, wall.yaw, [along, 0, 0]), size: [width, 0, wall.size[2]], yaw: wall.yaw })));
  return {
    cells: cells.sort((a, b) => a[0] - b[0] || a[2] - b[2]), walls, wallBoxes: walls.map(findNodeBox),
    has: ([x, , z]) => seen.has(key(Math.round(x / CELL_MM), Math.round(z / CELL_MM))),
    taken: [...listStanding(nodes, floor), ...listGaps(nodes, floor), ...doors], rugs: [],
    areaM2: (cells.length * CELL_MM ** 2) / 1e6,
  };
}

/// Стіна тонша за клітину все одно не пропускає заливку.
function buildInside({ at, yaw, size }: WallNode) {
  const { x: cos, z: sin } = rotateFlat(1, 0, yaw);
  const [halfX, halfZ] = [size[0] / 2 + CELL_MM / 2, Math.max(size[2] / 2, CELL_MM * 0.71)];
  return (x: number, z: number) => Math.abs((x - at[0]) * cos + (z - at[2]) * sin) <= halfX && Math.abs((z - at[2]) * cos - (x - at[0]) * sin) <= halfZ;
}

const STANDING = new Set<WorldNode["kind"]>(["prop", "stairs", "ladder", "block", "asset"]);
/// Те, що стоїть на цій підлозі й заважає пройти: килим і полиця на стіні не заважають.
const listStanding = (nodes: readonly WorldNode[], floor: number): NodeBox[] =>
  nodes.filter(({ kind }) => STANDING.has(kind)).map(findNodeBox).filter(({ center, size }) => {
    const bottom = center[1] - size[1] / 2;
    return size[1] > FLAT_MM && bottom < floor + UNDERFOOT_MM && bottom + size[1] > floor + FLAT_MM;
  });

const listGaps = (nodes: readonly WorldNode[], floor: number): NodeBox[] => nodes.flatMap((node) => {
  if ((node.kind !== "hatch" && node.kind !== "slab") || Math.abs(node.at[1] - floor) > UNDERFOOT_MM) return [];
  return node.kind === "hatch" ? [findNodeBox(node)] : node.holes.map((hole): NodeBox => ({ center: placeLocal(node.at, node.yaw, [hole.x, 0, hole.z]), size: [hole.w, 0, hole.d], yaw: node.yaw }));
});

/// Вздовж стіни, де за спиною немає отворів; що далі від дверей та іншого кутка, то краще.
function placeCorner(nodes: readonly WorldNode[], room: Room, corner: Vignette, plan: HallPlan): Corner[] | null {
  const build = (at: Vec3Mm, yaw: number) => buildGroup(nodes, corner, 0, at, yaw, plan, "", () => "", true);
  const half = Math.max(...build([0, plan.at[1], 0], 0).parts.map(({ center, size }) => Math.abs(center[0]) + size[0] / 2));
  const marks = room.taken.map(({ center }) => center);
  const findRoomy = (at: Vec3Mm) => Math.min(1e6, ...marks.map((mark) => findFlatDistanceMm(mark, at)));
  const spots = room.walls.flatMap((wall) => [0, 180].flatMap((turn) => {
    const steps = Math.floor((wall.size[0] / 2 - half) / STEP_MM);
    return Array.from({ length: Math.max(0, steps * 2 + 1) }, (_, order) => (order - steps) * STEP_MM)
      .filter((along) => wall.openings.every(({ at, width }) => Math.abs(at - along) >= half + width / 2))
      .map((along) => {
        const [x, , z] = placeLocal(wall.at, wall.yaw, [along, 0, (turn ? -1 : 1) * (wall.size[2] / 2)]);
        return { at: roundVec([x, plan.at[1], z]), yaw: cleanYaw(wall.yaw + turn), wall };
      });
  }));
  const spot = spots.sort((a, b) => findRoomy(b.at) - findRoomy(a.at)).find(({ at, yaw, wall }) =>
    isFree(room, build(at, yaw).parts, room.walls.filter((other) => other !== wall).map(findNodeBox), { passage: PASSAGE_MM, wall: 0 }));
  if (!spot) return null;
  const { parts, rugs } = build(spot.at, spot.yaw);
  return [{ corner, at: spot.at, yaw: spot.yaw, parts, rugs }];
}

/// Столи рівно за стінами, кожен зі своїм слабким вогником.
function setTables(nodes: readonly WorldNode[], seats: readonly Seat[], plan: HallPlan, makeId: MakeId): WorldNode[] {
  const lights = nodes.filter((node): node is LightNode => node.kind === "light" && Math.abs(node.at[1] - plan.at[1]) < STOREY_MM).map(({ at }) => at);
  return seats.flatMap(({ seed, yaw, at }) => {
    const group = buildGroup(nodes, VIGNETTES.setTable, seed, at, yaw, plan, plan.nameGroup("Стіл"), makeId).nodes;
    const isLit = group.some(({ kind }) => kind === "light") || lights.some((light) => findFlatDistanceMm(light, at) < LIT_MM);
    lights.push(at);
    return isLit ? group : [...group, ...buildLamp(group, at, plan, makeId)];
  });
}

/// Перший стіл посеред зали не лишає місця решті, тож із кількох спроб береться та, де столів більше: спершу просторо, далі як випаде.
function seatTables(nodes: readonly WorldNode[], room: Room, count: number, plan: HallPlan, gaps: Gaps): Seat[] {
  if (count <= 0) return [];
  const roll = createDice(plan.seed * 7919 + 31);
  const choices = listSeats(nodes, room, plan, gaps);
  let best: Seat[] = [];
  for (let attempt = 0; attempt < ATTEMPTS && best.length < count; attempt += 1) {
    const seats: Seat[] = [];
    const findAway = (at: Vec3Mm) => (attempt ? 0 : Math.min(SPREAD_MM, ...seats.map((seat) => findFlatDistanceMm(seat.at, at))));
    for (let order = 0; order < count; order += 1) {
      const isOwn = ({ seed }: Seat) => (seed - plan.seed) % TABLE_KINDS === order % TABLE_KINDS;
      const seat = choices.map((next) => ({ next, score: (isOwn(next) ? SPREAD_MM * 2 : 0) + findAway(next.at) + roll() * STRAY_MM })).sort((a, b) => b.score - a.score)
        .find(({ next }) => seats.every((other) => isApart(next.parts, other.parts, gaps.passage)));
      if (seat) seats.push(seat.next);
    }
    if (seats.length > best.length) best = seats;
  }
  return best;
}

function listSeats(nodes: readonly WorldNode[], room: Room, plan: HallPlan, gaps: Gaps): Seat[] {
  const longest = room.walls.reduce((held, wall) => (wall.size[0] > held.size[0] ? wall : held));
  const spots = room.cells.filter(([x, , z]) => x % STEP_MM === 0 && z % STEP_MM === 0);
  return Array.from({ length: TABLE_KINDS }, (_, kind) => plan.seed + kind).flatMap((seed) => [0, 90].flatMap((turn) => {
    const yaw = cleanYaw(longest.yaw + turn);
    const { parts } = buildGroup(nodes, VIGNETTES.setTable, seed, [0, plan.at[1], 0], yaw, plan, "", () => "");
    return spots.map(([x, y, z]): Seat => ({ seed, yaw, at: [x, y, z], parts: parts.map((part) => ({ ...part, center: [part.center[0] + x, part.center[1], part.center[2] + z] })) }))
      .filter((seat) => isFree(room, seat.parts, room.wallBoxes, gaps));
  }));
}

function buildGroup(nodes: readonly WorldNode[], vignette: Vignette, seed: number, at: Vec3Mm, yaw: number, { level }: HallPlan, group: string, makeId: MakeId, isExact?: true): Group {
  const built = buildVignette({ vignette, seed, at, yaw, nodes: nodes.filter(({ kind }) => kind === "slab" || kind === "terrain"), marks: { group, ...(level && { level }) }, isExact }, makeId);
  return { nodes: built, parts: listStanding(built, at[1]), rugs: built.filter((node) => node.kind === "prop" && node.model === "rug").map(findNodeBox) };
}

/// Під балкою — підвісний ліхтар, без неї — свічка на столі.
function buildLamp(group: readonly WorldNode[], [x, floor, z]: Vec3Mm, { findHook }: HallPlan, makeId: MakeId): WorldNode[] {
  const table = group.find((node): node is PropNode => node.kind === "prop" && node.model === "table");
  if (!table) return [];
  const marks = { ...(table.group && { group: table.group }), ...(table.level && { level: table.level }) };
  for (const [shiftX, shiftZ] of HOOK_TRIES) {
    const hook = findHook([x + shiftX, floor, z + shiftZ]);
    if (hook) return [{ id: makeId("light"), kind: "light", at: hook, yaw: 0, ...LAMP, ...marks }];
  }
  const { model, at: [along, across], yaw, above = 0 } = LAMP_ON_TABLE;
  const candle: PropNode = { id: makeId("prop"), kind: "prop", model, at: roundVec(placeLocal(table.at, table.yaw, [along * table.scale, above * table.scale, across])), yaw, scale: 1, ...marks };
  const light = buildPropLight(candle, makeId("light"));
  return light ? [candle, light] : [candle];
}

const isFree = (room: Room, parts: readonly NodeBox[], walls: readonly NodeBox[], { passage, wall }: Gaps) =>
  parts.every(({ center }) => room.has(center)) && isApart(parts, walls, wall) && isApart(parts, room.taken, passage) && isApart(parts, room.rugs, RUG_GAP_MM);

const isApart = (parts: readonly NodeBox[], others: readonly NodeBox[], gap: number) => parts.every((part) => others.every((other) => {
  const reach = (Math.hypot(part.size[0], part.size[2]) + Math.hypot(other.size[0], other.size[2])) / 2;
  return findFlatDistanceMm(part.center, other.center) >= reach + gap || findGap(part, other) >= gap;
}));

/// Найбільший просвіт між двома повернутими коробками вздовж їхніх осей; менше нуля — перетинаються.
export function findGap(a: NodeBox, b: NodeBox): number {
  const [x, z] = [b.center[0] - a.center[0], b.center[2] - a.center[2]];
  return Math.max(...[a.yaw, a.yaw + 90, b.yaw, b.yaw + 90].map((yaw) => {
    const axis = rotateFlat(1, 0, yaw);
    return Math.abs(x * axis.x + z * axis.z) - measureReach(a, axis) - measureReach(b, axis);
  }));
}

function measureReach({ size, yaw }: NodeBox, axis: { x: number; z: number }): number {
  const [along, across] = [rotateFlat(1, 0, yaw), rotateFlat(0, 1, yaw)];
  return (Math.abs(along.x * axis.x + along.z * axis.z) * size[0] + Math.abs(across.x * axis.x + across.z * axis.z) * size[2]) / 2;
}
