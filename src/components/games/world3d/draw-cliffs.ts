import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import type { TerrainNode, TerrainPaint } from "@/rules/world3d/nodes";
import { findBridgeHeight } from "@/rules/world3d/solids";
import { findNoise, smooth } from "@/rules/world3d/templates/terrain";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { rotateFlat } from "@/rules/world3d/units";
import { isInCut, type Corner, type Ground } from "./build-terrain";
import { chiselBlock, type Facet } from "./chisel";
import { EARTHEN_FLOCK, findFlock } from "./foliage";
import { createDice, type Dice } from "./mesh-writer";
import type { Edge } from "./yards";

const STEEP = 1.15;
/// Брили трьох розмірів, метри: великі тримають обрис стіни, середні закривають проміжки, дрібні ламають краї. out — наскільки виступає зі стіни.
type Size = { wide: readonly [number, number]; high: readonly [number, number]; out: readonly [number, number]; apart: number; chips: number; split: number };
const BIG: Size = { wide: [2.6, 4.4], high: [1.5, 2.8], out: [0.4, 0.65], apart: 2.1, chips: 4, split: 1 };
const MIDDLE: Size = { wide: [1.2, 2.3], high: [0.8, 1.5], out: [0.25, 0.55], apart: 1.15, chips: 3, split: 0 };
const SMALL: Size = { wide: [0.5, 1.1], high: [0.35, 0.75], out: [0.2, 0.45], apart: 0.8, chips: 2, split: 0 };
const DETAILS = {
  light: { sizes: [BIG, MIDDLE], split: 0 },
  high: { sizes: [BIG, MIDDLE, SMALL], split: 1 },
  ultra: { sizes: [BIG, MIDDLE, SMALL], split: 1 },
} satisfies Record<string, { sizes: Size[]; split: number }>;
export type CliffDetail = keyof typeof DETAILS;

/// Біля підлоги скеля виступає не далі, ніж досі; вище за зріст великого героя брили нависають.
const [LOW_REACH, HIGH_REACH, HEADROOM, OVERHANG_OVER] = [0.75, 1.5, 2.2, 1.6];
/// Вище над краєм брила вже заступала б хід, метри.
const RIM_POKE = 0.24;
/// Проб на квадратний метр стіни: з них вибираються місця брил.
const TRIES = 5;

export type Wall = { x: number; y: number; z: number; out: readonly [number, number]; top: number; foot: number; sod: number; rank: number; seed: number };
/// Тон каменю, частка дернини й справжня рівність грані.
type Shade = readonly [tone: number, turf: number, level: number];
type Sheet = { corners: Corner[]; shades: Shade[]; triangles: number[] };

type Span = readonly [from: number, to: number];
/// seen — земля, яку брила читала: доки вона та сама, брила теж та сама.
type Block = { seen: Edge; corners: Span; triangles: Span };
type Piece = { seen: Edge; position: Float32Array; normal: Float32Array; shade: Int8Array; triangles: ArrayLike<number>; first: number };
/// made — скільки брил було, коли їх зливали: менше в blocks означає, що частину сховано.
export type Cliffs = { geometry: BufferGeometry | null; blocks: Map<string, Block>; made: number };

export const buildCliffs = (ground: Ground, terrains: readonly TerrainNode[] = ground.terrains, detail: CliffDetail = "high") => finishSteps(carveCliffs(ground, terrains, detail)).geometry;

