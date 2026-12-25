import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType } from "three";
import type { Biome, PropNode, WaterNode, WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import { findBiomeTone } from "./biome-looks";
import type { Ground } from "./build-terrain";
import { findLayerIndex, SURFACE_LAYERS } from "./surface-layers";

const STEP = 0.5;
const MAX_SIDE = 512;
const M = 0.001;
/// Ваги сусідів: круглять сходинки клітинок, але стежка в одну клітинку лишається цілою.
const NEAR = [0.044, 0.458, 1, 0.458, 0.044];
/// Зелені фарби переходять одна в одну на кілька метрів, а не по межі клітинки: їхні частки лежать у другій половині мапи.
const GREENS = (["autumn", "meadow", "moss", "grass"] as const).map(findLayerIndex);
const CRAG = findLayerIndex("rock");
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
  sackPile: LOADED, saltSacks: LOADED, wheelbarrow: LOADED, mineCart: LOADED,
  well: { reach: 2, strength: 1 }, cart: { reach: 1.4, strength: 1 }, trough: { reach: 1.6, strength: 1 }, noticeBoard: { reach: 1.5, strength: 1 },
  signpost: { reach: 1.3, strength: 1 }, firewood: { reach: 1.3, strength: 1 }, gatePost: { reach: 1.2, strength: 1 }, anvil: { reach: 1.2, strength: 1 }, grindstone: { reach: 1.2, strength: 1 },
};
const STOOD_BY: Wear = { reach: 0.5, strength: 0.8 };
/// Рослина на краю речі не має торкатися її листям.
const TRODDEN_EDGE = 0.3;

/// damp — волога від води, bare — голе довкола будівель і стежок, trodden — витоптане людьми, hollow — западина (0.5 — рівно),
/// pool — плесо між купинами, sheltered — смужка під стіною, огорожею чи каменем, куди не дістає коса.
export type GroundTraits = { damp: number; bare: number; trodden: number; hollow: number; pool: number; sheltered: number };
export type GroundMap = { texture: DataTexture; beyond: number; beyondTone: [number, number, number]; minX: number; minZ: number; step: number; columns: number; rows: number; readTraits: (x: number, z: number) => GroundTraits };

