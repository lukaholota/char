import { ROOF_MM } from "../hollow";
import type { LightNode, PropNode, TerrainNode, WorldNode } from "../nodes";
import { findNoise } from "../templates/terrain";
import { findFlatDistanceMm, placeLocal, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { findGroundHeight } from "./terrain-brush";

export const CAVE_GLOWS = ["crystals", "mushrooms", "torch", "none"] as const;
export type CaveGlow = (typeof CAVE_GLOWS)[number];
/// Світло самої печери впізнаємо за назвою групи: перейменоване майстром — уже його власне.
export const CAVE_LIGHT_GROUP = "Світло печери";

type Shaft = { rock: readonly TerrainNode[]; carved: readonly TerrainNode[]; nodes: readonly WorldNode[] };
/// at — на підлозі під стіною, yaw — обличчям до неї.
type Niche = { at: Vec3Mm; yaw: number; walls: number; isRoomy: boolean };

const CUT_MM = 1500;
/// Вище вже не підлога печери, а уступ її стіни.
const MOST_FLOOR_MM = 3200;
const TURNS = [0, 45, 90, 135, 180, 225, 270, 315] as const;
const WALL_AWAY_MM = 1900;
const WALL_HIGH_MM = 1800;
const LEVEL_MM = 350;
const FLOOR_MM = 200;
const BESIDE_MM = 900;
/// Стільки вільної підлоги навпроти стіни, щоб кристал не перегородив ходу.
const PASS_MM = 2200;
const GAP_MM = 8000;
const MOST_ROW = 4;
/// Між головними кристалами світять слабкі гриби: пляма від плями, а не рівне світло.
const FILL_GAP_MM = 6200;
const STOREY_MM = 5000;
const TORCH_MM = 1800;
const SEEK_MM = 100;
const PAIR_MM = 1000;

const GLOWS = {
  crystals: { model: "crystalCluster", scale: 0.5, color: 0x7fd8e6, high: 800, out: 450 },
  mushrooms: { model: "mushrooms", scale: 1.3, color: 0xa9dc8c, high: 600, out: 350 },
} as const;
const GLOW = { power: 40, reach: 9000 } as const;
const FAINT_GLOW = { power: 26, reach: 6000 } as const;
/// Велику залу ліплять не рівні плямки, а одне тепле джерело при вході й холодні під дальніми стінами.
const BIG_HALL_MM2 = 80_000_000;
const HALL_FIRE = { power: 240, reach: 22_000 } as const;
const HALL_GLOW = { power: 130, reach: 20_000 } as const;
const HALL_GLOWS = 2;
const HALL_GLOW_SIZE = 2.2;
const WARM_FROM = 0.6;

/// Слабке світло вздовж стін щойно прорізаного: повтор і вже освітлене нового не дістають.
export function lightCave(shaft: Shaft, glow: CaveGlow, group: string, makeId: MakeId, hallMm2 = 0): WorldNode[] {
  if (glow === "none") return [];
  const niches = listNiches(shaft);
  if (glow !== "torch" && hallMm2 >= BIG_HALL_MM2) return lightHall(shaft, niches, glow, group, makeId);
  const lights = shaft.nodes.flatMap((node) => (node.kind === "light" ? [node.at] : []));
  const spread = Math.max(0, ...[0, 2].map((axis) => Math.max(...niches.map(({ at }) => at[axis])) - Math.min(...niches.map(({ at }) => at[axis]))));
  const gap = Math.max(GAP_MM, spread / MOST_ROW);
  const main = pickApart(niches, lights, gap);
  /// Біля яскравішого за кристал світла майстра гриби зайві.
  const bright = shaft.nodes.flatMap((node) => (node.kind === "light" && node.power > GLOW.power ? [node.at] : []));
  const free = niches.filter((niche) => pickApart([niche], bright, GAP_MM).length);
  const faint = glow === "torch" ? [] : pickApart(free, [...lights, ...main.map(({ at }) => at)], FILL_GAP_MM);
  return [...main.flatMap((niche) => buildGlow(niche, glow, shaft.carved, group, makeId)), ...faint.flatMap((niche) => buildGlow(niche, "mushrooms", shaft.carved, group, makeId, FAINT_GLOW))];
}

/// Світло майстра рахується: де вже горить вогонь чи сяє кристал, другого не додаємо.
function lightHall({ rock, carved, nodes }: Shaft, niches: readonly Niche[], glow: "crystals" | "mushrooms", group: string, makeId: MakeId): WorldNode[] {
  const opened = listOpened(rock, carved);
  const middle = [0, 2].map((axis) => opened.reduce((sum, at) => sum + at[axis], 0) / opened.length);
  const findEntryAway = (at: Vec3Mm) => findFlatDistanceMm(at, [middle[0], 0, middle[1]]);
  const [entry] = nodes.filter((node) => node.kind === "zone" && (node.use === "entrance" || node.use === "interior")).map(({ at }) => at).sort((a, b) => findEntryAway(a) - findEntryAway(b));
  const lamps = nodes.filter((node): node is LightNode => node.kind === "light" && opened.some((at) => findFlatDistanceMm(at, node.at) < CUT_MM));
  const fires = lamps.filter(({ color }) => (color & 255) < (color >> 16) * WARM_FROM).map(({ at }) => at);
  const free = pickFree(niches, lamps.map(({ at }) => at));
  const fire = fires.length ? [] : (entry ? free.toSorted((a, b) => findFlatDistanceMm(a.at, entry) - findFlatDistanceMm(b.at, entry)) : free).slice(0, 1);
  const cold: Niche[] = [];
  while (cold.length < HALL_GLOWS) {
    const known = [...lamps, ...fire, ...cold].map(({ at }) => at);
    const findAway = ({ at }: Niche) => Math.min(...known.map((other) => findFlatDistanceMm(at, other)), findEntryAway(at) * 2);
    const [next] = free.filter((niche) => niche.isRoomy && findAway(niche) >= GAP_MM).sort((a, b) => findAway(b) - findAway(a));
    if (!next) break;
    cold.push(next);
  }
  const faint = pickApart(niches, [...lamps, ...fire, ...cold].map(({ at }) => at), FILL_GAP_MM);
  return [
    ...fire.flatMap((niche) => buildGlow(niche, "torch", carved, group, makeId, HALL_FIRE)),
    ...cold.flatMap((niche) => buildGlow(niche, glow, carved, group, makeId, HALL_GLOW, HALL_GLOW_SIZE)),
    ...faint.flatMap((niche) => buildGlow(niche, "mushrooms", carved, group, makeId, FAINT_GLOW)),
  ];
}

const pickFree = (niches: readonly Niche[], taken: readonly Vec3Mm[]) => niches.filter((niche) => pickApart([niche], taken, FILL_GAP_MM).length);

function pickApart(niches: readonly Niche[], taken: readonly Vec3Mm[], gap: number): Niche[] {
  const chosen: Niche[] = [];
  for (const niche of niches) {
    if ([...taken, ...chosen.map(({ at }) => at)].every((at) => findFlatDistanceMm(at, niche.at) >= gap || Math.abs(at[1] - niche.at[1]) > STOREY_MM)) chosen.push(niche);
  }
  return chosen;
}

/// Новий прохід крізь стіну лишив би її кристал чи смолоскип посеред дороги.
export function listStrayLights({ rock, carved, nodes }: Shaft): WorldNode[] {
  const own = nodes.filter((node) => node.group?.startsWith(CAVE_LIGHT_GROUP) && !node.isLocked);
  if (!own.length) return [];
  const opened = listOpened(rock, carved);
  const near = own.filter(({ at }) => opened.some((point) => findFlatDistanceMm(point, at) < CUT_MM));
  return own.filter((node) => near.includes(node) || near.some((other) => node.kind !== other.kind && findFlatDistanceMm(other.at, node.at) < PAIR_MM));
}

/// Хід, прорізаний крізь головне світло зали, не гасить її: світло переходить до найближчої вільної стіни.
export function moveHallLights({ rock, carved }: Shaft, stray: readonly WorldNode[], makeId: MakeId): WorldNode[] {
  const opened = listOpened(rock, carved);
  return stray.flatMap((node) => {
    if (node.kind !== "light" || (node.power !== HALL_FIRE.power && node.power !== HALL_GLOW.power)) return [];
    const isFire = node.style === "torch";
    const glow = isFire ? "torch" : node.color === GLOWS.crystals.color ? "crystals" : "mushrooms";
    const [niche] = listFloor(carved, node.at).filter((at) => opened.every((point) => findFlatDistanceMm(point, at) >= CUT_MM)).flatMap((at) => findNiche(carved, at) ?? [])
      .filter(({ isRoomy }) => isFire || isRoomy).sort((a, b) => findFlatDistanceMm(a.at, node.at) - findFlatDistanceMm(b.at, node.at));
    return niche ? buildGlow(niche, glow, carved, node.group ?? CAVE_LIGHT_GROUP, makeId, isFire ? HALL_FIRE : HALL_GLOW, isFire ? 1 : HALL_GLOW_SIZE) : [];
  });
}

/// Підлога тієї ж зали поруч, а не уступи стін і не поверх нижче.
const listFloor = (land: readonly TerrainNode[], near: Vec3Mm): Vec3Mm[] => land.flatMap((tile) => tile.heights.flatMap((height, corner): Vec3Mm[] => {
  const stride = tile.columns + 1;
  const at: Vec3Mm = [tile.at[0] + (corner % stride) * tile.cell, tile.at[1] + height, tile.at[2] + Math.floor(corner / stride) * tile.cell];
  return Math.abs(at[1] + TORCH_MM / 2 - near[1]) < TORCH_MM && findFlatDistanceMm(at, near) < GAP_MM ? [at] : [];
}));

function listOpened(rock: readonly TerrainNode[], carved: readonly TerrainNode[], depth = CUT_MM): Vec3Mm[] {
  return carved.flatMap((tile, index) => (tile === rock[index] ? [] : tile.heights.flatMap((height, corner): Vec3Mm[] => {
    const stride = tile.columns + 1;
    return rock[index].heights[corner] - height < depth ? [] : [[tile.at[0] + (corner % stride) * tile.cell, tile.at[1] + height, tile.at[2] + Math.floor(corner / stride) * tile.cell]];
  })));
}

/// Спершу гроти й закутки: там стіна з багатьох боків. Лише під склепінням: кристал під небом фарбує камінь, наче воду.
function listNiches({ rock, carved }: Shaft): Niche[] {
  return listOpened(rock, carved, ROOF_MM).filter(([, y]) => y < MOST_FLOOR_MM).flatMap((at) => findNiche(carved, at) ?? [])
    .sort((a, b) => b.walls - a.walls || findNoise(b.at[0], b.at[2], 900) - findNoise(a.at[0], a.at[2], 900));
}

function findNiche(land: readonly TerrainNode[], at: Vec3Mm): Niche | null {
  const findRise = (turn: number, away: number) => {
    const [x, , z] = placeLocal(at, turn, [0, 0, away]);
    return (findGroundHeight(land, x, z) ?? Infinity) - at[1];
  };
  const walls = TURNS.map((turn) => ({ turn, rise: findRise(turn, WALL_AWAY_MM) })).filter(({ rise }) => rise > WALL_HIGH_MM && rise < Infinity);
  if (!walls.length) return null;
  const { turn } = walls.reduce((best, wall) => (wall.rise > best.rise ? wall : best));
  if (Math.abs(findRise(turn + 180, BESIDE_MM)) > FLOOR_MM) return null;
  return { at, yaw: turn, walls: walls.length, isRoomy: Math.abs(findRise(turn + 180, PASS_MM)) <= LEVEL_MM };
}

function buildGlow({ at, yaw, isRoomy }: Niche, glow: Exclude<CaveGlow, "none">, land: readonly TerrainNode[], group: string, makeId: MakeId, power: Pick<LightNode, "power" | "reach"> = GLOW, size = 1): WorldNode[] {
  const findSpot = (away: number, high: number) => placeLocal(at, yaw, [0, high, away]).map(Math.round) as unknown as Vec3Mm;
  /// Скільки ще йти до стіни, поки земля не підніметься на rise.
  const findWall = (rise: number) => {
    let away = 0;
    while (away < WALL_AWAY_MM && (findGroundHeight(land, ...pickFlat(findSpot(away + SEEK_MM, 0))) ?? Infinity) - at[1] < rise) away += SEEK_MM;
    return away;
  };
  const light: Omit<LightNode, "at" | "style" | "color"> = { id: makeId("light"), kind: "light", yaw, ...power, group };
  if (glow === "torch") return [{ ...light, style: "torch", color: 0xffa35c, at: findSpot(findWall(TORCH_MM - 500), TORCH_MM) }];
  const { model, color } = GLOWS[glow];
  const [scale, high, out] = [GLOWS[glow].scale, GLOWS[glow].high, GLOWS[glow].out].map((value) => Math.round(value * size * 100) / 100);
  const foot = findWall(LEVEL_MM);
  if (glow === "crystals" && !isRoomy) {
    const [x, y, z] = findSpot(foot, 0);
    return [{ ...light, style: "crystal", color, at: [x, Math.round(findGroundHeight(land, x, z) ?? y) + 150, z] }];
  }
  const prop: PropNode = { id: makeId("prop"), kind: "prop", model, at: findSpot(foot, 0), yaw, scale, group };
  return [prop, { ...light, style: "bare", color, at: findSpot(foot - out, high) }];
}

const pickFlat = ([x, , z]: Vec3Mm): [number, number] => [x, z];
