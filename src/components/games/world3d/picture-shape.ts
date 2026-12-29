import type { Steps } from "@/rules/world3d/movement/steps";

/// Чиста частина блоків із картинкою: місця в наборі текстур, розлив кольору краю й контур силуету.
export type Slot = { layer: number; x: number; y: number; side: number };
export type Spot = readonly [x: number, y: number];

export const LEAST_SLOT = 16;
/// Прозоре поле з кожного боку картинки: дрібні рівні не змішують сусідів.
export const RIM_SHARE = 1 / 16;
/// Той самий поріг прозорості, що в шейдері.
const SOLID_ALPHA = 0.45;
const OUTLINE_SIDE = 64;
const OUTLINE_POINTS = 48;
const OUTLINE_SLACK = 0.008;
/// Дрібніший острівець боків не вартий.
const LEAST_ISLAND = 0.004;
const MOST_ISLANDS = 8;

/// Місця лягають за кривою Мортона: степені двійки за спаданням заповнюють шар без дірок. null — не вмістилось.
export function placeSlots(sides: readonly number[], { side, layers, from }: { side: number; layers: number; from: number }): { slots: Slot[]; next: number } | null {
  const perLayer = (side / LEAST_SLOT) ** 2;
  let next = from;
  const slots = sides.map((own) => {
    const cells = (own / LEAST_SLOT) ** 2;
    const start = Math.ceil(next / cells) * cells;
    next = start + cells;
    const [x, y] = [pickEvenBits(start % perLayer), pickEvenBits((start % perLayer) >> 1)];
    return { layer: Math.floor(start / perLayer), x: x * LEAST_SLOT, y: y * LEAST_SLOT, side: own };
  });
  return next > layers * perLayer ? null : { slots, next };
}

function pickEvenBits(value: number) {
  let picked = 0;
  for (let bit = 0; value >> (bit * 2); bit += 1) picked |= ((value >> (bit * 2)) & 1) << bit;
  return picked;
}

const LINEAR = Float32Array.from({ length: 256 }, (_, value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));

/// Усі рівні одного місця, від більшого: колір — корінь лінійного, як у решти набору, а прозорі точки беруть колір найближчого краю.
export function* buildLevels(pixels: Uint8ClampedArray, side: number): Steps<Uint8Array[]> {
  const levels = [soak(pixels)];
  yield;
  for (let size = side; size > 1; size /= 2) levels.push(halve(levels[levels.length - 1], size));
  yield;
  for (let level = levels.length - 1; level >= 0; level -= 1) spread(levels[level], side >> level, levels[level + 1]);
  yield;
  const [largest, ...smaller] = levels;
  const encoded = encode(largest);
  yield;
  return [encoded, ...smaller.map(encode)];
}

function soak(pixels: Uint8ClampedArray): Float32Array {
  const soaked = new Float32Array(pixels.length);
  for (let at = 0; at < pixels.length; at += 4) {
    const alpha = pixels[at + 3] / 255;
    for (let channel = 0; channel < 3; channel += 1) soaked[at + channel] = LINEAR[pixels[at + channel]] * alpha;
    soaked[at + 3] = alpha;
  }
  return soaked;
}

function halve(from: Float32Array, size: number): Float32Array {
  const half = size / 2;
  const small = new Float32Array(half * half * 4);
  for (let y = 0; y < half; y += 1) for (let x = 0; x < half; x += 1) {
    const [to, a] = [(y * half + x) * 4, (y * size + x) * 8];
    const b = a + size * 4;
    for (let channel = 0; channel < 4; channel += 1) small[to + channel] = (from[a + channel] + from[a + 4 + channel] + from[b + channel] + from[b + 4 + channel]) / 4;
  }
  return small;
}

function spread(level: Float32Array, size: number, coarser: Float32Array | undefined) {
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const at = (y * size + x) * 4;
    const alpha = level[at + 3];
    const from = ((y >> 1) * (size >> 1) + (x >> 1)) * 4;
    const isClear = alpha < 0.03;
    for (let channel = 0; channel < 3; channel += 1) level[at + channel] = isClear ? coarser?.[from + channel] ?? 0 : level[at + channel] / alpha;
  }
}

function encode(level: Float32Array): Uint8Array {
  const bytes = new Uint8Array(level.length);
  for (let at = 0; at < level.length; at += 1) bytes[at] = Math.round((at % 4 === 3 ? level[at] : Math.sqrt(level[at])) * 255);
  return bytes;
}

