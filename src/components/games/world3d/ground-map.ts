import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from "three";
import { findHazard, type Biome, type PropNode, type WaterNode, type WorldNode } from "@/rules/world3d/nodes";
import { findPropScale, findPropSize } from "@/rules/world3d/prop-size";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { rotateFlat, toRadians } from "@/rules/world3d/units";
import { findBiomeTone } from "./biome-looks";
import type { Ground } from "./build-terrain";
import { hasRoof, isPlain } from "./far-fields";
import { findLayerIndex, SURFACE_LAYERS } from "./surface-layers";
import type { Edge } from "./yards";

const STEP = 0.5;
const MAX_SIDE = 512;
const M = 0.001;
/// Ваги сусідів: круглять сходинки клітинок, але стежка в одну клітинку лишається цілою.
const NEAR = [0.044, 0.458, 1, 0.458, 0.044];
/// Зелені фарби переходять одна в одну на кілька метрів, а не по межі клітинки: їхні частки лежать у другій половині мапи.
const GREENS = (["autumn", "meadow", "moss", "grass"] as const).map(findLayerIndex);
const CRAG = findLayerIndex("rock");
const SOIL = findLayerIndex("earth");
/// Шейдер рве межі фарб на два-три метри: скеля в цих межах лишається голою, якщо зелені поруч немає.
const RAGGED = 3;
/// Ковзна сума лишає по собі крихти похибки, а не чистий нуль.
const isNear = (share: number) => share > 0.001;
/// Докуди сиплеться листя з крони.
const LEAF_FALL: Partial<Record<string, number>> = { oak: 6, birch: 4.5 };
const TREES: Partial<Record<string, number>> = { oak: 1.7, birch: 1, pine: 2.1, deadTree: 1.2, boulder: 1.3, stump: 0.8 };
/// Де ходять, сидять і сплять, земля гола; під вантажем трава лише рідшає. reach — докуди сходить пляма, front — зсув до входу, метри.
type Wear = { reach: number; strength: number; front?: number };
const LOADED: Wear = { reach: 0.5, strength: 0.4 };
const TRODDEN: Partial<Record<string, Wear>> = {
  campfire: { reach: 1.7, strength: 1 }, tent: { reach: 0.9, strength: 1, front: 0.8 }, bedroll: { reach: 0.8, strength: 1 },
  sackPile: LOADED, openSack: LOADED, grainSack: LOADED, coalSack: LOADED, saltSacks: LOADED, wheelbarrow: LOADED, mineCart: LOADED,
  well: { reach: 2, strength: 1 }, cart: { reach: 1.4, strength: 1 }, trough: { reach: 1.6, strength: 1 }, noticeBoard: { reach: 1.5, strength: 1 },
  signpost: { reach: 1.3, strength: 1 }, firewood: { reach: 1.3, strength: 1 }, gatePost: { reach: 1.2, strength: 1 }, anvil: { reach: 1.2, strength: 1 }, grindstone: { reach: 1.2, strength: 1 },
};
const STOOD_BY: Wear = { reach: 0.5, strength: 0.8 };
/// Рослина на краю речі не має торкатися її листям.
const TRODDEN_EDGE = 0.3;

/// damp — волога від води, bare — голе довкола будівель і стежок, trodden — витоптане людьми, hollow — западина (0.5 — рівно),
/// pool — плесо між купинами, sheltered — смужка під стіною, огорожею чи каменем, куди не дістає коса.
export type GroundTraits = { damp: number; bare: number; trodden: number; hollow: number; pool: number; sheltered: number };
export type GroundMap = { texture: DataTexture; beyond: number; isFarmed: boolean; beyondTone: [number, number, number]; minX: number; minZ: number; step: number; columns: number; rows: number; readTraits: (x: number, z: number) => GroundTraits };

export const buildGroundMap = (ground: Ground, nodes: readonly WorldNode[]) => finishSteps(layGroundMap(ground, nodes));