/// На крутий ґрунт сідають гранчасті брили однієї породи, а сам він лишається темним тлом у щілинах. Рух, видимість і зіткнення знають лише ґрунт.
/// Брили з before, чиєї землі правка не торкнулась, беруться готовими.
export function* carveCliffs(ground: Ground, terrains: readonly TerrainNode[], detail: CliffDetail, before?: Cliffs): Steps<Cliffs> {
  const walls: Wall[] = [];
  for (const node of terrains) yield* probeWalls(ground, node, walls);
  walls.sort((left, right) => left.rank - right.rank);
  const pieces = new Map<string, Piece>();
  let isSame = before !== undefined && before.blocks.size === before.made;
  for (const size of DETAILS[detail].sizes)
    for (const wall of yield* keepApart(walls, size)) {
      const key = `${size.apart} ${JSON.stringify(wall)}`;
      const known = before?.geometry && before.blocks.get(key);
      isSame &&= known !== undefined;
      pieces.set(key, known ? readPiece(before!.geometry!, known) : carveBlock(ground, wall, size, Math.min(size.split, DETAILS[detail].split) + (detail === "ultra" ? 1 : 0)));
      if (!known) yield;
    }
  return isSame && before!.made === pieces.size ? before! : joinPieces(pieces);
}

/// Посеред мазка брили над зміненою землею зникають: нові стануть, коли пензель відпустять.
export function hideCliffs({ geometry, blocks }: Cliffs, isChanged: (seen: Edge) => boolean) {
  for (const [key, { seen, triangles }] of blocks) {
    if (!isChanged(seen)) continue;
    blocks.delete(key);
    geometry!.index!.array.fill(0, ...triangles);
    geometry!.index!.needsUpdate = true;
  }
}

function carveBlock(ground: Ground, wall: Wall, size: Size, split: number): Piece {
  const seen: Edge = { minX: wall.x, minZ: wall.z, maxX: wall.x, maxZ: wall.z };
  const watch = <Result>(read: (x: number, z: number) => Result) => (x: number, z: number) => {
    if (x < seen.minX) seen.minX = x;
    if (z < seen.minZ) seen.minZ = z;
    if (x > seen.maxX) seen.maxX = x;
    if (z > seen.maxZ) seen.maxZ = z;
    return read(x, z);
  };
  const { corners, shades, triangles }: Sheet = { corners: [], shades: [], triangles: [] };
  putBlock({ corners, shades, triangles }, { ...ground, findHeight: watch(ground.findHeight), findPaint: watch(ground.findPaint) }, wall, size, split);
  const [position, normal, shade] = [new Float32Array(corners.length * 3), new Float32Array(corners.length * 3), new Int8Array(corners.length * 4)];
  corners.forEach(({ x, y, z, normal: [nx, ny, nz] }, corner) => {
    const at = corner * 3;
    position[at] = x;
    position[at + 1] = y;
    position[at + 2] = z;
    normal[at] = nx;
    normal[at + 1] = ny;
    normal[at + 2] = nz;
    /// Останнє число лишається нулем — ознака скелі: без атрибута WebGL дає там одиницю, тобто звичайну землю.
    for (let part = 0; part < 3; part += 1) shade[corner * 4 + part] = Math.round(Math.min(1, Math.max(-1, shades[corner][part])) * 127);
  });
  return { seen, triangles, first: 0, position, normal, shade };
}

function readPiece(geometry: BufferGeometry, { seen, corners: [from, to], triangles }: Block): Piece {
  const [position, normal, shade] = ["position", "normal", "shade"].map((name) => geometry.getAttribute(name).array);
  return { seen, first: from, position: position.subarray(from * 3, to * 3) as Float32Array, normal: normal.subarray(from * 3, to * 3) as Float32Array, shade: shade.subarray(from * 4, to * 4) as Int8Array, triangles: geometry.index!.array.subarray(...triangles) };
}

