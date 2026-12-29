import { buildTerrainWallLines, buildTerrainWalls } from "@/rules/map-terrain-geometry";
import type { TokenPosition } from "@/rules/game-map";
import type { WallLine } from "@/rules/game-walls";
import { makeRandomId, type MakeId } from "../edit/document";
import type { FlatPoint } from "../edit/outline";
import type { WorldNode, WorldSettings } from "../nodes";
import { parseWorldNode } from "../parse";
import { buildCeiling } from "./build-ceiling";
import { buildFloors, type Floors } from "./build-floors";
import { buildGround, findGroundGrid } from "./build-ground";
import { buildLamps, LAMP_LIMIT, type LampPlan } from "./build-lamps";
import { buildObjects, type ObjectPlan } from "./build-objects";
import { buildTorches, type Torches } from "./build-torches";
import { buildPathWalls } from "./build-walls";
import { buildRoomGrid, type RoomGrid } from "./find-rooms";
import { buildTaken, OWN_LAYERS, type MakeRowId } from "./flat-source";
import { findMapSize, placePoint, type MapSize } from "./map-size";
import { buildEntrance } from "./place-entrance";
import { buildFlatSettings } from "./places";
import type { FlatChoice, FlatResult, FlatScene } from "./scene";
import { strewRubble } from "./strew-rubble";
import { listWallSpots } from "./wall-spots";
import { buildWallPaths, measure, type Gap, type WallPath } from "./wall-paths";

const DUSK_HOUR = 19;
const BEFORE_DOOR_MM = 900;
const MOST_NUMBERS = 8;
const MOST_NAMES = 5;
/// За такою річчю смолоскипа на стіні не видно.
const TALL_MM = 1500;
const MAP_PARTS = ["угорі ліворуч", "угорі", "угорі праворуч", "ліворуч", "посередині", "праворуч", "унизу ліворуч", "унизу", "унизу праворуч"];

/// Читає сцену один раз і складає новий світ. null — не вистачає розміру мапи.
export function convertFlatScene(scene: FlatScene, choice: FlatChoice, makeId: MakeId = makeRandomId): FlatResult | null {
  const size = findMapSize(scene.grid, choice.widthFeet, choice.aspect);
  if (!size) return null;
  const rows = new Map<string, string>();
  const track = (layer?: string): MakeRowId => (kind, row = layer) => {
    const id = makeId(kind);
    if (row) rows.set(id, row);
    return id;
  };
  const { paths, tooShort } = buildWallPaths(listLines(scene, choice.aspect).map((line) => ({ line, points: line.points.map((point) => placePoint(point, size)) })));
  const { walls, narrow, crowded } = buildPathWalls(paths, choice.place, { height: choice.height, thickness: choice.thickness, material: choice.material, trim: "none" }, makeId);
  const isInside = choice.place !== "outdoors";
  const segments = paths.flatMap(listSegments);
  const objects = buildObjects(scene.objects, { size, columns: scene.grid?.columns ?? null, highest: isInside ? choice.height : Infinity, walls }, track());
  const rooms = buildRoomGrid(size, segments, listLivedPoints(scene, size, paths, objects.spots));
  const spots = listWallSpots(walls, rooms).filter(({ at }) => objects.findTopAt(at) < TALL_MM);
  const plan = buildLamps(scene.lights, size, { walls, spots, rooms, fires: objects.fires, findTopAt: objects.findTopAt }, track());
  const torches = isInside ? buildTorches(spots, rooms, plan.lit, choice.hasTorches ? LAMP_LIMIT - plan.lamps.length : 0, track(OWN_LAYERS.torch)) : { nodes: [], dark: [], empty: [] };
  const suns = scene.lights.flatMap(({ sun, at }) => (sun ? [placePoint(at, size)] : []));
  const ceiling = isInside && choice.hasCeiling ? buildCeiling(walls, rooms, choice, suns, track(OWN_LAYERS.ceiling)) : { nodes: [], rooms: [] };
  const grid = findGroundGrid(size);
  const floors = buildFloors(scene.terrain, size, grid, track());
  const planned: WorldNode[] = [
    ...buildGround(grid, (x, z) => floors.findPaint(x, z) ?? choice.ground),
    ...floors.nodes,
    ...walls,
    ...(choice.place === "cave" ? strewRubble(walls, rooms, [...listDoors(paths), ...plan.stands.map(({ at }): FlatPoint => [at[0], at[2]]), ...objects.spots], track(OWN_LAYERS.rubble)) : []),
    ...objects.nodes,
    ...plan.lamps,
    ...plan.stands,
    ...torches.nodes,
    ...ceiling.nodes,
    buildEntrance(scene.heroes.map((hero) => placePoint(hero, size)), size, rooms, segments, choice.thickness, objects.isTakenAt),
  ];
  const nodes = planned.filter(parseWorldNode);
  const settings = buildFlatSettings(scene, choice);
  const isGloomy = isSkyDark(settings) || ceiling.rooms.length > 0;
  const isDark = isGloomy && !nodes.some(isLit);
  return {
    world: { settings: { ...settings, underlay: { size: [size.width, size.depth], center: [0, 0], y: 0, shownTo: choice.shownTo } }, nodes },
    size: [size.width, size.depth],
    taken: buildTaken(nodes, rows, scene, size),
    ceilings: ceiling.rooms.map((room) => findRoomiestSpot(rooms.room, room, rooms, size)),
    todos: [...listInDoors(objects), ...(isDark ? ["Жодна лампа не світить, тож у 3D буде темно: додайте світло в редакторі"] : isGloomy ? listDarkPlaces(torches, choice.hasTorches, (key) => findCeilingNumber(key, rooms, ceiling.rooms), (key) => findMapPart(findRoomiestSpot(rooms.key, key, rooms, size))) : [])],
    things: objects.tally,
    leftovers: listLeftovers(scene, { tooShort, narrow, crowded, plan, objects, floors, refused: planned.length - nodes.length }),
  };
}

