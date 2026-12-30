import { TERRAIN_THICKNESS, EMPTY_RUNTIME, findHazard, type CutNode, type Hazard, type LadderNode, type TerrainNode, type WaterNode, type WorldNode, type WorldRuntime, type ZoneNode } from "./nodes";
import { COVER, findHollowSpot, listHollowTiles, type OpenHollow } from "./hollow";
import { listPassages, listSlits, type Passage, type Slit } from "./passages";
import { BLOCKS_EFFECT, BLOCKS_MOVE, buildSceneSolids, findHalfX, findTerrainHeight, isTerrainDifficult, RAY_EDGE_MM, type Solid } from "./solids";
import { createRiseSearch, type ThingRise } from "./sight/low-things";
import { listSpiralLane } from "./spiral";
import { rotateFlat, toRadians, type Vec3Mm } from "./units";

const BUCKET_MM = 2000;
export const STEP_UP_MM = 450;
export const SWIM_DEPTH_MM = 1300;
const MAX_WALK_SLOPE = 1.05;

/// Тут уже не встояти: лише лізти.
export const isSteep = ({ slope }: Pick<Surface, "slope">) => slope > MAX_WALK_SLOPE;

export type Body = { radius: number; height: number };
/// Найбільша різниця висот двох сусідніх місць, яку пояснює сам схил між ними.
export const findSlopeAllowance = (flatMm: number, from: Pick<Surface, "slope">, to: Pick<Surface, "slope">) => STEP_UP_MM + flatMm * Math.max(from.slope, to.slope);

/// isDeep — тіло пливе: опори під ногами немає; isWading — води вище колін, але дно під ногами.
export type Surface = { y: number; supportId: string; isDifficult: boolean; isDeep?: true; isWading?: true; hazard?: Hazard; slope: number };
export type RayHit = { supportId: string; point: Vec3Mm; share: number };
type LocalPoint = { x: number; z: number };

export type WorldSpace = {
  listSurfaces: (x: number, z: number) => Surface[];
  findSurfaceNear: (point: Vec3Mm, reach?: number) => Surface | null;
  /// Разом із крутими: на них не стоять, але ними лізуть.
  listAllSurfaces: (x: number, z: number) => Surface[];
  /// Найнижча підлога чи земля стовпчика, хоч би яка крута; -Infinity — безодня всередині світу, Infinity — його край.
  findLowestFloor: (x: number, z: number) => number;
  isBodyClear: (point: Vec3Mm, body: Body) => boolean;
  /// edgeMm — на скільки тіла менші для променя: він буває з точки просто на підлозі чи стіні. Відʼємне — більші: тоді не прослизнути між тілами, що стоять впритул.
  isRayClear: (from: Vec3Mm, to: Vec3Mm, blocks: number, edgeMm?: number, isPassed?: (supportId: string) => boolean) => boolean;
  /// Висота речі, понад яку чи крізь яку видно далі; null — стіна, плита чи земля: вони погляд спиняють завжди.
  findThingRise: (supportId: string) => ThingRise | null;
  /// Перше, у що впирається промінь; findTopLimit ховає від променя зрізані на екрані частини, blocks лишає тільки потрібні перешкоди.
  findRayHit: (from: Vec3Mm, to: Vec3Mm, findTopLimit?: (supportId: string) => number, blocks?: number) => RayHit | null;
  /// Рівень води над точкою, якщо точка у воді.
  findWaterTop: (point: Vec3Mm) => number | null;
  ladders: LadderNode[];
  passages: Passage[];
  /// Лінія ходи гвинтових сходів: клини вужчі за клітинку пошуку.
  lanes: Vec3Mm[];
  slits: Slit[];
  zones: ZoneNode[];
};

export const findNearestSurface = (surfaces: readonly Surface[], y: number, reach = STEP_UP_MM) =>
  surfaces.reduce<Surface | null>((best, surface) => (Math.abs(surface.y - y) <= reach && (!best || Math.abs(surface.y - y) < Math.abs(best.y - y)) ? surface : best), null);

/// Дуга моста чи сходи складені з відрізків: на стику вони дають ту саму опору двічі.
const SEAM_MM = 60;
/// Поворот округлює дріб: точка рівно на стику двох повернутих тіл не має провалитися між ними.
const TURN_ERROR_MM = 0.001;