export function buildGroundMap(ground: Ground, nodes: readonly WorldNode[]): GroundMap | null {
  if (!ground.edge) return null;
  const { minX, minZ, maxX, maxZ } = ground.edge;
  const step = Math.max(STEP, Math.max(maxX - minX, maxZ - minZ) / MAX_SIDE);
  const [columns, rows] = [Math.max(1, Math.round((maxX - minX) / step)), Math.max(1, Math.round((maxZ - minZ) / step))];
  const field: Field = { minX, minZ, step, columns, rows };
  const heights = readHeights(field, ground);
  const pixels = new Uint8Array(columns * rows * 16);
  const raw = readLayers(field, ground);
  const layers = smoothLayers(field, raw);
  const spread = (isKind: (layer: number) => boolean, metres?: number) => blurField(field, Float32Array.from(raw, (own) => (isKind(own) ? 1 : 0)), metres);
  const shares = GREENS.map((layer) => spread((own) => own === layer));
  const [verdure, crags] = [spread((own) => GREENS.includes(own), 1), spread((own) => own === CRAG, 1)];
  const [verdureAround, cragsAround] = [spread((own) => GREENS.includes(own), RAGGED), spread((own) => own === CRAG, RAGGED)];
  scatterLeaves(shares, findLeafFall(field, ground, nodes));
  const hollows = findHollows(field, heights);
  for (let at = 0; at < columns * rows; at += 1) {
    pixels[at * 4] = layers[at];
    pixels[at * 4 + 3] = Math.round(hollows[at] * 255);
    /// Співвідношення каналів — які це рослини, а їхня сума — скільки зелені проти голої скелі.
    const [all, rooted] = [shares.reduce((sum, share) => sum + share[at], 0), isNear(crags[at]) ? verdure[at] / (verdure[at] + crags[at]) : isNear(cragsAround[at]) && !isNear(verdureAround[at]) ? 0 : 1];
    shares.forEach((share, channel) => { pixels[(columns * rows + at) * 4 + channel] = Math.round((all ? share[at] / all : channel === 3 ? 1 : 0) * rooted * 255); });
  }
  for (const node of nodes) if (node.kind === "water" && node.style !== "fall" && node.style !== "lava") soakShore(field, pixels, heights, node);
  /// Мокра земля під стіною — лише малюнок: осока й схили за краєм питають про справжню воду.
  const soaked = pixels.subarray(0, columns * rows * 4).filter((_, at) => at % 4 === 1);
  const trodden = new Uint8Array(columns * rows);
  const sheltered = shelterEdges(field, pixels, trodden, heights, nodes);
  paintBiomes(field, pixels, heights, ground);
  const texture = new DataTexture(pixels, columns, rows * 4, RGBAFormat, UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return {
    texture, beyond: findRimLayer(field, layers), beyondTone: findRimTone(field, pixels), minX, minZ, step, columns, rows,
    readTraits: (x, z) => {
      const cell = findCell(field, x, z);
      const at = cell * 4;
      return { damp: soaked[cell] / 255, bare: pixels[at + 2] / 255, trodden: trodden[cell] / 255, hollow: pixels[at + 3] / 255, pool: pixels[columns * rows * 12 + at + 3] / 255, sheltered: sheltered[cell] };
    },
  };
}

type Field = { minX: number; minZ: number; step: number; columns: number; rows: number };
type Footprint = { x: number; y: number; z: number; yaw: number; halfX: number; halfZ: number; reach: number; strength: number; isTrodden?: boolean };

const clampTo = (value: number, most: number) => Math.min(most, Math.max(0, value));
const findCell = (field: Field, x: number, z: number) =>
  clampTo(Math.floor((z - field.minZ) / field.step), field.rows - 1) * field.columns + clampTo(Math.floor((x - field.minX) / field.step), field.columns - 1);

function fillField<T extends Float32Array | Uint8Array>(field: Field, values: T, read: (x: number, z: number) => number): T {
  for (let row = 0; row < field.rows; row += 1)
    for (let column = 0; column < field.columns; column += 1) values[row * field.columns + column] = read(field.minX + (column + 0.5) * field.step, field.minZ + (row + 0.5) * field.step);
  return values;
}

const readHeights = (field: Field, ground: Ground) => fillField(field, new Float32Array(field.columns * field.rows), (x, z) => ground.findHeight(x, z) ?? 0);
const readLayers = (field: Field, ground: Ground) => fillField(field, new Uint8Array(field.columns * field.rows), (x, z) => findLayerIndex(ground.findPaint(x, z) ?? "earth"));

function smoothLayers({ columns, rows }: Field, raw: Uint8Array): Uint8Array {
  const votes = new Float32Array(SURFACE_LAYERS.length);
  const read = (column: number, row: number) => raw[clampTo(row, rows - 1) * columns + clampTo(column, columns - 1)];
  return raw.map((own, at) => {
    const [column, row] = [at % columns, Math.floor(at / columns)];
    if (read(column - 2, row - 2) === own && read(column + 2, row - 2) === own && read(column - 2, row + 2) === own && read(column + 2, row + 2) === own) return own;
    votes.fill(0);
    for (let dz = -2; dz <= 2; dz += 1) for (let dx = -2; dx <= 2; dx += 1) votes[read(column + dx, row + dz)] += NEAR[dx + 2] * NEAR[dz + 2];
    return votes.reduce((best, vote, layer) => (vote > votes[best] ? layer : best), own);
  });
}

function findLeafFall(field: Field, ground: Ground, nodes: readonly WorldNode[]): Float32Array {
  /// Де ліс засіяно, листя лежить усюди, а не лише під поставленими деревами.
  const fallen = fillField(field, new Float32Array(field.columns * field.rows), (x, z) => (ground.findGrowth(x, z).biome ? 1 : 0));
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
    const kept = autumn[at] * (0.42 + 0.58 * near);
    grass[at] += autumn[at] - kept;
    autumn[at] = kept;
  });
}

/// Різниця із середньою висотою довкола: калюжі й мох збираються там, де нижче.
function findHollows(field: Field, heights: Float32Array): Float32Array {
  return blurField(field, heights).map((average, at) => Math.min(1, Math.max(0, 0.5 + (average - heights[at]) * 2.2)));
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
    const read = (index: number) => values[line * lineStride + clampTo(index, length - 1) * stride];
    let sum = 0;
    for (let index = -reach; index <= reach; index += 1) sum += read(index);
    for (let index = 0; index < length; index += 1) {
      blurred[line * lineStride + index * stride] = sum / (reach * 2 + 1);
      sum += read(index + reach + 1) - read(index - reach);
    }
  }
  return blurred;
}

/// Обходить клітинки в межах прямокутника з полями; away — відстань до його краю.
function visitAround(field: Field, print: Footprint, visit: (at: number, away: number) => void) {
  const far = Math.hypot(print.halfX, print.halfZ) + print.reach;
  const range = (center: number, min: number, count: number) => [clampTo(Math.floor((center - far - min) / field.step), count - 1), clampTo(Math.ceil((center + far - min) / field.step), count - 1)];
  const [[fromX, toX], [fromZ, toZ]] = [range(print.x, field.minX, field.columns), range(print.z, field.minZ, field.rows)];
  for (let row = fromZ; row <= toZ; row += 1)
    for (let column = fromX; column <= toX; column += 1) {
      const local = rotateFlat(field.minX + (column + 0.5) * field.step - print.x, field.minZ + (row + 0.5) * field.step - print.z, -print.yaw);
      const away = Math.hypot(Math.max(0, Math.abs(local.x) - print.halfX), Math.max(0, Math.abs(local.z) - print.halfZ));
      if (away <= print.reach) visit(row * field.columns + column, away);
    }
}

