import type { LadderNode } from "../nodes";
import { listAxisPoints } from "../passages";
import { BLOCKS_MOVE } from "../solids";
import { findSlopeAllowance, isSteep, STEP_UP_MM, type Body, type Surface, type WorldSpace } from "../space";
import { findDistanceMm, findFlatDistanceMm, placeLocal, type Vec3Mm } from "../units";
import { finishSteps, type Steps } from "./steps";

export const GRID_MM = 250;
const LADDER_REACH_MM = 900;
const CHUNK_BITS = 5;
const CHUNK_SIDE = 1 << CHUNK_BITS;
const PATCH_SIDE = 4;
const CLIMB_STEP_MM = 400;
const WALL_REACH_MM = 350;
const GRIP_MM = 60;
const GOAL_REACH_MM = 260;
/// Скісний крок сіткою. До місця на осі отвору далі не ступають: між сусідніми клітинками вмістилася б стіна.
const AXIS_REACH_MM = 360;

/// steps — сусіди пішки, climbs — драбини, walls — стіни й круті схили, якими можна лізти: ahead видно з самого місця, back — звідки лізуть сюди. visits — позначки пошуків, що йдуть зараз, кожному своя: писати в саме місце втричі дешевше за Map на кожен крок. walkRegion, climbRegion — номер області, звідки нема виходу; 0 — ще не обходили.
export type Place = {
  at: Vec3Mm; supportId: string; isDifficult: boolean; isDeep?: true; isWading?: true; slope: number; steps: Place[] | null; climbs: Climb[]; walls: Climb[] | null; ahead: Climb[] | null; back: Climb[];
  visits: (Visit | undefined)[] | null; walkRegion: number; climbRegion: number;
};
/// Як пошук дістався місця.
export type Visit = { place: Place; cost: number; crowd: number; from: Visit | null; climb: Climb | null };
/// via — точки, які тіло проходить дорогою: лазіння йде вгору вздовж стіни, а не навскоси крізь неї.
/// isSlope — крок крутим схилом: він короткий, тож його спрямляють і міряють, як ходу.
export type Climb = { to: Place; lengthMm: number; via?: Vec3Mm[]; isSlope?: true };
/// listAround — усі місця, з яких буває останній крок до мети; findFinish каже, чи справді він є. feelWalls обмацує стіни навколо ще не обмацаного місця з перепочинками: одне місце коштує тисяч примірок. isTwoWay — кожним переходом можна й вернутися, тож замкнене зсередини замкнене й ззовні.
export type WalkGraph = {
  listSteps: (place: Place) => Place[]; listClimbs: (place: Place, canClimbWalls: boolean) => readonly Climb[]; listAround: (goal: Place) => Place[];
  findFinish: (from: Place, goal: Place) => Finish | null; feelWalls: (place: Place) => Steps<Climb[]>; isTwoWay: boolean; busySlots: Set<number>;
};
type Finish = { climb: Climb | null };
type FindSlopeClimb = (from: Place, to: Place) => Climb | null;
type ListAhead = (place: Place) => Climb[];
type ListPlaces = (column: number, row: number) => Place[];

const toCell = (mm: number) => Math.round(mm / GRID_MM);
const toCellKey = (column: number, row: number) => (column + 16_384) * 32_768 + row + 16_384;
export const isStepGentle = (from: Vec3Mm, y: number) => Math.abs(y - from[1]) <= STEP_UP_MM;

const NO_CLIMBS: Climb[] = [];
const NO_POINTS: Vec3Mm[] = [];
const EMPTY: never[] = [];
/// Місць у світі понад сто тисяч, а filter і розгортання лишають у списку запас на 17 комірок: копія точно за розміром удвічі легша, порожній список один на всіх.
const packList = <Item>(list: Item[]): Item[] => (list.length ? list.slice() : EMPTY);

export const toPlace = (x: number, z: number, surface: Surface): Place => ({
  at: [x, surface.y, z], supportId: surface.supportId, isDifficult: surface.isDifficult, isDeep: surface.isDeep, isWading: surface.isWading, slope: surface.slope, steps: null, climbs: NO_CLIMBS, walls: null, ahead: null, back: NO_CLIMBS, visits: null, walkRegion: 0, climbRegion: 0,
});

/// Простір незмінний, тож місця для тіла певного розміру та переходи між ними рахуються раз і живуть разом із ним.
const graphsBySpace = new WeakMap<WorldSpace, Map<string, WalkGraph>>();

export function findWalkGraph(space: WorldSpace, body: Body): WalkGraph {
  const graphs = graphsBySpace.get(space) ?? new Map<string, WalkGraph>();
  graphsBySpace.set(space, graphs);
  const key = `${body.radius}:${body.height}`;
  const graph = graphs.get(key) ?? buildWalkGraph(space, body);
  graphs.set(key, graph);
  return graph;
}