function joinPieces(pieces: ReadonlyMap<string, Piece>): Cliffs {
  const [corners, triangles] = [...pieces.values()].reduce(([made, sides], piece) => [made + piece.position.length / 3, sides + piece.triangles.length], [0, 0]);
  const [position, normal, shade] = [new Float32Array(corners * 3), new Float32Array(corners * 3), new Int8Array(corners * 4)];
  const index = corners > 65535 ? new Uint32Array(triangles) : new Uint16Array(triangles);
  const blocks = new Map<string, Block>();
  let [corner, side] = [0, 0];
  for (const [key, piece] of pieces) {
    position.set(piece.position, corner * 3);
    normal.set(piece.normal, corner * 3);
    shade.set(piece.shade, corner * 4);
    for (let at = 0; at < piece.triangles.length; at += 1) index[side + at] = piece.triangles[at] - piece.first + corner;
    const [nextCorner, nextSide] = [corner + piece.position.length / 3, side + piece.triangles.length];
    blocks.set(key, { seen: piece.seen, corners: [corner, nextCorner], triangles: [side, nextSide] });
    [corner, side] = [nextCorner, nextSide];
  }
  if (!triangles) return { geometry: null, blocks: new Map(), made: 0 };
  const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(position, 3)).setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("shade", new BufferAttribute(shade, 4, true)).setIndex(new BufferAttribute(index, 1));
  return { geometry, blocks, made: blocks.size };
}

const SODS: ReadonlySet<TerrainPaint | null> = new Set(["grass", "meadow", "moss", "autumn"]);

/// Невисокий берег у прогалині — земляний укіс: стінка русла не стає суцільною камʼяною стрічкою.
const isEarthen = (ground: Ground, x: number, z: number, cell: number, drop: number) =>
  drop < 3 && findFlock(x + cell / 2, z + cell / 2) < EARTHEN_FLOCK && [0.1, 0.9].some((dx) => [0.1, 0.9].some((dz) => (ground.map?.readTraits(x + dx * cell, z + dz * cell).damp ?? 0) > 0.1));

/// Проби кожної крутої клітинки мають власне зерно: правка одного місця не пересаджує решту скелі.
function* probeWalls(ground: Ground, node: TerrainNode, walls: Wall[]): Steps<void> {
  const cell = node.cell / 1000;
  for (let row = 0; row < node.rows; row += 1) {
    yield;
    for (let column = 0; column < node.columns; column += 1) {
      const [startX, startZ] = [node.at[0] / 1000 + column * cell, node.at[2] / 1000 + row * cell];
      const heights = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dz]) => node.heights[(row + dz) * (node.columns + 1) + column + dx] / 1000);
      const drop = Math.max(...heights) - Math.min(...heights);
      if (drop / cell < STEEP || isEarthen(ground, startX, startZ, cell, drop)) continue;
      const seed = (Math.imul(Math.round(startX * 10), 73856093) ^ Math.imul(Math.round(startZ * 10), 19349663)) >>> 0;
      const dice = createDice(seed);
      for (let left = Math.ceil(cell * Math.hypot(cell, drop) * TRIES); left > 0; left -= 1) {
        const wall = probeWall(ground, startX + dice.roll() * cell, startZ + dice.roll() * cell, dice);
        if (wall) walls.push(wall);
      }
    }
  }
}

function probeWall(ground: Ground, x: number, z: number, dice: Dice): Wall | null {
  const [rank, seed] = [dice.roll(), Math.floor(dice.roll() * 1e9)];
  const y = ground.findHeight(x, z);
  if (y === null) return null;
  const read = (dx: number, dz: number) => ground.findHeight(x + dx, z + dz) ?? y;
  /// Нахил зі ширшого кола, ніж клітинка: сусідні брили дивляться в один бік, а не за кожним зубом карти висот.
  const [nx, nz] = [0.6, 1.3].reduce(([a, b], reach) => [a + (read(-reach, 0) - read(reach, 0)) / reach, b + (read(0, -reach) - read(0, reach)) / reach], [0, 0]);
  const flat = Math.hypot(nx, nz);
  if (flat < 0.01) return null;
  const out = [nx / flat, nz / flat] as const;
  const listAt = (side: number) => [0.7, 1.4, 2.1].map((far) => read(out[0] * far * side, out[1] * far * side));
  if (isInCut(ground.cuts, x, y, z) || isInCut(ground.cuts, x - out[0], y, z - out[1])) return null;
  const top = Math.max(y, ...listAt(-1));
  const sod = [0.7, 1.4].some((far) => SODS.has(ground.findPaint(x - out[0] * far, z - out[1] * far))) ? 1 : 0;
  return { x, y, z, out, top, foot: Math.min(y, ...listAt(1)), sod, rank, seed };
}