/// Поворот тіла рахуємо раз: пошук шляху питає ті самі тіла сотні тисяч разів.
type PlacedSolid = Solid & { index: number; cos: number; sin: number; reach: number; lowest: number; highest: number };

/// Більшість тіл кошика далеко: різниця координат відсіює їх без повороту.
const isFarFrom = (solid: PlacedSolid, x: number, z: number, gap: number) => Math.abs(x - solid.at[0]) > solid.reach + gap || Math.abs(z - solid.at[2]) > solid.reach + gap;

function toLocal(solid: PlacedSolid, x: number, z: number): LocalPoint {
  const [dx, dz] = [x - solid.at[0], z - solid.at[2]];
  return { x: dx * solid.cos - dz * solid.sin, z: dz * solid.cos + dx * solid.sin };
}

function interpolate(back: number, front: number, z: number, halfZ: number): number {
  const share = (Math.min(halfZ, Math.max(-halfZ, z)) + halfZ) / (2 * halfZ);
  return back + (front - back) * share;
}

const findTop = (solid: Solid, z: number) => interpolate(solid.topBack, solid.topFront, z, solid.halfZ);
const findBottom = (solid: Solid, z: number) => interpolate(solid.bottomBack, solid.bottomFront, z, solid.halfZ);
const findSlope = (solid: Solid) => Math.abs(solid.topFront - solid.topBack) / (2 * solid.halfZ);

function isOverSolid(solid: Solid, local: LocalPoint): boolean {
  if (solid.isRound) return Math.hypot(local.x, local.z) <= solid.halfX;
  return Math.abs(local.x) <= (solid.halfXFront === undefined ? solid.halfX : findHalfX(solid, local.z)) + TURN_ERROR_MM && Math.abs(local.z) <= solid.halfZ + TURN_ERROR_MM;
}

/// Найближча точка звуженої основи. Основа симетрична, тож досить трьох країв її правої половини.
function findNearestOnTaper(solid: Solid, local: LocalPoint): LocalPoint {
  if (isOverSolid(solid, local)) return local;
  const side = Math.sign(local.x) || 1;
  const point = { x: Math.abs(local.x), z: local.z };
  const corners = [{ x: 0, z: -solid.halfZ }, { x: solid.halfX, z: -solid.halfZ }, { x: solid.halfXFront!, z: solid.halfZ }, { x: 0, z: solid.halfZ }];
  const findGap = (candidate: LocalPoint) => Math.hypot(candidate.x - point.x, candidate.z - point.z);
  const nearest = corners.slice(1).map((end, index) => findNearestOnSegment(corners[index], end, point)).reduce((best, candidate) => (findGap(candidate) < findGap(best) ? candidate : best));
  return { x: nearest.x * side, z: nearest.z };
}

function findNearestOnSegment(from: LocalPoint, to: LocalPoint, point: LocalPoint): LocalPoint {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const length = dx * dx + dz * dz;
  const share = length && Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.z - from.z) * dz) / length));
  return { x: from.x + dx * share, z: from.z + dz * share };
}

function findFootprintDistance(solid: Solid, local: LocalPoint): number {
  if (solid.isRound) return Math.max(0, Math.hypot(local.x, local.z) - solid.halfX);
  const x = Math.max(0, Math.abs(local.x) - solid.halfX);
  const z = Math.max(0, Math.abs(local.z) - solid.halfZ);
  return x && z ? Math.sqrt(x * x + z * z) : x + z;
}

function isInsideBox(node: { at: Vec3Mm; yaw: number; size: Vec3Mm }, x: number, z: number): boolean {
  const reach = (node.size[0] + node.size[2]) / 2;
  if (Math.abs(x - node.at[0]) > reach || Math.abs(z - node.at[2]) > reach) return false;
  const local = rotateFlat(x - node.at[0], z - node.at[2], -node.yaw);
  return Math.abs(local.x) <= node.size[0] / 2 && Math.abs(local.z) <= node.size[2] / 2;
}

export const isInsideVolume = (node: { at: Vec3Mm; yaw: number; size: Vec3Mm }, [x, y, z]: Vec3Mm) =>
  y >= node.at[1] - 100 && y <= node.at[1] + node.size[1] && isInsideBox(node, x, z);