function buildWalkGraph(space: WorldSpace, body: Body): WalkGraph {
  const findSlopeClimb: FindSlopeClimb = (from, to) => (canClimbSlope(space, body, from, to) ? { to, lengthMm: findDistanceMm(from.at, to.at), isSlope: true } : null);
  const { listPlaces, listAnyPlaces, axisPlaces } = rememberPlaces(space, body);
  const ladders = space.ladders.map((ladder) => ({ ladder, bottom: findLadderExits(space, body, ladder, false), top: findLadderExits(space, body, ladder, true) }));
  const listSteps = (place: Place) => {
    if (place.steps) return place.steps;
    const climbs = listLadderClimbs(ladders, place);
    if (climbs.length) place.climbs = climbs;
    return (place.steps = isSteep(place) ? EMPTY : packList(findSteps(listPlaces, axisPlaces, place)));
  };
  const listSlopeClimbs = (place: Place, dx: number, dz: number) =>
    listAnyPlaces(toCell(place.at[0]) + dx, toCell(place.at[2]) + dz).flatMap((to) => (isSteep(place) || isSteep(to) ? findSlopeClimb(place, to) ?? [] : []));
  const listAhead = (place: Place) =>
    (place.ahead ??= packList(DIRECTIONS.flatMap(([dx, dz]) => {
      const slopes = listSlopeClimbs(place, dx, dz);
      return slopes.length ? slopes : listWallClimbs(space, body, listAnyPlaces, place, dx, dz);
    })));
  const feelWallsAround = rememberWallsBack(body, listAnyPlaces, listAhead);
  const feelWalls = function* (place: Place): Steps<Climb[]> {
    if (place.walls) return place.walls;
    yield* feelWallsAround(place);
    const ahead = listAhead(place);
    const back = place.back.filter(({ to }) => !ahead.some((climb) => climb.to === to));
    /// Порядок не залежить від того, звідки прийшли: екран і сервер мають вибрати той самий маршрут.
    return (place.walls = back.length ? [...ahead, ...back.sort(compareClimbs)] : ahead);
  };
  /// Стіни обмацує лише той, хто лізе: це дорожче за всю решту графа.
  const listClimbs = (place: Place, canClimbWalls: boolean) => {
    if (!canClimbWalls) return place.climbs;
    const walls = place.walls ?? finishSteps(feelWalls(place));
    return walls.length ? [...place.climbs, ...walls] : place.climbs;
  };
  const exits = ladders.flatMap(({ bottom, top }) => [...bottom, ...top]);
  const listAround = ({ at }: Place) => [...listCellsAround(listAnyPlaces, at), ...exits];
  const findFinish = (from: Place, goal: Place): Finish | null => {
    if (findFlatDistanceMm(from.at, goal.at) > GOAL_REACH_MM) return null;
    const climb = isSteep(from) ? findSlopeClimb(from, goal) : null;
    return climb || (!isSteep(from) && isStepGentle(from.at, goal.at[1])) ? { climb } : null;
  };
  return { listSteps, listClimbs, listAround, findFinish, feelWalls, isTwoWay: ladders.every(({ bottom, top }) => !bottom.length === !top.length), busySlots: new Set() };
}

/// Майже кожна клітинка — просто список місць. steep — ще не обмацані круті поверхні: вони потрібні лише тому, хто лізе.
type Cell = Place[] | { places: Place[]; steep: Surface[]; all: Place[] | null };

/// Сітка влучає у вузький отвір лише випадково, тож на осі кожного є свої місця. Живуть вони в тих самих клітинках: сусіди, області й мета знаходять їх, як решту.
function groupAxisPoints(space: WorldSpace, body: Body): Map<number, Vec3Mm[]> {
  const byCell = new Map<number, Vec3Mm[]>();
  for (const point of [...space.passages.flatMap((passage) => listAxisPoints(passage, body.radius, GRID_MM)), ...space.lanes]) {
    const key = toCellKey(toCell(point[0]), toCell(point[2]));
    byCell.set(key, [...(byCell.get(key) ?? []), point]);
  }
  return byCell;
}