const SHORE_REACH = 2.5;
/// Стояча вода мочить берег від свого краю, а не від краю прямокутника: рівна земля далі від неї поступово сохне.
const DRY_OVER = 0.32;
const findDryRise = (away: number) => DRY_OVER * clampTo((away - 0.5) / 1.5, 1);

function soakShore(field: Field, pixels: Uint8Array, heights: Float32Array, node: WaterNode) {
  const level = node.at[1] * M;
  const isRiver = node.style === "river";
  const print = { x: node.at[0] * M, y: level, z: node.at[2] * M, yaw: node.yaw, halfX: node.size[0] * M / 2, halfZ: node.size[2] * M / 2, reach: SHORE_REACH, strength: 1 };
  const shore = isRiver ? null : measureShore(field, heights, print);
  visitAround(field, print, (at, fromEdge) => {
    const away = shore ? shore[at] : fromEdge;
    if (away > SHORE_REACH) return;
    const above = heights[at] - level;
    const ragged = findNoise(heights[at] * 9 + at, level, 5) * 0.18;
    const damp = Math.min(1, Math.max(0, 1 - above / 0.7 + ragged * Math.sign(Math.max(0, above)))) * (1 - away / SHORE_REACH);
    pixels[at * 4 + 1] = Math.max(pixels[at * 4 + 1], Math.round(damp * 255));
    markLevel(pixels, (field.columns * field.rows * 2 + at) * 4, shore && away > 0 ? Math.min(level, heights[at] - findDryRise(away)) : level, away, isRiver);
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
function paintBiomes(field: Field, pixels: Uint8Array, heights: Float32Array, ground: Ground) {
  const page = field.columns * field.rows * 12;
  if (!ground.terrains.some(({ growth }) => growth)) return void pixels.subarray(page).forEach((_, at, tones) => { tones[at] = at % 4 === 3 ? 0 : NEUTRAL_TONE; });
  const biomes: (Biome | null)[] = [];
  const pools = fillField(field, new Float32Array(field.columns * field.rows), (x, z) => {
    const { biome } = ground.findGrowth(x, z);
    biomes.push(biome);
    if (biome === "shore") return Math.min(DAMP_ONLY, findNoise(x, z, WASH_SIZE) * 0.5 + findNoise(x + 50, z, 2.3) * 0.15);
    return biome === "marsh" ? findNoise(x, z, POOL_SIZE) + findNoise(x + 50, z, 1.7) * 0.25 : -1;
  });
  for (let channel = 0; channel < 3; channel += 1)
    blurField(field, Float32Array.from(biomes, (biome) => Math.sqrt(findBiomeTone(biome)[channel]))).forEach((tone, at) => { pixels[page + at * 4 + channel] = Math.min(255, Math.round(tone * NEUTRAL_TONE)); });
  pools.forEach((depth, at) => {
    const isFlat = [1, field.columns].every((next) => Math.abs((heights[at + next] ?? heights[at]) - heights[at]) < 0.05 * field.step / STEP);
    pixels[page + at * 4 + 3] = isFlat ? Math.round(clampTo((depth - 0.12) * 3.2, 1) * (1 - pixels[at * 4 + 2] / 255) * 255) : 0;
  });
}

/// Третя сторінка мапи: рівень найближчої води в сантиметрах і ознака течії — за ними скеля мокріє й піниться біля плеса.
function markLevel(pixels: Uint8Array, at: number, level: number, away: number, isFlowing: boolean) {
  const nearness = Math.round(200 - away * 40);
  if (pixels[at + 2] >= nearness) return;
  const centimeters = Math.round((level + 327.68) * 100);
  pixels.set([centimeters >> 8, centimeters & 255, nearness, isFlowing ? 255 : 128], at);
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
  const { category, body, size } = WORLD_PROPS[node.model as PropModel];
  const isPassedBy = category === "nature" || body === "none" || node.model === "fence";
  const wear: Wear | null = TRODDEN[node.model] ?? (isPassedBy ? null : STOOD_BY);
  if (!wear || isOnFloor(node, floors)) return null;
  const [halfX, , halfZ] = size.map((side) => side * M * node.scale / 2 + TRODDEN_EDGE);
  const front = rotateFlat(0, -(wear.front ?? 0) * node.scale, node.yaw);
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
const SHELTERING: ReadonlySet<string> = new Set(["fence", "boulder", "stump", "deadTree"]);
const WALL_DAMP = 0.68;
const TREAD = 1.2;
const PATH = 3.2;

/// Під стінами волого й буйно, а перед дверима витоптано.
function shelterEdges(field: Field, pixels: Uint8Array, trodden: Uint8Array, heights: Float32Array, nodes: readonly WorldNode[]): Float32Array {
  const sheltered = new Float32Array(field.columns * field.rows);
  const floors = nodes.filter(isFloor);
  for (const node of nodes) {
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
  const [wide, , deep] = WORLD_PROPS[node.model as PropModel].size;
  return { ...at, halfX: wide * M * node.scale / 2, halfZ: deep * M * node.scale / 2 };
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