/// Замкнені лінії силуету в частках картинки. Зовнішні йдуть за годинниковою стрілкою, якщо дивитися на картинку, дірки — навпаки.
/// null — картинка зовсім прозора. Коли на боки замало видимого (павутина), стає рамка картинки.
export function traceOutline(levels: readonly Uint8Array[], side: number): Spot[][] | null {
  if (!levels[0].some((value, at) => at % 4 === 3 && value > SOLID_ALPHA * 255)) return null;
  const size = Math.min(OUTLINE_SIDE, side);
  const loops = linkLoops(cutCells(levels[Math.log2(side / size)], size)).map((loop) => loop.map(([x, y]): Spot => [toShare((x + 0.5) / size), toShare((y + 0.5) / size)]));
  const large = loops.filter((loop) => Math.abs(findArea(loop)) > LEAST_ISLAND).sort((left, right) => Math.abs(findArea(right)) - Math.abs(findArea(left))).slice(0, MOST_ISLANDS);
  return large.length ? thinLoops(large) : [[[0, 0], [1, 0], [1, 1], [0, 1]]];
}

const toShare = (value: number) => (value - RIM_SHARE) / (1 - RIM_SHARE * 2);

export const findArea = (loop: readonly Spot[]) => loop.reduce((sum, [x, y], index) => { const [nextX, nextY] = loop[(index + 1) % loop.length]; return sum + (x * nextY - nextX * y) / 2; }, 0);

/// Боки клітинки — верх, право, низ, ліво. Рядок — які кути видно (8 — лівий верхній, далі за стрілкою), пари — звідки й куди йде край: видиме праворуч.
const WAYS = ["", "32", "21", "31", "10", "10 32", "20", "30", "03", "02", "03 21", "01", "13", "12", "23", ""];
type Crossing = { to: string; spot: Spot };

function cutCells(level: Uint8Array, size: number): Map<string, Crossing> {
  const read = (x: number, y: number) => level[(y * size + x) * 4 + 3] / 255;
  const crossings = new Map<string, Crossing>();
  for (let y = 0; y < size - 1; y += 1) for (let x = 0; x < size - 1; x += 1) {
    const corners = [read(x, y), read(x + 1, y), read(x + 1, y + 1), read(x, y + 1)];
    const mask = corners.reduce((bits, alpha) => bits * 2 + Number(alpha >= SOLID_ALPHA), 0);
    if (!WAYS[mask]) continue;
    const slide = (from: number, to: number) => (SOLID_ALPHA - corners[from]) / (corners[to] - corners[from]);
    const edges = [
      { name: `${x} ${y} h`, find: (): Spot => [x + slide(0, 1), y] }, { name: `${x + 1} ${y} v`, find: (): Spot => [x + 1, y + slide(1, 2)] },
      { name: `${x} ${y + 1} h`, find: (): Spot => [x + slide(3, 2), y + 1] }, { name: `${x} ${y} v`, find: (): Spot => [x, y + slide(0, 3)] },
    ];
    for (const [from, to] of WAYS[mask].split(" ")) crossings.set(edges[Number(from)].name, { to: edges[Number(to)].name, spot: edges[Number(from)].find() });
  }
  return crossings;
}

function linkLoops(crossings: Map<string, Crossing>): Spot[][] {
  const loops: Spot[][] = [];
  for (const start of crossings.keys()) {
    const loop: Spot[] = [];
    for (let name = start, next = crossings.get(name); next; name = next.to, next = crossings.get(name)) {
      loop.push(next.spot);
      crossings.delete(name);
    }
    loops.push(loop);
  }
  return loops;
}

function thinLoops(loops: readonly Spot[][]): Spot[][] {
  for (let slack = OUTLINE_SLACK; ; slack *= 1.4) {
    const thin = loops.map((loop) => thinLoop(loop, slack)).filter((loop) => loop.length > 2);
    if (thin.reduce((sum, loop) => sum + loop.length, 0) <= OUTLINE_POINTS) return thin;
  }
}

function thinLoop(loop: readonly Spot[], slack: number): Spot[] {
  const far = loop.reduce((best, spot, index) => (Math.hypot(spot[0] - loop[0][0], spot[1] - loop[0][1]) > Math.hypot(loop[best][0] - loop[0][0], loop[best][1] - loop[0][1]) ? index : best), 0);
  return [...thinLine(loop.slice(0, far + 1), slack).slice(0, -1), ...thinLine([...loop.slice(far), loop[0]], slack).slice(0, -1)];
}

function thinLine(line: readonly Spot[], slack: number): Spot[] {
  const [first, last] = [line[0], line[line.length - 1]];
  const [dx, dy] = [last[0] - first[0], last[1] - first[1]];
  const length = Math.hypot(dx, dy) || 1;
  let [far, away] = [0, slack];
  line.forEach(([x, y], index) => {
    const off = Math.abs((x - first[0]) * dy - (y - first[1]) * dx) / length;
    if (off > away) [far, away] = [index, off];
  });
  return far ? [...thinLine(line.slice(0, far + 1), slack).slice(0, -1), ...thinLine(line.slice(far), slack)] : [first, last];
}