/// Уздовж стіни порода розколота на стовпи через нерівні 4–10 м: на самому розломі брил немає, і лишається темна щілина на всю висоту.
const FAULT = 6.4;
/// Кожна проба питає девʼять сусідніх клітинок, а клітинок на мапу — кілька сотень.
const faults = new Map<number, readonly [x: number, z: number]>();
function findFaultCore(own: number): readonly [x: number, z: number] {
  const known = faults.get(own);
  if (known) return known;
  const dice = createDice(own);
  const core = [dice.roll(), dice.roll()] as const;
  if (faults.size > 4096) faults.clear();
  faults.set(own, core);
  return core;
}

function findFault(x: number, z: number): { away: number; seed: number } {
  let [closest, second, seed] = [Infinity, Infinity, 0];
  for (let dx = -1; dx <= 1; dx += 1)
    for (let dz = -1; dz <= 1; dz += 1) {
      const column = Math.floor(x / FAULT) + dx;
      const row = Math.floor(z / FAULT) + dz;
      const own = (Math.imul(column, 83492791) ^ Math.imul(row, 2971215073)) >>> 0;
      const core = findFaultCore(own);
      const away = Math.hypot((column + core[0]) * FAULT - x, (row + core[1]) * FAULT - z);
      if (away < closest) [closest, second, seed] = [away, closest, own];
      else second = Math.min(second, away);
    }
  return { away: (second - closest) / 2, seed };
}

const AROUND = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => [dx, dz] as const));
export function* keepApart(walls: readonly Wall[], { apart, wide }: Size): Steps<Wall[]> {
  const kept: Wall[] = [];
  /// Заважати можуть лише брили з сусідніх клітинок завбільшки з відступ: повний перебір забирав на довгій скелі чверть часу.
  const cells = new Map<number, Wall[]>();
  const findCell = (x: number, z: number) => x * 100_003 + z;
  for (const [index, wall] of walls.entries()) {
    if (index % 32 === 31) yield;
    const [column, row] = [Math.floor(wall.x / apart), Math.floor(wall.z / apart)];
    const isFree = AROUND.every(([dx, dz]) => cells.get(findCell(column + dx, row + dz))?.every((other) => Math.hypot(wall.x - other.x, (wall.y - other.y) * 1.45, wall.z - other.z) > apart) ?? true);
    if (!isFree || findFault(wall.x, wall.z).away <= wide[0] * 0.16) continue;
    kept.push(wall);
    const cell = cells.get(findCell(column, row));
    if (cell) cell.push(wall);
    else cells.set(findCell(column, row), [wall]);
  }
  return kept;
}

/// Брила не проростає крізь настил і не заступає виходу з мосту; запас, метри, — на її власний нахил.
const UNDER_DECK = 0.4;
function findDeck(bridges: Ground["bridges"], x: number, z: number, near: number): number {
  const decks = bridges.flatMap((bridge) => {
    const local = rotateFlat(x * 1000 - bridge.at[0], z * 1000 - bridge.at[2], -bridge.yaw);
    const isNear = Math.abs(local.x) < bridge.size[0] / 2 + near * 1000 && Math.abs(local.z) < bridge.size[2] / 2 + near * 1000;
    return isNear ? [(bridge.at[1] + findBridgeHeight(bridge, Math.min(bridge.size[2] / 2, Math.max(-bridge.size[2] / 2, local.z))) - bridge.size[1]) / 1000 - UNDER_DECK] : [];
  });
  return Math.min(...decks);
}

