import { buildTerrainWallLines, buildTerrainWalls } from "@/rules/map-terrain-geometry";
import type { WallLine } from "@/rules/game-walls";
import { makeRandomId, type MakeId } from "../edit/document";
import type { TerrainNode, WorldNode, WorldSettings } from "../nodes";
import { parseWorldNode } from "../parse";
import { buildTerrainTiles } from "../templates/terrain";
import { buildLamps, type LampPlan } from "./build-lamps";
import { buildPathWalls } from "./build-walls";
import { buildRoomGrid } from "./find-rooms";
import { findMapSize, placePoint, type MapSize } from "./map-size";
import { buildEntrance } from "./place-entrance";
import { buildFlatSettings } from "./places";
import type { FlatChoice, FlatResult, FlatScene } from "./scene";
import { buildWallPaths, type WallPath } from "./wall-paths";

const MARGIN_MM = 6_000;
const TILE_SIDES = [40, 64] as const;
const LARGEST_CELL = 4_000;
const DUSK_HOUR = 19;

/// Читає сцену один раз і складає новий світ. null — не вистачає розміру мапи.
export function convertFlatScene(scene: FlatScene, choice: FlatChoice, makeId: MakeId = makeRandomId): FlatResult | null {
  const size = findMapSize(scene.grid, choice.widthFeet, choice.aspect);
  if (!size) return null;
  const { paths, tooShort } = buildWallPaths(listLines(scene, choice.aspect).map((line) => ({ line, points: line.points.map((point) => placePoint(point, size)) })));
  const { walls, narrow, crowded } = buildPathWalls(paths, choice.place, { height: choice.height, thickness: choice.thickness, material: choice.material, trim: "none" }, makeId);
  const plan = buildLamps(scene.lights, size, makeId);
  const segments = paths.flatMap(listSegments);
  const entrance = buildEntrance(scene.heroes.map((hero) => placePoint(hero, size)), size, buildRoomGrid(size, segments), segments, choice.thickness);
  const planned: WorldNode[] = [...buildGround(size, choice), ...walls, ...plan.lamps, entrance];
  const nodes = planned.filter(parseWorldNode);
  const settings = buildFlatSettings(scene, choice);
  return {
    world: { settings: { ...settings, underlay: { size: [size.width, size.depth], center: [0, 0], y: 0, shownTo: choice.shownTo } }, nodes },
    leftovers: listLeftovers(scene, { isDark: isSkyDark(settings) && !nodes.some(isLit), tooShort, narrow, crowded, plan, refused: planned.length - nodes.length }),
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

/// Рівна земля з запасом довкола мапи: на ній лежить і картинка.
function buildGround({ width, depth }: MapSize, { ground }: FlatChoice): TerrainNode[] {
  const reach = Math.max(width, depth) / 2 + MARGIN_MM;
  const side = TILE_SIDES.find((option) => reach / option <= LARGEST_CELL) ?? TILE_SIDES[1];
  const cell = Math.ceil(reach / side / 50) * 50;
  return buildTerrainTiles({ corner: [-side * cell, 0, -side * cell], tiles: [2, 2], side, cell, findHeight: () => 0, findPaint: () => ground });
}

type Losses = { isDark: boolean; tooShort: Record<"walls" | "openings", number>; narrow: number; crowded: number; plan: LampPlan; refused: number };

/// Майстер бачить кожну річ, яка лишилась тільки на мапі, з кількістю.
function listLeftovers(scene: FlatScene, { isDark, tooShort, narrow, crowded, plan, refused }: Losses): string[] {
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
    ["Герої й істоти: виставте їх у 3D", scene.heroes.length + scene.creatures],
    ["Предмети й картинки на мапі", scene.objects],
    ["Малюнки й написи", scene.drawings],
    ["Намальована місцевість: перейшли лише стіни", scene.terrain.length],
    ["Поверхи мапи: усе стоїть на землі", scene.floors],
  ];
  return [...(isDark ? ["Жодна лампа не світить, тож у 3D буде темно: додайте світло в редакторі"] : []), ...counted.flatMap(([text, count]) => (count ? [`${text} (${count})`] : []))];
}