const toBucket = (mm: number) => Math.floor(mm / BUCKET_MM);
const buildBucketKey = (column: number, row: number) => (column + 2048) * 4096 + row + 2048;

function indexSolids(solids: Solid[]) {
  const buckets = new Map<number, PlacedSolid[]>();
  solids.forEach((solid, index) => {
    const reach = solid.isRound ? solid.halfX : Math.hypot(solid.halfX, solid.halfZ);
    const placed = {
      ...solid, index, reach, cos: Math.cos(toRadians(solid.yaw)), sin: Math.sin(toRadians(solid.yaw)),
      lowest: Math.min(solid.bottomBack, solid.bottomFront), highest: Math.max(solid.topBack, solid.topFront),
    };
    for (let column = toBucket(solid.at[0] - reach); column <= toBucket(solid.at[0] + reach); column += 1)
      for (let row = toBucket(solid.at[2] - reach); row <= toBucket(solid.at[2] + reach); row += 1) {
        const key = buildBucketKey(column, row);
        const bucket = buckets.get(key);
        if (bucket) bucket.push(placed);
        else buckets.set(key, [placed]);
      }
  });
  return buckets;
}

/// shortcut: світ — прямокутник довкола всіх підлог і землі, тож внутрішній кут Г-подібного світу теж вважається безоднею; обводити справжній край, коли це завадить на столі.
function findWorldBounds(solids: readonly Solid[], terrains: readonly TerrainNode[]): (x: number, z: number) => boolean {
  const [low, high] = [[Infinity, Infinity], [-Infinity, -Infinity]];
  const include = (axis: 0 | 1, from: number, to: number) => {
    low[axis] = Math.min(low[axis], from);
    high[axis] = Math.max(high[axis], to);
  };
  for (const { isWalkable, isRound, at, yaw, halfX, halfZ } of solids) {
    if (!isWalkable) continue;
    const [cos, sin] = [Math.abs(Math.cos(toRadians(yaw))), Math.abs(Math.sin(toRadians(yaw)))];
    const [reachX, reachZ] = isRound ? [halfX, halfX] : [halfX * cos + halfZ * sin, halfX * sin + halfZ * cos];
    include(0, at[0] - reachX, at[0] + reachX);
    include(1, at[2] - reachZ, at[2] + reachZ);
  }
  for (const { at, cell, columns, rows } of terrains) {
    include(0, at[0], at[0] + columns * cell);
    include(1, at[2], at[2] + rows * cell);
  }
  return (x, z) => x >= low[0] && x <= high[0] && z >= low[1] && z <= high[1];
}

/// Тіла з кошиків, через які справді йде відрізок: діагональний погляд на всю мапу не має перебирати її прямокутник.
function createRaySearch(buckets: ReadonlyMap<number, PlacedSolid[]>, count: number) {
  const seenAt = new Uint32Array(count);
  let ray = 0;
  return (from: Vec3Mm, to: Vec3Mm): PlacedSolid[] => {
    ray += 1;
    const found: PlacedSolid[] = [];
    const [start, end] = from[0] <= to[0] ? [from, to] : [to, from];
    const slope = end[0] - start[0] < 1 ? null : (end[2] - start[2]) / (end[0] - start[0]);
    for (let column = toBucket(start[0]); column <= toBucket(end[0]); column += 1) {
      const left = slope === null ? start[2] : start[2] + (Math.max(start[0], column * BUCKET_MM) - start[0]) * slope;
      const right = slope === null ? end[2] : start[2] + (Math.min(end[0], (column + 1) * BUCKET_MM) - start[0]) * slope;
      for (let row = toBucket(Math.min(left, right) - 1); row <= toBucket(Math.max(left, right) + 1); row += 1)
        for (const solid of buckets.get(buildBucketKey(column, row)) ?? []) {
          if (seenAt[solid.index] === ray) continue;
          seenAt[solid.index] = ray;
          found.push(solid);
        }
    }
    return found;
  };
}