function putBlock(sheet: Sheet, ground: Ground, wall: Wall, size: Size, split: number) {
  const dice = createDice(wall.seed + Math.round(size.apart * 100));
  const fault = createDice(findFault(wall.x, wall.z).seed);
  /// Стовп між розломами має спільний нахил пластів, а кожна брила — ще й власний.
  const [turn, dip] = [fault.between(-0.2, 0.2) + dice.between(-0.2, 0.2), fault.between(-0.13, 0.13) + dice.between(-0.05, 0.05)];
  const [halfWide, halfHigh] = [dice.between(...size.wide) / 2, dice.between(...size.high) / 2];
  /// Край уступу не йде рівною смугою: де брили відступають і сідають нижче, там сповзає дернина.
  const bay = 0.8 * findNoise(wall.x, wall.z, 1.9) + 0.6 * findNoise(wall.x + 9, wall.z - 4, 0.6);
  const out = dice.between(...size.out) + 1.3 * bay * smooth(1.4, 0.4, wall.top - wall.y - halfHigh);
  const foot = Math.max(wall.y - halfHigh, wall.foot - 0.5);
  const deck = findDeck(ground.bridges, wall.x, wall.z, halfWide);
  const top = Math.min(foot > deck + HEADROOM ? Infinity : deck, wall.y + halfHigh, wall.top + dice.between(-0.3, RIM_POKE) - 1.7 * smooth(0.15, -0.6, bay));
  const high = (top - foot) / 2;
  if (high < 0.16) return;
  const deep = Math.min(halfWide, 0.9) + 0.25;
  const [sin, cos] = [Math.sin(Math.atan2(wall.out[0], wall.out[1]) + turn), Math.cos(Math.atan2(wall.out[0], wall.out[1]) + turn)];
  const [back, tone] = [out - deep, dice.between(-0.13, 0.13)];
  const middle = new Vector3(wall.x + wall.out[0] * back, (top + foot) / 2, wall.z + wall.out[1] * back);
  const place = ({ x, y, z }: Vector3) => {
    const [across, rise, away] = [x * halfWide, y * high + x * halfWide * dip, z * deep - Math.max(0, y) * high * 0.12];
    return new Vector3(middle.x + cos * across + sin * away, middle.y + rise, middle.z - sin * across + cos * away);
  };
  for (const facet of chiselBlock(dice, size.chips)) putFacet(sheet, ground, wall, facet, split, place, tone);
}

type Spot = { at: Vector3; inner: number };
const blend = (a: Spot, b: Spot): Spot => ({ at: new Vector3((a.at.x + b.at.x) * 0.5, (a.at.y + b.at.y) * 0.5, (a.at.z + b.at.z) * 0.5), inner: (a.inner + b.inner) / 2 });
/// Точка брили в її власних мірах, до десятитисячної: одне число замість рядка.
const packSpot = ({ x, y, z }: Vector3) => (Math.round((x + 9) * 10_000) * 180_000 + Math.round((y + 9) * 10_000)) * 180_000 + Math.round((z + 9) * 10_000);