const isSkyDark = ({ isUnderground, hour }: WorldSettings) => isUnderground || hour >= DUSK_HOUR;
const isLit = (node: WorldNode) => node.kind === "light" && !node.isOff;

/// Стіни, намальовані «Місцевістю», — такі самі стіни; двері на них уже розрізають обвід.
function listLines({ walls, terrain }: FlatScene, aspect: number): WallLine[] {
  const openings = walls.filter(({ kind }) => kind !== "wall").map((line, id) => ({ ...line, id }));
  return [...walls, ...buildTerrainWallLines(buildTerrainWalls(terrain, openings, aspect).chains, aspect)];
}

const listSegments = ({ points, isClosed }: WallPath) => (isClosed ? [...points, points[0]] : points).slice(1).map((to, index) => [points[index], to] as const);

/// Де на мапі хтось є, щось лежить, світить чи проходить у двері, там не суцільна порода.
function listLivedPoints({ lights, heroes, creatures, terrain }: FlatScene, size: MapSize, paths: readonly WallPath[], things: readonly FlatPoint[]): FlatPoint[] {
  const drawn = terrain.flatMap((item) => (item.kind === "room" ? [] : [findMiddle(item.points)]));
  const placed = [...lights.map(({ at }) => at), ...heroes, ...creatures, ...drawn].map((at) => placePoint(at, size));
  return [...placed, ...things, ...listDoors(paths)];
}

const listDoors = (paths: readonly WallPath[]) => paths.flatMap(({ gaps }) => gaps.flatMap(listDoorSides));
const findMiddle = (points: readonly TokenPosition[]): TokenPosition => ({ x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length });

function listDoorSides({ from, to }: Gap): FlatPoint[] {
  const share = BEFORE_DOOR_MM / (measure(from, to) || 1);
  const [x, z] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  return [1, -1].map((side): FlatPoint => [x - (to[1] - from[1]) * share * side, z + (to[0] - from[0]) * share * side]);
}

/// Не прибираємо мовчки: на мапі річ могла стояти в дверях навмисне.
function listInDoors({ inDoors }: ObjectPlan): string[] {
  const rest = inDoors.length - MOST_NAMES;
  return inDoors.length ? [`Предмети стоять у дверях, пройти там не можна: ${inDoors.slice(0, MOST_NAMES).join(", ")}${rest > 0 ? ` і ще ${rest}` : ""}. Посуньте їх у редакторі`] : [];
}

/// Номер із назви стелі; 0 — місце без власної стелі.
const findCeilingNumber = (key: number, { room, key: keys }: RoomGrid, covered: readonly number[]) => covered.indexOf(room.find((number, index) => number > 0 && keys[index] === key) ?? 0) + 1;

/// Де в кімнаті найпросторіше: частка ширини й глибини мапи.
function findRoomiestSpot(ids: readonly number[], wanted: number, { clearance, findCenter }: RoomGrid, { width, depth }: MapSize): TokenPosition {
  const roomiest = ids.reduce((best, id, index) => (id === wanted && (best < 0 || clearance[index] > clearance[best]) ? index : best), -1);
  const [x, z] = findCenter(roomiest);
  return { x: x / width + 0.5, y: z / depth + 0.5 };
}