/// Один і той самий простір рахують сервер і клієнт: сервер перевіряє хід, клієнт показує той самий шлях до підтвердження.
export function buildWorldSpace(nodes: readonly WorldNode[], runtime: WorldRuntime = EMPTY_RUNTIME): WorldSpace {
  const solids = buildSceneSolids(nodes, runtime);
  const buckets = indexSolids(solids);
  const listSolidsAlong = createRaySearch(buckets, solids.length);
  const terrains = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const cuts = nodes.filter((node): node is CutNode => node.kind === "cut");
  const waters = nodes.filter((node): node is WaterNode => node.kind === "water" && node.style !== "fall");
  const zones = nodes.filter((node): node is ZoneNode => node.kind === "zone");
  const difficultZones = zones.filter((zone) => zone.use === "difficult");
  const ladders = nodes.filter((node): node is LadderNode => node.kind === "ladder");
  const hollows = listHollowTiles(nodes);
  const groundBox = findGroundBox(terrains);
  /// y — для променя: під горою земля під ним — підлога печери, а не гора над головою.
  const findGround = (x: number, z: number, y?: number): { height: number; terrain: TerrainNode | OpenHollow; isPit?: boolean } | null => {
    const under = hollows.length ? findHollowSpot(hollows, x, z) : null;
    const land = findLand(x, z);
    if (under && (under.cover === COVER.open || (y !== undefined && land && y < land.height - TERRAIN_THICKNESS))) return { height: under.height, terrain: under.hollow };
    return land;
  };
  /// Підлога печери там, де гора лишилась над нею: друга земля того самого стовпчика.
  const findBuried = (x: number, z: number) => {
    const under = hollows.length ? findHollowSpot(hollows, x, z) : null;
    return under?.cover === COVER.roofed ? { height: under.height, terrain: under.hollow } : null;
  };
  const findLand = (x: number, z: number): { height: number; terrain: TerrainNode; isPit?: boolean } | null => {
    for (const terrain of terrains) {
      const height = findTerrainHeight(terrain, x, z);
      if (height === null) continue;
      /// Викопане має дно: на ньому стоять, і крізь стінки ями не видно.
      let bottom: number | null = null;
      for (const cut of cuts) if (height >= cut.at[1] - 50 && height <= cut.at[1] + cut.size[1] && isInsideBox(cut, x, z)) bottom = Math.min(bottom ?? height, cut.at[1]);
      return bottom === null ? { height, terrain } : { height: bottom, terrain, isPit: true };
    }
    return null;
  };

  const findGroundSlope = (terrain: TerrainNode | OpenHollow, x: number, z: number, height: number) => {
    const reach = 200;
    const rise = (dx: number, dz: number) => Math.abs((findTerrainHeight(terrain, x + dx, z + dz) ?? height) - height);
    return Math.hypot(Math.max(rise(reach, 0), rise(-reach, 0)), Math.max(rise(0, reach), rise(0, -reach))) / reach;
  };

  const isInDifficultZone = (x: number, y: number, z: number) => difficultZones.some((zone) => isInsideVolume(zone, [x, y, z]));

  const findWaterOver = (x: number, y: number, z: number) => waters.find((water) => isInsideBox(water, x, z) && y < water.at[1] && y > water.at[1] - water.size[1] - 2000);

  const listGroundSurfaces = (x: number, z: number): Surface[] => [findGround(x, z), findBuried(x, z)].flatMap((ground) => describeGround(ground, x, z));

  const describeGround = (ground: ReturnType<typeof findGround>, x: number, z: number): Surface[] => {
    if (!ground) return [];
    const { height, terrain, isPit } = ground;
    const water = findWaterOver(x, height, z);
    const hazard = water && findHazard(water.style);
    const swimHeight = water ? water.at[1] - SWIM_DEPTH_MM : -Infinity;
    if (water && height < swimHeight) return [{ y: swimHeight, supportId: water.id, isDifficult: true, isDeep: true, ...(hazard && { hazard }), slope: 0 }];
    const isWading = water !== undefined && water.at[1] - height > 500;
    return [{ y: height, supportId: terrain.id, isDifficult: isWading || Boolean(hazard) || isTerrainDifficult(terrain, x, z) || isInDifficultZone(x, height, z), ...(isWading ? { isWading } : {}), ...(hazard && { hazard }), slope: isPit ? 0 : findGroundSlope(terrain, x, z, height) }];
  };

  const listAllSurfaces = (x: number, z: number): Surface[] => {
    const surfaces = listGroundSurfaces(x, z);
    for (const solid of buckets.get(buildBucketKey(toBucket(x), toBucket(z))) ?? []) {
      if (!solid.isWalkable || isFarFrom(solid, x, z, 1)) continue;
      const local = toLocal(solid, x, z);
      if (!isOverSolid(solid, local)) continue;
      const y = findTop(solid, local.z);
      if (surfaces.some((surface) => surface.supportId === solid.supportId && Math.abs(surface.y - y) <= SEAM_MM)) continue;
      const water = findWaterOver(x, y, z);
      const hazard = water && findHazard(water.style);
      surfaces.push({ y, supportId: solid.supportId, isDifficult: Boolean(hazard) || isInDifficultZone(x, y, z), ...(hazard && { hazard }), slope: findSlope(solid) });
    }
    /// Крута скеля при краю моста підлоги не ховає: на ній самій не стоять.
    const isBuried = ({ y }: Surface) => surfaces.some((other) => other.y > y + (isSteep(other) ? SEAM_MM : 0) && other.y <= y + STEP_UP_MM);
    return surfaces.filter((surface) => !isBuried(surface));
  };
  const listSurfaces = (x: number, z: number) => listAllSurfaces(x, z).filter((surface) => !isSteep(surface));

  const findSurfaceNear = ([x, y, z]: Vec3Mm, reach = STEP_UP_MM) => findNearestSurface(listSurfaces(x, z), y, reach);

  const isWithinWorld = findWorldBounds(solids, terrains);
  const findLowestFloor = (x: number, z: number) => {
    const grounds = [...terrains.flatMap((terrain) => findTerrainHeight(terrain, x, z) ?? []), ...(findBuried(x, z) ? [findBuried(x, z)!.height] : []), ...(findLand(x, z)?.isPit ? [findLand(x, z)!.height] : [])];
    const floors = (buckets.get(buildBucketKey(toBucket(x), toBucket(z))) ?? []).flatMap((solid) => {
      const local = toLocal(solid, x, z);
      return solid.isWalkable && isOverSolid(solid, local) ? findTop(solid, local.z) : [];
    });
    const lowest = Math.min(...grounds, ...floors);
    return lowest === Infinity && isWithinWorld(x, z) ? -Infinity : lowest;
  };

  const isBodyStopped = (solid: PlacedSolid, [x, y, z]: Vec3Mm, body: Body) => {
    if (!(solid.blocks & BLOCKS_MOVE)) return false;
    if (solid.highest <= y + STEP_UP_MM || solid.lowest >= y + body.height || isFarFrom(solid, x, z, body.radius + 1)) return false;
    const local = toLocal(solid, x, z);
    const nearest = solid.halfXFront === undefined ? local : findNearestOnTaper(solid, local);
    if ((nearest === local ? findFootprintDistance(solid, local) : Math.hypot(nearest.x - local.x, nearest.z - local.z)) >= body.radius) return false;
    const allowance = STEP_UP_MM + (solid.isWalkable ? body.radius * Math.min(MAX_WALK_SLOPE, findSlope(solid)) : 0);
    return findBottom(solid, nearest.z) < y + body.height && findTop(solid, nearest.z) > y + allowance;
  };

  const isBodyClear = (point: Vec3Mm, body: Body) => {
    const [x, y, z] = point;
    for (let column = toBucket(x - body.radius); column <= toBucket(x + body.radius); column += 1)
      for (let row = toBucket(z - body.radius); row <= toBucket(z + body.radius); row += 1)
        for (const solid of buckets.get(buildBucketKey(column, row)) ?? []) if (isBodyStopped(solid, point, body)) return false;
    return [findGround(x, z), findBuried(x, z)].every((ground) => !ground || ground.height <= y + STEP_UP_MM || ground.height - TERRAIN_THICKNESS >= y + body.height);
  };

  const isRayClear: WorldSpace["isRayClear"] = (from, to, blocks, edgeMm, isPassed) => {
    for (const solid of listSolidsAlong(from, to)) if (solid.blocks & blocks && findSolidEntry(solid, from, to, { edgeMm }) !== null && !isPassed?.(solid.supportId)) return false;
    return findGroundCrossing(from, to, findGround, groundBox) === null;
  };

  const findRayHit: WorldSpace["findRayHit"] = (from, to, findTopLimit = () => Infinity, blocks) => {
    let nearest: { supportId: string; share: number } | null = null;
    for (const solid of listSolidsAlong(from, to)) {
      if (blocks !== undefined && !(solid.blocks & blocks)) continue;
      const share = findSolidEntry(solid, from, to, { topLimit: findTopLimit(solid.supportId) });
      if (share !== null && (!nearest || share < nearest.share)) nearest = { supportId: solid.supportId, share };
    }
    const ground = findGroundCrossing(from, to, findGround, groundBox);
    if (ground && (!nearest || ground.share < nearest.share)) nearest = ground;
    if (!nearest) return null;
    const { supportId, share } = nearest;
    return { supportId, share, point: [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share] };
  };

  const findWaterTop = ([x, y, z]: Vec3Mm) => waters.find((water) => isInsideBox(water, x, z) && y < water.at[1] && y > water.at[1] - water.size[1] - 2000)?.at[1] ?? null;

  return { listSurfaces, listAllSurfaces, findSurfaceNear, findLowestFloor, isBodyClear, isRayClear, findThingRise: createRiseSearch(nodes, solids, { findRayHit, findWaterTop }), findRayHit, findWaterTop, ladders, passages: nodes.flatMap((node) => listPassages(node, runtime)), lanes: nodes.flatMap(listSpiralLane), slits: nodes.flatMap(listSlits).filter(([front, back]) => isRayClear(front, back, BLOCKS_EFFECT)), zones };
}