function rememberPlaces(space: WorldSpace, body: Body): { listPlaces: ListPlaces; listAnyPlaces: ListPlaces; axisPlaces: ReadonlySet<Place> } {
  const axisPoints = groupAxisPoints(space, body);
  const axisPlaces = new Set<Place>();
  const chunks = new Map<number, (Cell | undefined)[]>();
  const standOn = (x: number, z: number, surfaces: Surface[]) => surfaces.map((surface) => toPlace(x, z, surface)).filter((place) => space.isBodyClear(place.at, body));
  const standOnAxis = (column: number, row: number) => {
    const places = (axisPoints.get(toCellKey(column, row)) ?? NO_POINTS).flatMap(([x, , z]) => standOn(x, z, space.listSurfaces(x, z)));
    for (const place of places) axisPlaces.add(place);
    return places;
  };
  const buildCell = (column: number, row: number): Cell => {
    const surfaces = space.listAllSurfaces(column * GRID_MM, row * GRID_MM);
    const places = standOn(column * GRID_MM, row * GRID_MM, surfaces.filter((surface) => !isSteep(surface)));
    const walkable = packList([...places, ...standOnAxis(column, row)]);
    const steep = surfaces.filter(isSteep);
    return steep.length ? { places: walkable, steep, all: null } : walkable;
  };
  const findCell = (column: number, row: number) => {
    const key = ((column >> CHUNK_BITS) + 1024) * 2048 + (row >> CHUNK_BITS) + 1024;
    let chunk = chunks.get(key);
    if (!chunk) chunks.set(key, (chunk = new Array(CHUNK_SIDE * CHUNK_SIDE).fill(undefined)));
    return (chunk[(column & (CHUNK_SIDE - 1)) * CHUNK_SIDE + (row & (CHUNK_SIDE - 1))] ??= buildCell(column, row));
  };
  const listAnyPlaces: ListPlaces = (column, row) => {
    const cell = findCell(column, row);
    if (Array.isArray(cell)) return cell;
    return (cell.all ??= packList([...cell.places, ...standOn(column * GRID_MM, row * GRID_MM, cell.steep)]));
  };
  const listPlaces: ListPlaces = (column, row) => {
    const cell = findCell(column, row);
    return Array.isArray(cell) ? cell : cell.places;
  };
  return { listPlaces, listAnyPlaces, axisPlaces };
}

const compareClimbs = ({ to: { at: a } }: Climb, { to: { at: b } }: Climb) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1];

/// Де вилізли, там і злізуть: з даху край ближчий за місце, з якого лізли, тож сам він цієї стіни не бачить. Стіни обмацуємо клаптями, щоб не питати кожне місце про всіх сусідів.
function rememberWallsBack(body: Body, listPlaces: ListPlaces, listAhead: ListAhead) {
  const felt = new Set<number>();
  const reach = countWallCells(body);
  const feelPatch = (column: number, row: number) => {
    for (let dx = 0; dx < PATCH_SIDE; dx += 1)
      for (let dz = 0; dz < PATCH_SIDE; dz += 1)
        for (const from of listPlaces(column * PATCH_SIDE + dx, row * PATCH_SIDE + dz))
          for (const climb of listAhead(from)) if (!climb.isSlope) climb.to.back = climb.to.back.concat({ ...climb, to: from });
  };
  return function* ({ at }: Place): Steps<void> {
    const [left, right, near, far] = [toCell(at[0]) - reach, toCell(at[0]) + reach, toCell(at[2]) - reach, toCell(at[2]) + reach].map((cell) => Math.floor(cell / PATCH_SIDE));
    for (let column = left; column <= right; column += 1)
      for (let row = near; row <= far; row += 1) {
        const key = toCellKey(column, row);
        if (felt.has(key)) continue;
        felt.add(key);
        feelPatch(column, row);
        yield;
      }
  };
}

function listCellsAround(listPlaces: ListPlaces, at: Vec3Mm): Place[] {
  const places: Place[] = [];
  const [column, row] = [toCell(at[0]), toCell(at[2])];
  for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) for (const place of listPlaces(column + dx, row + dz)) places.push(place);
  return places;
}

function findSteps(listPlaces: ListPlaces, axisPlaces: ReadonlySet<Place>, from: Place): Place[] {
  const { at } = from;
  const isNear = (to: Place) => (!axisPlaces.has(from) && !axisPlaces.has(to)) || findFlatDistanceMm(at, to.at) <= AXIS_REACH_MM;
  return listCellsAround(listPlaces, at).filter((to) => to.at !== at && isStepGentle(at, to.at[1]) && isNear(to));
}

type LadderExits = { ladder: LadderNode; bottom: Place[]; top: Place[] };

function listLadderClimbs(ladders: readonly LadderExits[], { at }: Place): Climb[] {
  return ladders.flatMap(({ ladder, bottom, top }) => {
    if (Math.abs(at[0] - ladder.at[0]) > LADDER_REACH_MM || findFlatDistanceMm(at, ladder.at) > LADDER_REACH_MM) return NO_CLIMBS;
    const exits = isStepGentle(at, ladder.at[1]) ? top : isStepGentle(at, ladder.at[1] + ladder.size[1]) ? bottom : [];
    return exits.map((to) => ({ to, lengthMm: findDistanceMm(at, to.at) }));
  });
}

const EXIT_TURNS = [0, 180, 90, 270];
const EXIT_OFFSETS = [750, 1000, 1250];
const CHEST_MM = 900;