export function* layGroundMap(ground: Ground, nodes: readonly WorldNode[]): Steps<GroundMap | null> {
  if (!ground.edge) return null;
  const field = layField(ground.edge);
  const { minX, minZ, step, columns, rows } = field;
  const heights = yield* readHeights(field, ground);
  const pixels = new Uint8Array(columns * rows * 16);
  const layers = yield* paintLayers(field, pixels, heights, ground, nodes);
  const waters = nodes.filter((node): node is WaterNode => node.kind === "water");
  const falls = waters.filter(({ style }) => style === "fall");
  for (const fall of falls) { yield; soakFall(field, pixels, heights, fall); }
  for (const node of waters) if (node.style !== "fall" && !findHazard(node.style)) yield* soakShore(field, pixels, heights, node, falls);
  /// Мокра земля під стіною — лише малюнок: осока й схили за краєм питають про справжню воду.
  const soaked = new Uint8Array(columns * rows);
  for (let at = 0; at < soaked.length; at += 1) soaked[at] = pixels[at * 4 + 1];
  const trodden = new Uint8Array(columns * rows);
  const sheltered = yield* shelterEdges(field, pixels, trodden, heights, nodes);
  yield* paintBiomes(field, pixels, heights, ground);
  const beyond = findRimLayer(field, layers);
  return {
    texture: createTexture(field, pixels), beyond, isFarmed: isPlain(beyond) && hasRoof(nodes), beyondTone: findRimTone(field, pixels), minX, minZ, step, columns, rows,
    readTraits: (x, z) => {
      const cell = findCell(field, x, z);
      const at = cell * 4;
      return { damp: soaked[cell] / 255, bare: pixels[at + 2] / 255, trodden: trodden[cell] / 255, hollow: pixels[at + 3] / 255, pool: pixels[columns * rows * 12 + at + 3] / 255, sheltered: sheltered[cell] };
    },
  };
}

/// Посеред мазка фарба й біом лягають лише довкола зміненого місця; сліди людей, води й далину наздоганяє повна мапа.
export function repaintGroundMap(map: GroundMap, ground: Ground, nodes: readonly WorldNode[], changed: Edge): GroundMap {
  const { minX, minZ, step, columns, rows } = map;
  const findWindow = (reach: number) => {
    const [left, top] = [clampTo(Math.floor((changed.minX - reach - minX) / step), columns - 1), clampTo(Math.floor((changed.minZ - reach - minZ) / step), rows - 1)];
    return { left, top, right: clampTo(Math.ceil((changed.maxX + reach - minX) / step), columns), bottom: clampTo(Math.ceil((changed.maxZ + reach - minZ) / step), rows) };
  };
  const [shown, read] = [findWindow(AROUND + step), findWindow(AROUND * 2 + step)];
  const part: Field = { minX: minX + read.left * step, minZ: minZ + read.top * step, step, columns: read.right - read.left, rows: read.bottom - read.top };
  const pixels = (map.texture.image.data as Uint8Array).slice();
  const own = new Uint8Array(part.columns * part.rows * 16);
  const copy = (from: Uint8Array, start: number, to: Uint8Array, at: number, length: number) => to.set(from.subarray(start, start + length), at);
  const listRows = (page: number, { left, right, top, bottom }: typeof shown) => Array.from({ length: bottom - top }, (_, line) => ({ whole: ((page * rows + top + line) * columns + left) * 4, small: ((page * part.rows + top + line - read.top) * part.columns + left - read.left) * 4, length: (right - left) * 4 }));
  for (const { whole, small, length } of listRows(0, read)) copy(pixels, whole, own, small, length);
  const heights = finishSteps(readHeights(part, ground));
  finishSteps(paintLayers(part, own, heights, ground, nodes));
  finishSteps(paintBiomes(part, own, heights, ground));
  for (const page of [0, 1, 3]) for (const { whole, small, length } of listRows(page, shown)) copy(own, small, pixels, whole, length);
  return { ...map, texture: createTexture(map, pixels) };
}