/// Частка відрізка, на якій промінь входить у тіло.
function findSolidEntry(solid: PlacedSolid, from: Vec3Mm, to: Vec3Mm, { topLimit = Infinity, edgeMm = RAY_EDGE_MM }: { topLimit?: number; edgeMm?: number } = {}): number | null {
  if (Math.max(from[1], to[1]) < solid.lowest || Math.min(from[1], to[1]) > solid.highest) return null;
  const start = toLocal(solid, from[0], from[2]);
  const end = toLocal(solid, to[0], to[2]);
  const inside = solid.isRound ? clipByCircle(start, end, solid.halfX - edgeMm) : clipByBase(solid, start, end, edgeMm);
  if (!inside) return null;
  const gapsAt = (share: number) => {
    const y = from[1] + (to[1] - from[1]) * share;
    const z = start.z + (end.z - start.z) * share;
    return { overBottom: y - findBottom(solid, z) - edgeMm, underTop: Math.min(findTop(solid, z), topLimit) - y - edgeMm };
  };
  const enter = gapsAt(inside[0]);
  const leave = gapsAt(inside[1]);
  const [low, high] = [clipByLine(enter.overBottom, leave.overBottom), clipByLine(enter.underTop, leave.underTop)];
  if (!low || !high || Math.max(low[0], high[0]) > Math.min(low[1], high[1])) return null;
  return inside[0] + (inside[1] - inside[0]) * Math.max(low[0], high[0]);
}