/// Рядки й стовпці мапи: 0, 1 чи 2.
function findMapPart({ x, y }: TokenPosition): number {
  const findThird = (share: number) => Math.min(2, Math.max(0, Math.floor(share * 3)));
  return findThird(y) * 3 + findThird(x);
}

/// Нічого не загублено: у цих місцях просто бракує світла.
function listDarkPlaces({ dark, empty }: Torches, hasTorches: boolean, findNumber: (key: number) => number, findPart: (key: number) => number): string[] {
  const nameCeilings = (keys: readonly number[]) => {
    const numbers = keys.map(findNumber).filter(Boolean).sort((a, b) => a - b);
    const rest = numbers.length - MOST_NUMBERS;
    return numbers.length ? ` Номери з назв стель: ${numbers.slice(0, MOST_NUMBERS).join(", ")}${rest > 0 ? ` і ще ${rest}` : ""}.` : "";
  };
  /// Без стелі місце не має назви в редакторі, а картинка мапи лежить там на підлозі.
  const nameParts = (keys: readonly number[]) => {
    const parts = keys.filter((key) => !findNumber(key)).map(findPart);
    const named = MAP_PARTS.flatMap((name, part) => {
      const count = parts.filter((other) => other === part).length;
      return count ? [count > 1 ? `${name} (${count})` : name] : [];
    });
    return named.length ? ` На мапі: ${named.join(", ")}.` : "";
  };
  return [
    ...(dark.length ? [`Кімнати без світла: ${dark.length}. Додайте світло в редакторі${hasTorches ? "" : " або створіть сцену ще раз зі смолоскипами"}.${nameCeilings(dark)}${nameParts(dark)}`] : []),
    ...(empty.length ? [`Темні місця без дверей: ${empty.length}. Якщо це кімнати, додайте там світло в редакторі.${nameCeilings(empty)}${nameParts(empty)}`] : []),
  ];
}

type Losses = { tooShort: Record<"walls" | "openings", number>; narrow: number; crowded: number; plan: LampPlan; objects: ObjectPlan; floors: Floors; refused: number };

/// Майстер бачить кожну річ, яка лишилась тільки на мапі, з кількістю.
function listLeftovers(scene: FlatScene, { tooShort, narrow, crowded, plan, objects, floors, refused }: Losses): string[] {
  const countOpenDoors = (lock: WallLine["lock"]) => scene.walls.filter((line) => line.kind === "door" && line.isOpen && line.lock === lock).length;
  const counted: [string, number][] = [
    ["Стіни, коротші за долоню: лишились на мапі", tooShort.walls],
    ["Двері й вікна, коротші за долоню: лишились на мапі", tooShort.openings],
    ["Двері й вікна, завузькі для проходу: на їхньому місці стіна", narrow],
    ["Двері й вікна впритул до сусідніх: не вмістились, на їхньому місці стіна", crowded],
    ["Двері, відчинені й замкнені водночас: у 3D зачинені на засув", countOpenDoors("locked")],
    ["Таємні двері, відчинені на мапі: у 3D зачинені й сховані від гравців", countOpenDoors("secret")],
    ["Частини, які не вміщаються у 3D-світ", refused],
    ["Світильники понад 30", plan.extra],
    ["Сонце: пора доби тепер у налаштуваннях сцени", plan.suns],
    ["Світло конусом: світить на всі боки", plan.cones],
    ["Герої й істоти: виставте їх у 3D", scene.heroes.length + scene.creatures.length],
    ["Плани поверхів", objects.left.floorPlans],
    ["Предмети з інших поверхів мапи", objects.left.otherFloors],
    ["Предмети за краєм мапи: гравці їх не бачили", objects.left.offMap],
    ["Малюнки й написи", scene.drawings],
    ["Намальована місцевість: мазки пензля лишились на мапі", scene.terrain.filter((item) => item.kind === "stroke" && item.look).length],
    ["Намальовані трава, земля й пісок: під картинкою мапи їх не видно", floors.painted],
    ["Намальовані підлоги, яких у 3D немає (вода, сніг, дахи, свої плитки): лишились на мапі", floors.left],
    ["Намальовані стіни, які не закривають огляду: лишились на мапі", scene.terrain.filter((item) => (item.kind === "room" || item.kind === "wall") && item.wall && !item.blocksSight).length],
    ["Поверхи мапи: усе стоїть на землі", scene.floors],
  ];
  return counted.flatMap(([text, count]) => (count ? [`${text} (${count})`] : []));
}