function createTexture({ columns, rows }: Pick<Field, "columns" | "rows">, pixels: Uint8Array): DataTexture {
  const texture = new DataTexture(pixels, columns, rows * 4, RGBAFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function layField({ minX, minZ, maxX, maxZ }: Edge): Field {
  const step = Math.max(STEP, Math.max(maxX - minX, maxZ - minZ) / MAX_SIDE);
  return { minX, minZ, step, columns: Math.max(1, Math.round((maxX - minX) / step)), rows: Math.max(1, Math.round((maxZ - minZ) / step)) };
}

/// Чи накриває стара мапа ту саму землю: інакше її не підфарбувати.
export const isSameField = ({ minX, minZ, step, columns, rows }: GroundMap, edge: Edge) => {
  const field = layField(edge);
  return field.minX === minX && field.minZ === minZ && field.step === step && field.columns === columns && field.rows === rows;
};

/// Перша сторінка мапи (фарба й западини) і друга (частки зелені).
function* paintLayers(field: Field, pixels: Uint8Array, heights: Float32Array, ground: Ground, nodes: readonly WorldNode[]): Steps<Uint8Array> {
  const { columns, rows } = field;
  const raw = yield* readLayers(field, ground);
  const layers = yield* smoothLayers(field, raw);
  const spread = function* (isKind: (layer: number) => boolean, metres?: number): Steps<Float32Array> {
    yield;
    const chosen = SURFACE_LAYERS.map((_, layer) => (isKind(layer) ? 1 : 0));
    const own = new Float32Array(raw.length);
    for (let at = 0; at < raw.length; at += 1) own[at] = chosen[raw[at]];
    return blurField(field, own, metres);
  };
  const shares: Float32Array[] = [];
  for (const layer of GREENS) shares.push(yield* spread((own) => own === layer));
  const [verdure, crags] = [yield* spread((own) => GREENS.includes(own), 1), yield* spread((own) => own === CRAG, 1)];
  const [verdureAround, cragsAround] = [yield* spread((own) => GREENS.includes(own), RAGGED), yield* spread((own) => own === CRAG, RAGGED)];
  scatterLeaves(shares, yield* findLeafFall(field, ground, nodes));
  yield;
  const hollows = findHollows(field, heights);
  yield* carveRuts(field, raw, hollows);
  for (let at = 0; at < columns * rows; at += 1) {
    if (at % PAUSE_CELLS === 0) yield;
    pixels[at * 4] = layers[at];
    pixels[at * 4 + 3] = Math.round(hollows[at] * 255);
    /// Співвідношення каналів — які це рослини, а їхня сума — скільки зелені проти голої скелі.
    const rooted = isNear(crags[at]) ? verdure[at] / (verdure[at] + crags[at]) : isNear(cragsAround[at]) && !isNear(verdureAround[at]) ? 0 : 1;
    let all = 0;
    for (let channel = 0; channel < 4; channel += 1) all += shares[channel][at];
    for (let channel = 0; channel < 4; channel += 1) pixels[(columns * rows + at) * 4 + channel] = Math.round((all ? shares[channel][at] / all : channel === 3 ? 1 : 0) * rooted * 255);
  }
  return layers;
}

type Field = { minX: number; minZ: number; step: number; columns: number; rows: number };
type Footprint = { x: number; y: number; z: number; yaw: number; halfX: number; halfZ: number; reach: number; strength: number; isTrodden?: boolean };

const clampTo = (value: number, most: number) => Math.min(most, Math.max(0, value));
const findCell = (field: Field, x: number, z: number) =>
  clampTo(Math.floor((z - field.minZ) / field.step), field.rows - 1) * field.columns + clampTo(Math.floor((x - field.minX) / field.step), field.columns - 1);

/// Скільки клітинок рахувати між перепочинками.
const PAUSE_CELLS = 1024;

function* fillField<T extends Float32Array | Uint8Array>(field: Field, values: T, read: (x: number, z: number) => number): Steps<T> {
  for (let row = 0; row < field.rows; row += 1) {
    yield;
    for (let column = 0; column < field.columns; column += 1) values[row * field.columns + column] = read(field.minX + (column + 0.5) * field.step, field.minZ + (row + 0.5) * field.step);
  }
  return values;
}

const readHeights = (field: Field, ground: Ground) => fillField(field, new Float32Array(field.columns * field.rows), (x, z) => ground.findHeight(x, z) ?? 0);
const readLayers = (field: Field, ground: Ground) => fillField(field, new Uint8Array(field.columns * field.rows), (x, z) => findLayerIndex(ground.findPaint(x, z) ?? "earth"));

function* smoothLayers({ columns, rows }: Field, raw: Uint8Array): Steps<Uint8Array> {
  const votes = new Float32Array(SURFACE_LAYERS.length);
  const read = (column: number, row: number) => raw[clampTo(row, rows - 1) * columns + clampTo(column, columns - 1)];
  const smoothed = raw.slice();
  for (let at = 0; at < raw.length; at += 1) {
    if (at % PAUSE_CELLS === 0) yield;
    const own = raw[at];
    const column = at % columns;
    const row = Math.floor(at / columns);
    if (read(column - 2, row - 2) === own && read(column + 2, row - 2) === own && read(column - 2, row + 2) === own && read(column + 2, row + 2) === own) continue;
    votes.fill(0);
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) votes[read(column + dx, row + dz)] += NEAR[dx + 2] * NEAR[dz + 2];
    smoothed[at] = votes.reduce((best, vote, layer) => (vote > votes[best] ? layer : best), own);
  }
  return smoothed;
}

function* findLeafFall(field: Field, ground: Ground, nodes: readonly WorldNode[]): Steps<Float32Array> {
  /// Де ліс засіяно, трохи листя лежить усюди, а не лише під поставленими деревами.
  const fallen = yield* fillField(field, new Float32Array(field.columns * field.rows), (x, z) => (ground.findGrowth(x, z).biome ? 0.5 : 0));
  for (const node of nodes) {
    if (node.kind !== "prop" || !LEAF_FALL[node.model]) continue;
    const reach = LEAF_FALL[node.model]! * node.scale;
    visitAround(field, { x: node.at[0] * M, y: 0, z: node.at[2] * M, yaw: 0, halfX: 0, halfZ: 0, reach, strength: 1 }, (at, away) => { fallen[at] = Math.max(fallen[at], 1 - (away / reach) ** 2); });
  }
  return fallen;
}

/// Далі від дерев листя рідшає, а його частку забирає трава.
function scatterLeaves(shares: readonly Float32Array[], fallen: Float32Array) {
  const [autumn, , , grass] = shares;
  fallen.forEach((near, at) => {
    const kept = autumn[at] * (0.15 + 0.85 * near);
    grass[at] += autumn[at] - kept;
    autumn[at] = kept;
  });
}

/// Різниця із середньою висотою довкола: калюжі й мох збираються там, де нижче.
function findHollows(field: Field, heights: Float32Array): Float32Array {
  return blurField(field, heights).map((average, at) => Math.min(1, Math.max(0, 0.5 + (average - heights[at]) * 2.2)));
}

/// Віз лишає дві колії за три чверті метра від осі дороги, а між ними пробивається трава.
/// Вужче — стежка, ширше — майдан: там витоптано рівно.
const RUT = 0.75;
const RUT_WIDE = 0.45;
const AROUND = 3.25;
const [LANE, ROAD, YARD_LIKE] = [1, 1.5, 2.7];

/// Вісь дороги — середина ваги її фарби довкола: край пензля зубчастий, а колесо йде рівно.
function* carveRuts(field: Field, raw: Uint8Array, hollows: Float32Array): Steps<void> {
  if (!raw.includes(SOIL)) return;
  const { columns, rows, step } = field;
  const weigh = function* (read: (at: number) => number): Steps<Float32Array> {
    yield;
    const own = new Float32Array(raw.length);
    for (let at = 0; at < raw.length; at += 1) if (raw[at] === SOIL) own[at] = read(at);
    return blurField(field, own, AROUND);
  };
  const [column, row] = [(at: number) => at % columns, (at: number) => Math.floor(at / columns)];
  const [soil, across, down] = [yield* weigh(() => 1), yield* weigh(column), yield* weigh(row)];
  yield;
  raw.forEach((layer, at) => {
    if (layer !== SOIL) return;
    const [half, toRim] = [soil[at] * AROUND, Math.min(column(at), row(at), columns - 1 - column(at), rows - 1 - row(at)) * step];
    const share = clampTo((half - LANE) / (ROAD - LANE), 1) * clampTo(YARD_LIKE + 0.5 - half, 1) * clampTo(toRim / AROUND, 1);
    const offset = Math.hypot(across[at] / soil[at] - column(at), down[at] / soil[at] - row(at)) * step;
    const [rut, crown] = [Math.max(0, 1 - Math.abs(offset - RUT) / RUT_WIDE), Math.max(0, 1 - offset / RUT)];
    hollows[at] = clampTo(hollows[at] + (rut - crown * 0.6) * share * 0.5, 1);
  });
}

function blurField({ columns, rows, step }: Field, values: Float32Array, metres = 2): Float32Array {
  const reach = Math.max(1, Math.round(metres / step));
  return blur(blur(values, columns, rows, reach, 1, columns), rows, columns, reach, columns, 1);
}

/// Найчастіша фарба краю: нею земля йде в далину.
function findRimLayer({ columns, rows }: Field, layers: Uint8Array): number {
  const counts = new Map<number, number>();
  layers.forEach((layer, at) => {
    const [column, row] = [at % columns, Math.floor(at / columns)];
    if (column === 0 || row === 0 || column === columns - 1 || row === rows - 1) counts.set(layer, (counts.get(layer) ?? 0) + 1);
  });
  return [...counts].sort((left, right) => right[1] - left[1])[0][0];
}

/// Середній тон біому по краю: без нього земля за межею різко міняє колір.
function findRimTone({ columns, rows }: Field, pixels: Uint8Array): [number, number, number] {
  const page = columns * rows * 12;
  const rim = [...Array(columns).keys()].flatMap((column) => [column, (rows - 1) * columns + column]).concat([...Array(rows).keys()].flatMap((row) => [row * columns, (row + 1) * columns - 1]));
  const average = (channel: number) => rim.reduce((sum, at) => sum + pixels[page + at * 4 + channel], 0) / rim.length / 255;
  return [average(0), average(1), average(2)];
}

function blur(values: Float32Array, length: number, lines: number, reach: number, stride: number, lineStride: number): Float32Array {
  const blurred = new Float32Array(values.length);
  for (let line = 0; line < lines; line += 1) {
    const first = line * lineStride;
    const last = first + (length - 1) * stride;
    let sum = 0;
    for (let index = -reach; index <= reach; index += 1) sum += values[first + clampTo(index, length - 1) * stride];
    for (let index = 0; index < length; index += 1) {
      blurred[first + index * stride] = sum / (reach * 2 + 1);
      sum += values[Math.min(last, first + (index + reach + 1) * stride)] - values[Math.max(first, first + (index - reach) * stride)];
    }
  }
  return blurred;
}

/// Обходить клітинки в межах прямокутника з полями; away — відстань до його краю.
function visitAround(field: Field, print: Footprint, visit: (at: number, away: number) => void) {
  const far = Math.hypot(print.halfX, print.halfZ) + print.reach;
  const range = (center: number, min: number, count: number) => [clampTo(Math.floor((center - far - min) / field.step), count - 1), clampTo(Math.ceil((center + far - min) / field.step), count - 1)];
  const [[fromX, toX], [fromZ, toZ]] = [range(print.x, field.minX, field.columns), range(print.z, field.minZ, field.rows)];
  const [cos, sin] = [Math.cos(toRadians(-print.yaw)), Math.sin(toRadians(-print.yaw))];
  for (let row = fromZ; row <= toZ; row += 1) {
    const z = field.minZ + (row + 0.5) * field.step - print.z;
    for (let column = fromX; column <= toX; column += 1) {
      const x = field.minX + (column + 0.5) * field.step - print.x;
      const overX = Math.max(0, Math.abs(x * cos + z * sin) - print.halfX);
      const overZ = Math.max(0, Math.abs(z * cos - x * sin) - print.halfZ);
      if (overX > print.reach || overZ > print.reach) continue;
      const away = Math.hypot(overX, overZ);
      if (away <= print.reach) visit(row * field.columns + column, away);
    }
  }
}

const SHORE_REACH = 2.5;
/// Вода мочить берег від свого краю, а не від краю прямокутника: рівна земля далі від неї поступово сохне.
const DRY_OVER = 0.32;
const findDryRise = (away: number) => DRY_OVER * clampTo((away - 0.5) / 1.5, 1);
/// Стояча вода хлюпає невисоко й нерівно: місцями берег сухий до самого краю, а не обведений смугою.
const findStillRise = (x: number, z: number) => 0.3 * clampTo(0.45 + findNoise(x, z, 2.2) + findNoise(z, x, 0.8) * 0.3, 1);

const SPLASH_REACH = 5;
/// Перемагає позначку плеса під урвищем: скеля мокра згори донизу, а не лише біля нижньої води.
const ON_WALL = -1;
/// Що саме мочить: течія, стояча вода чи бризки по стіні, яка під водою не лежить.
const [FLOWING, STANDING, WET_WALL] = [255, 128, 64];

/// Скеля обабіч струменів мокра від бризок: що далі від них, то нижче починається волога, і край у неї рваний.
function soakFall(field: Field, pixels: Uint8Array, heights: Float32Array, fall: WaterNode) {
  const { at: place, size, yaw } = fall;
  const top = (place[1] + size[1]) * M;
  const bottom = place[1] * M;
  const print = { x: place[0] * M, y: top, z: place[2] * M, yaw, halfX: Math.max(0.5, size[0] * M / 2 - 1.2), halfZ: 3, reach: SPLASH_REACH, strength: 1 };
  visitAround(field, print, (at, away) => {
    if (!isPastLip(field, heights, fall, top, at)) return;
    const [x, z] = [(at % field.columns) * field.step, Math.floor(at / field.columns) * field.step];
    const dry = away / SPLASH_REACH + (findNoise(x + 90, z, 1.3) + findNoise(x, z + 40, 3.1)) * 0.07;
    if (dry > 1) return;
    pixels[at * 4 + 1] = Math.max(pixels[at * 4 + 1], Math.round((1 - Math.max(0, dry)) * 255));
    if (heights[at] > bottom + 0.6 || isUnderWall(field, heights, at, bottom + 1)) markLevel(pixels, (field.columns * field.rows * 2 + at) * 4, top - 0.1, ON_WALL, WET_WALL);
  });
}

/// Низ стіни фарбує клітинка підлоги під нею; далі від стіни трава лишається травою.
const isUnderWall = ({ columns }: Field, heights: Float32Array, at: number, high: number) => [1, -1, columns, -columns].some((shift) => heights[at + shift] > high);

const LIP = -1.5;
/// Урвище за порогом уже не дно річки, хоч і лежить у її прямокутнику.
function isPastLip(field: Field, heights: Float32Array, { at: place, size, yaw }: WaterNode, level: number, at: number): boolean {
  const top = (place[1] + size[1]) * M;
  if (Math.abs(level - top) > 0.8 || heights[at] > top - 0.5) return false;
  const local = rotateFlat(field.minX + (at % field.columns + 0.5) * field.step - place[0] * M, field.minZ + (Math.floor(at / field.columns) + 0.5) * field.step - place[2] * M, -yaw);
  return local.z > LIP && local.z < 12 && Math.abs(local.x) < size[0] * M / 2 + 8;
}

function* soakShore(field: Field, pixels: Uint8Array, heights: Float32Array, node: WaterNode, falls: readonly WaterNode[]): Steps<void> {
  yield;
  const level = node.at[1] * M;
  const isRiver = node.style === "river";
  const print = { x: node.at[0] * M, y: level, z: node.at[2] * M, yaw: node.yaw, halfX: node.size[0] * M / 2, halfZ: node.size[2] * M / 2, reach: SHORE_REACH, strength: 1 };
  const shore = measureShore(field, heights, print);
  yield;
  visitAround(field, print, (at, fromEdge) => {
    const away = shore ? shore[at] : fromEdge;
    if (away > SHORE_REACH || falls.some((fall) => isPastLip(field, heights, fall, level, at))) return;
    const above = heights[at] - level;
    const ragged = findNoise(heights[at] * 9 + at, level, 5) * 0.18;
    const damp = Math.min(1, Math.max(0, 1 - above / (isRiver ? 0.7 : 0.4) + ragged * Math.sign(Math.max(0, above)))) * (1 - away / SHORE_REACH);
    pixels[at * 4 + 1] = Math.max(pixels[at * 4 + 1], Math.round(damp * 255));
    markLevel(pixels, (field.columns * field.rows * 2 + at) * 4, shore && away > 0 ? Math.min(level, heights[at] - findDryRise(away)) - (isRiver ? 0 : findStillRise((at % field.columns) * field.step, Math.floor(at / field.columns) * field.step)) : level, away, isRiver ? FLOWING : STANDING);
  });
}

/// Відстань до найближчої залитої клітинки за два проходи; null — вода лежить не на землі, тож берега в неї немає.
function measureShore({ columns, rows, ...frame }: Field, heights: Float32Array, print: Footprint): Float32Array | null {
  const shore = new Float32Array(columns * rows).fill(Infinity);
  const cells: number[] = [];
  let isWet = false;
  visitAround({ columns, rows, ...frame }, print, (at, fromEdge) => {
    cells.push(at);
    if (fromEdge > 0 || heights[at] >= print.y) return;
    shore[at] = 0;
    isWet = true;
  });
  if (!isWet) return null;
  const sweep = (at: number, turn: 1 | -1) => {
    const column = at % columns;
    const read = (across: number, down: number) => (column + across < 0 || column + across >= columns ? Infinity : shore[at + across + down * columns] ?? Infinity);
    shore[at] = Math.min(shore[at], Math.min(read(-turn, 0), read(0, -turn)) + 1, Math.min(read(-1, -turn), read(1, -turn)) + Math.SQRT2);
  };
  for (let index = 0; index < cells.length; index += 1) sweep(cells[index], 1);
  for (let index = cells.length - 1; index >= 0; index -= 1) sweep(cells[index], -1);
  for (const at of cells) shore[at] = Math.max(0, shore[at] - 0.5) * frame.step;
  return shore;
}

const NEUTRAL_TONE = 128;
const POOL_SIZE = 5.5;
const WASH_SIZE = 9;
/// Земля вже мокра, але вода ще не стоїть.
const DAMP_ONLY = 0.18;

/// Четверта сторінка мапи: тон біому, розмитий на кілька метрів, і плеса болота.
function* paintBiomes(field: Field, pixels: Uint8Array, heights: Float32Array, ground: Ground): Steps<void> {
  yield;
  const page = field.columns * field.rows * 12;
  if (!ground.terrains.some(({ growth }) => growth)) return void pixels.subarray(page).forEach((_, at, tones) => { tones[at] = at % 4 === 3 ? 0 : NEUTRAL_TONE; });
  const biomes: (Biome | null)[] = [];
  const pools = yield* fillField(field, new Float32Array(field.columns * field.rows), (x, z) => {
    const { biome } = ground.findGrowth(x, z);
    biomes.push(biome);
    if (biome === "shore") return Math.min(DAMP_ONLY, findNoise(x, z, WASH_SIZE) * 0.5 + findNoise(x + 50, z, 2.3) * 0.15);
    return biome === "marsh" ? findNoise(x, z, POOL_SIZE) + findNoise(x + 50, z, 1.7) * 0.25 : -1;
  });
  for (let channel = 0; channel < 3; channel += 1) {
    yield;
    blurField(field, Float32Array.from(biomes, (biome) => Math.sqrt(findBiomeTone(biome)[channel]))).forEach((tone, at) => { pixels[page + at * 4 + channel] = Math.min(255, Math.round(tone * NEUTRAL_TONE)); });
  }
  yield;
  pools.forEach((depth, at) => {
    const isFlat = [1, field.columns].every((next) => Math.abs((heights[at + next] ?? heights[at]) - heights[at]) < 0.05 * field.step / STEP);
    pixels[page + at * 4 + 3] = isFlat ? Math.round(clampTo((depth - 0.12) * 3.2, 1) * (1 - pixels[at * 4 + 2] / 255) * 255) : 0;
  });
}

/// Третя сторінка мапи: рівень найближчої води в сантиметрах і ознака течії — за ними скеля мокріє й піниться біля плеса.
function markLevel(pixels: Uint8Array, at: number, level: number, away: number, mark: number) {
  const nearness = Math.round(200 - away * 40);
  if (pixels[at + 2] >= nearness) return;
  const centimeters = Math.round((level + 327.68) * 100);
  pixels.set([centimeters >> 8, centimeters & 255, nearness, mark], at);
}

type Floor = Extract<WorldNode, { kind: "slab" | "block" }>;
const isFloor = (node: WorldNode): node is Floor => node.kind === "slab" || node.kind === "block";

function isOnFloor({ at }: WorldNode, floors: readonly Floor[]): boolean {
  return floors.some((floor) => {
    const top = floor.kind === "slab" ? floor.at[1] : floor.at[1] + floor.size[1];
    const { x, z } = rotateFlat(at[0] - floor.at[0], at[2] - floor.at[2], -floor.yaw);
    return Math.abs(top - at[1]) < 60 && Math.abs(x) <= floor.size[0] / 2 && Math.abs(z) <= floor.size[2] / 2;
  });
}

function findTrodden(node: PropNode, floors: readonly Floor[]): Footprint | null {
  const { category, body } = WORLD_PROPS[node.model as PropModel];
  const isPassedBy = category === "nature" || body === "none" || node.model === "fence" || node.model === "poleFence";
  const wear: Wear | null = TRODDEN[node.model] ?? (isPassedBy ? null : STOOD_BY);
  if (!wear || isOnFloor(node, floors)) return null;
  const [halfX, , halfZ] = findPropSize(node).map((side) => side * M / 2 + TRODDEN_EDGE);
  const front = rotateFlat(0, -(wear.front ?? 0) * findPropScale(node)[2], node.yaw);
  return { x: node.at[0] * M + front.x, y: node.at[1] * M, z: node.at[2] * M + front.z, yaw: node.yaw, halfX, halfZ, reach: wear.reach * node.scale, strength: wear.strength, isTrodden: true };
}

function findFootprint(node: WorldNode, floors: readonly Floor[]): Footprint | null {
  const at = { x: node.at[0] * M, z: node.at[2] * M, yaw: node.yaw };
  if (node.kind === "prop") {
    const radius = (TREES[node.model] ?? 0) * node.scale;
    return radius ? { ...at, y: node.at[1] * M, halfX: 0, halfZ: 0, reach: radius, strength: 0.75 } : findTrodden(node, floors);
  }
  if (node.kind !== "wall" && node.kind !== "slab" && node.kind !== "stairs" && node.kind !== "block") return null;
  const bottom = node.kind === "slab" ? node.at[1] - node.size[1] : node.at[1];
  return { ...at, y: bottom * M, halfX: node.size[0] * M / 2, halfZ: node.size[2] * M / 2, reach: 0.9, strength: 0.8 };
}

const SHELTER = 1.5;
const SHELTERING: ReadonlySet<string> = new Set(["fence", "poleFence", "boulder", "stump", "deadTree"]);
const WALL_DAMP = 0.68;
const TREAD = 1.2;
const PATH = 3.2;

/// Під стінами волого й буйно, а перед дверима витоптано.
function* shelterEdges(field: Field, pixels: Uint8Array, trodden: Uint8Array, heights: Float32Array, nodes: readonly WorldNode[]): Steps<Float32Array> {
  const sheltered = new Float32Array(field.columns * field.rows);
  const floors = nodes.filter(isFloor);
  for (const [index, node] of nodes.entries()) {
    if (index % 8 === 0) yield;
    const print = findFootprint(node, floors);
    if (print) wearAround(field, pixels, trodden, heights, print);
    const edge = findEdge(node);
    if (edge) visitAround(field, edge, (at, away) => {
      if (Math.abs(heights[at] - edge.y) > 1.2) return;
      const near = 1 - away / edge.reach;
      sheltered[at] = Math.max(sheltered[at], near);
      if (node.kind === "wall") pixels[at * 4 + 1] = Math.max(pixels[at * 4 + 1], Math.round(near * WALL_DAMP * 255));
    });
  }
  yield;
  for (const step of nodes.flatMap(findDoorsteps)) {
    wearAround(field, pixels, trodden, heights, step);
    visitAround(field, step, (at, away) => { sheltered[at] *= away / step.reach; });
  }
  return sheltered;
}

function findEdge(node: WorldNode): Footprint | null {
  const at = { x: node.at[0] * M, y: node.at[1] * M, z: node.at[2] * M, yaw: node.yaw, reach: SHELTER, strength: 1 };
  if (node.kind === "wall") return { ...at, halfX: node.size[0] * M / 2, halfZ: node.size[2] * M / 2 };
  if (node.kind !== "prop" || !SHELTERING.has(node.model)) return null;
  const [wide, , deep] = findPropSize(node);
  return { ...at, halfX: wide * M / 2, halfZ: deep * M / 2 };
}

function findDoorsteps(node: WorldNode): Footprint[] {
  if (node.kind !== "wall") return [];
  return node.openings.filter(({ kind, sill }) => kind !== "window" && sill === 0).flatMap(({ at, width }) => {
    const spot = rotateFlat(at * M, 0, node.yaw);
    const step = { x: node.at[0] * M + spot.x, y: node.at[1] * M, z: node.at[2] * M + spot.z, yaw: node.yaw, halfX: width * M / 2, halfZ: TREAD, reach: 0.9, strength: 0.95 };
    /// Стежка йде просто від порога, близько метра завширшки.
    return [step, { ...step, halfX: 0.26, halfZ: PATH, reach: 0.65 }];
  });
}

function wearAround(field: Field, pixels: Uint8Array, trodden: Uint8Array, heights: Float32Array, print: Footprint) {
  visitAround(field, print, (at, away) => {
    if (Math.abs(heights[at] - print.y) > (print.isTrodden ? 0.35 : 1.2)) return;
    const bare = Math.round((1 - away / print.reach) * print.strength * 255);
    pixels[at * 4 + 2] = Math.max(pixels[at * 4 + 2], bare);
    if (print.isTrodden) trodden[at] = Math.max(trodden[at], bare);
  });
}