/// Драбина веде до вільних місць біля свого кінця, якщо шахту не закриває ляда чи перекриття.
function findLadderExits(space: WorldSpace, body: Body, { at: [x, base, z], size: [, height], yaw }: LadderNode, isTop: boolean): Place[] {
  if (!space.isRayClear([x, base + STEP_UP_MM, z], [x, base + height + STEP_UP_MM, z], BLOCKS_MOVE)) return [];
  const y = isTop ? base + height : base;
  return EXIT_TURNS.flatMap((turn) => {
    for (const offset of EXIT_OFFSETS) {
      const [exitX, , exitZ] = placeLocal([x, y, z], yaw + turn, [0, 0, offset]);
      const surface = space.findSurfaceNear([exitX, y, exitZ]);
      if (!surface || !space.isBodyClear([exitX, surface.y, exitZ], body)) continue;
      const isOpen = space.isRayClear([x, surface.y + CHEST_MM, z], [exitX, surface.y + CHEST_MM, exitZ], BLOCKS_MOVE);
      return isOpen ? [toPlace(exitX, exitZ, surface)] : [];
    }
    return [];
  });
}

/// Куди лізти дотиком по драбині: з нижньої половини — нагору, з верхньої — донизу.
export function findLadderEnd(space: WorldSpace, body: Body, ladder: LadderNode, fromY: number): Vec3Mm | null {
  return findLadderExits(space, body, ladder, fromY < ladder.at[1] + ladder.size[1] / 2)[0]?.at ?? null;
}

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

const countWallCells = (body: Body) => Math.ceil((body.radius * 2 + WALL_REACH_MM) / GRID_MM);

function listWallClimbs(space: WorldSpace, body: Body, listPlaces: ListPlaces, place: Place, dx: number, dz: number): Climb[] {
  const [column, row, reach] = [toCell(place.at[0]), toCell(place.at[2]), countWallCells(body)];
  for (let step = 1; step <= reach; step += 1) {
    const places = listPlaces(column + dx * step, row + dz * step);
    /// Далі можна йти ногами: лізтиме той, хто стане ближче до стіни. Без цього кожна клітинка двору обмацує всі дахи навколо.
    for (const to of places) if (isStepGentle(place.at, to.at[1])) return NO_CLIMBS;
    for (const to of places) {
      const [low, high] = to.at[1] > place.at[1] ? [place, to] : [to, place];
      if (!canClimbBetween(space, body, low.at, high.at)) continue;
      const corner: Vec3Mm = [low.at[0], high.at[1], low.at[2]];
      return [{ to, lengthMm: high.at[1] - low.at[1] + findFlatDistanceMm(low.at, high.at), via: [corner] }];
    }
  }
  return NO_CLIMBS;
}

/// Різниця висот має пояснюватися самим схилом: без цього він переносив би на поверхи над собою.
function canClimbSlope(space: WorldSpace, body: Body, from: Place, to: Place): boolean {
  const rise = Math.abs(to.at[1] - from.at[1]);
  if (rise <= STEP_UP_MM) return true;
  if (rise > findSlopeAllowance(findFlatDistanceMm(from.at, to.at), from, to)) return false;
  const [low, high] = from.at[1] < to.at[1] ? [from.at, to.at] : [to.at, from.at];
  return space.isBodyClear([low[0], low[1] + STEP_UP_MM, low[2]], { radius: body.radius, height: high[1] - low[1] + body.height - STEP_UP_MM });
}

/// Лізти можна там, де на всю висоту є стіна під рукою, а над нею — місце для тіла. Перевірки йдуть від тих, що відсіюють найчастіше.
function canClimbBetween(space: WorldSpace, body: Body, low: Vec3Mm, high: Vec3Mm): boolean {
  const steps = Math.ceil((high[1] - low[1]) / CLIMB_STEP_MM);
  const rise = (high[1] - low[1]) / steps;
  /// Рука сягає трохи за край: місце точно на кромці стоїть урівень зі стіною.
  const [gripX, gripZ] = [high[0] + Math.sign(high[0] - low[0]) * GRIP_MM, high[2] + Math.sign(high[2] - low[2]) * GRIP_MM];
  const shaft = { radius: body.radius, height: body.height + high[1] - low[1] - rise };
  const hasGrip = (step: number) => {
    const grip = low[1] + rise * step - CLIMB_STEP_MM / 2;
    return !space.isRayClear([low[0], grip, low[2]], [gripX, grip, gripZ], BLOCKS_MOVE);
  };
  if (!space.isBodyClear([low[0], low[1] + rise, low[2]], shaft) || !hasGrip(1) || !space.isBodyClear([(low[0] + high[0]) / 2, high[1], (low[2] + high[2]) / 2], body)) return false;
  for (let step = 2; step <= steps; step += 1) if (!hasGrip(step)) return false;
  return true;
}