type Span = [from: number, to: number];

/// Частка відрізка, де лінійна величина невідʼємна.
function clipByLine(start: number, end: number): Span | null {
  if (start < 0 && end < 0) return null;
  if (start >= 0 && end >= 0) return [0, 1];
  const zero = start / (start - end);
  return start >= 0 ? [0, zero] : [zero, 1];
}

function clipByRect(start: LocalPoint, end: LocalPoint, halfX: number, halfZ: number): Span | null {
  if (Math.min(start.x, end.x) > halfX || Math.max(start.x, end.x) < -halfX || Math.min(start.z, end.z) > halfZ || Math.max(start.z, end.z) < -halfZ) return null;
  let [enter, leave] = [0, 1];
  for (const [from, to, half] of [[start.x, end.x, halfX], [start.z, end.z, halfZ]]) {
    for (const gap of [clipByLine(half - from, half - to), clipByLine(half + from, half + to)]) {
      if (!gap) return null;
      enter = Math.max(enter, gap[0]);
      leave = Math.min(leave, gap[1]);
    }
  }
  return enter <= leave ? [enter, leave] : null;
}

/// Косі краї лежать на стиках схилів: там основу не звужуємо, інакше промінь прослизне між ними.
function clipByBase(solid: Solid, start: LocalPoint, end: LocalPoint, edgeMm: number): Span | null {
  const inside = clipByRect(start, end, solid.halfX - edgeMm, solid.halfZ - edgeMm);
  if (!inside || solid.halfXFront === undefined) return inside;
  const [startHalf, endHalf] = [findHalfX(solid, start.z) + RAY_EDGE_MM, findHalfX(solid, end.z) + RAY_EDGE_MM];
  const [left, right] = [clipByLine(startHalf + start.x, endHalf + end.x), clipByLine(startHalf - start.x, endHalf - end.x)];
  if (!left || !right) return null;
  const span: Span = [Math.max(inside[0], left[0], right[0]), Math.min(inside[1], left[1], right[1])];
  return span[0] <= span[1] ? span : null;
}