/// Спільні ребра діляться навпіл однаково, а зсув залежить лише від місця, тож брила лишається без щілин і без лінійно рівних країв.
function putFacet({ corners, shades, triangles }: Sheet, ground: Ground, wall: Wall, { corners: outline, facing }: Facet, split: number, place: (at: Vector3) => Vector3, tone: number) {
  const middle = outline.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(outline.length);
  const rim = outline.map((at): Spot => ({ at, inner: 0 }));
  const heart: Spot = { at: middle, inner: 1 };
  let pieces = rim.map((spot, index) => [heart, spot, rim[(index + 1) % rim.length]]);
  for (let round = 0; round < split; round += 1)
    pieces = pieces.flatMap(([a, b, c]) => { const [ab, bc, ca] = [blend(a, b), blend(b, c), blend(c, a)]; return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]; });
  const made = new Map<number, { corner: number; isBuried: boolean; normal: Vector3 }>();
  const find = ({ at, inner }: Spot) => {
    const key = packSpot(at);
    const known = made.get(key);
    if (known) return known;
    const spot = holdBack(ground, wall, biteRim(wall, roughen(place(at))));
    const soil = ground.findHeight(spot.x, spot.z) ?? spot.y;
    const depth = (spot.x - wall.x) * wall.out[0] + (spot.z - wall.z) * wall.out[1];
    const nearRim = wall.sod * smooth(0.75, 0.3, wall.top - spot.y);
    const isRim = nearRim && nearRim * (0.3 + 0.7 * smooth(-0.35, 0.3, findNoise(spot.x + 5, spot.z, 0.8)));
    const turf = facing.y > 0.75 ? Math.max(isRim * (0.35 + 0.65 * inner), inner * wall.sod && 0.75 * inner * wall.sod * smooth(-0.1, 0.5, findNoise(spot.x, spot.z, 0.9))) : isRim * 0.3 * smooth(0.3, 0, wall.top - spot.y);
    /// Верх бачить небо. Щілину темнить уже сама тінь: ще темніший тон ховав би в ній породу.
    const light = tone + 0.34 * smooth(0.35, 0.9, facing.y) * (1 - turf) + 0.3 * smooth(0.12, -0.45, depth) * smooth(0.2, 0.7, wall.top - spot.y) + 0.35 * smooth(0.7, 0.45, Math.abs(facing.z)) * smooth(0.8, 0.1, wall.top - spot.y) * smooth(0.6, 0.3, facing.y) - 0.1 * smooth(0.5, 0, spot.y - wall.foot);
    shades.push([Math.max(light, -0.12), turf, facing.y]);
    corners.push({ x: spot.x, y: spot.y, z: spot.z, normal: [0, 1, 0] });
    const found = { corner: corners.length - 1, isBuried: spot.y < soil - 0.06, normal: new Vector3() };
    made.set(key, found);
    return found;
  };
  const read = (corner: number) => new Vector3(corners[corner].x, corners[corner].y, corners[corner].z);
  for (const piece of pieces) {
    const found = piece.map(find);
    if (found.every(({ isBuried }) => isBuried)) continue;
    const [a, b, c] = found.map(({ corner }) => read(corner));
    const normal = b.sub(a).cross(c.sub(a));
    found.forEach((one) => one.normal.add(normal));
    triangles.push(...found.map(({ corner }) => corner));
  }
  for (const { corner, normal } of made.values()) corners[corner].normal = normal.lengthSq() ? (normal.normalize().toArray() as [number, number, number]) : [0, 1, 0];
}

const findWave = (a: number, b: number) => findNoise(a, b, 0.62) * 0.075 + findNoise(b - 7, a + 3, 0.23) * 0.035;
const roughen = (at: Vector3) => {
  const { x, y, z } = at;
  return at.set(x + findWave(y + z, x - z), y + findWave(x, z - y * 0.4) * 0.7, z + findWave(x - y, z + x));
};

/// Край уступу вищерблений через кожні пів метра — метр: інакше плити лягають однією прямою смугою.
function biteRim({ out, top }: Wall, at: Vector3): Vector3 {
  const nearRim = smooth(0.9, 0.2, top - at.y);
  if (!nearRim) return at;
  const bite = 1.1 * Math.max(0, findNoise(at.x - 3, at.z + 8, 0.7)) * nearRim;
  return at.add(new Vector3(-out[0] * bite, -0.45 * bite, -out[1] * bite));
}

/// Над проходом брила не висить: точка, що зайшла задалеко від стіни на своїй висоті, вертається.
function holdBack(ground: Ground, { out }: Wall, at: Vector3): Vector3 {
  const soil = ground.findHeight(at.x, at.z);
  if (soil === null || at.y <= soil) return at;
  const most = LOW_REACH + (HIGH_REACH - LOW_REACH) * smooth(HEADROOM, HEADROOM + OVERHANG_OVER, at.y - soil);
  let away = 0;
  while (away < 2.4 && (ground.findHeight(at.x - out[0] * away, at.z - out[1] * away) ?? Infinity) < at.y - RIM_POKE) away += 0.15;
  return away > most ? at.add(new Vector3(-out[0] * (away - most), 0, -out[1] * (away - most))) : at;
}