function clipByCircle(start: LocalPoint, end: LocalPoint, radius: number): Span | null {
  const [dx, dz] = [end.x - start.x, end.z - start.z];
  const a = dx * dx + dz * dz;
  const c = start.x * start.x + start.z * start.z - radius * radius;
  if (a < 1) return c <= 0 ? [0, 1] : null;
  const b = 2 * (start.x * dx + start.z * dz);
  const root = b * b - 4 * a * c;
  if (root < 0) return null;
  const [enter, leave] = [Math.max(0, (-b - Math.sqrt(root)) / (2 * a)), Math.min(1, (-b + Math.sqrt(root)) / (2 * a))];
  return enter <= leave ? [enter, leave] : null;
}

const GROUND_RAY_STEP_MM = 250;

type GroundBox = { west: number; east: number; north: number; south: number; top: number };

function findGroundBox(terrains: readonly TerrainNode[]): GroundBox | null {
  if (!terrains.length) return null;
  const box = { west: Infinity, east: -Infinity, north: Infinity, south: -Infinity, top: -Infinity };
  for (const { at, cell, columns, rows, heights } of terrains) {
    box.west = Math.min(box.west, at[0]);
    box.east = Math.max(box.east, at[0] + columns * cell);
    box.north = Math.min(box.north, at[2]);
    box.south = Math.max(box.south, at[2] + rows * cell);
    for (const height of heights) box.top = Math.max(box.top, at[1] + height);
  }
  return { ...box, top: box.top + 2 * RAY_EDGE_MM };
}

/// Частка відрізка над місцевістю й не вище найвищої вершини: поза нею в землю не влучити.
function clipByGround({ west, east, north, south, top }: GroundBox, from: Vec3Mm, to: Vec3Mm): Span | null {
  let [enter, leave] = [0, 1];
  for (const span of [clipByLine(from[0] - west, to[0] - west), clipByLine(east - from[0], east - to[0]), clipByLine(from[2] - north, to[2] - north), clipByLine(south - from[2], south - to[2]), clipByLine(top - from[1], top - to[1])]) {
    if (!span) return null;
    enter = Math.max(enter, span[0]);
    leave = Math.min(leave, span[1]);
  }
  return enter <= leave ? [enter, leave] : null;
}

function findGroundCrossing(from: Vec3Mm, to: Vec3Mm, findGround: (x: number, z: number, y: number) => { height: number; terrain: { id: string } } | null, box: GroundBox | null): { supportId: string; share: number } | null {
  const inside = box && clipByGround(box, from, to);
  if (!inside) return null;
  const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / GROUND_RAY_STEP_MM));
  let before: { gap: number; share: number } | null = null;
  for (let step = Math.max(0, Math.floor(inside[0] * steps) - 1); step <= Math.min(steps, Math.ceil(inside[1] * steps) + 1); step += 1) {
    const share = step / steps;
    const ground = findGround(from[0] + (to[0] - from[0]) * share, from[2] + (to[2] - from[2]) * share, from[1] + (to[1] - from[1]) * share);
    if (!ground) { before = null; continue; }
    const gap = from[1] + (to[1] - from[1]) * share - ground.height;
    if (Math.abs(gap) < RAY_EDGE_MM) continue;
    if (before && before.gap > 0 !== gap > 0) return { supportId: ground.terrain.id, share: before.share + ((share - before.share) * before.gap) / (before.gap - gap) };
    before = { gap, share };
  }
  return null;
}
