import type { Vec3Mm } from "../units";

export type ExploredBox = { from: Vec3Mm; to: Vec3Mm };
type ExploredGrid = { size: [number, number, number]; box?: ExploredBox };
/// Розвідане: решітка X×Y×Z, біт на клітинку. Порядок клітинок: at = (z * size[1] + level) * size[0] + x.
/// box — де решітка стоїть у світі: за ним памʼять переходить в іншу решітку, коли змінився край світу.
export type Explored = ExploredGrid & { bits: string };
export const EXPLORED_LIMITS = { minSide: 2, maxSide: 128, maxLevels: 48 } as const;
/// shortcut: до 128 клітинок уздовж сторони, у ширшому світі клітинка памʼяті грубішає; дрібнити кварталами, коли зʼявляться світи понад 130 м.
const CELL_MM: Vec3Mm = [1000, 1500, 1000];
const FAR_MM = 100_000_000;
const AXES = [0, 1, 2] as const;

export function findExploredSize({ from, to }: ExploredBox): Explored["size"] {
  const count = (axis: 0 | 1 | 2, limit: number) => Math.max(EXPLORED_LIMITS.minSide, Math.min(limit, Math.ceil((to[axis] - from[axis]) / CELL_MM[axis])));
  return [count(0, EXPLORED_LIMITS.maxSide), count(1, EXPLORED_LIMITS.maxLevels), count(2, EXPLORED_LIMITS.maxSide)];
}

export type ExplorationView = { seen: Explored | null };
/// geometry — ключ зі знімка світу: клітинки, пораховані по іншому світу, сервер не прийме.
export type ExplorationSave = { geometry: string; seen: Explored };
/// seen у відповіді — усе разом, коли сервер знав більше за надіслане; null — нічого нового.
export type ExplorationReply = ({ ok: true } & ExplorationView) | { ok: false; reason: "stale" | "archived" | "forbidden" };

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const GEOMETRY = /^[\w-]{1,64}$/;
const countCells = ([x, y, z]: Explored["size"]) => x * y * z;
const countBytes = (size: Explored["size"]) => Math.ceil(countCells(size) / 8);

export function parseExplorationSave(raw: unknown): ExplorationSave | null {
  const { geometry, seen: rawSeen } = (raw ?? {}) as Record<string, unknown>;
  const seen = parseExplored(rawSeen);
  if (!seen || typeof geometry !== "string" || !GEOMETRY.test(geometry)) return null;
  return { geometry, seen };
}

export function parseExplored(raw: unknown): Explored | null {
  const { size, bits, box: rawBox } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(size) || size.length !== 3 || typeof bits !== "string") return null;
  const { minSide, maxSide, maxLevels } = EXPLORED_LIMITS;
  const [x, y, z] = size as unknown[];
  if (!isIntegerWithin(x, minSide, maxSide) || !isIntegerWithin(y, minSide, maxLevels) || !isIntegerWithin(z, minSide, maxSide)) return null;
  /// Довжину звіряємо до розкодування: завеликий рядок не має навіть торкатися памʼяті.
  if (bits.length !== Math.ceil(countBytes([x, y, z]) / 3) * 4 || !BASE64.test(bits)) return null;
  const box = rawBox === undefined ? undefined : parseBox(rawBox);
  if (box === null || readBytes(bits).length !== countBytes([x, y, z])) return null;
  return { size: [x, y, z], bits, ...(box && { box }) };
}

function parseBox(raw: unknown): ExploredBox | null {
  const { from, to } = (raw ?? {}) as Record<string, unknown>;
  const isPlace = (place: unknown): place is Vec3Mm => Array.isArray(place) && place.length === 3 && place.every((value) => isIntegerWithin(value, -FAR_MM, FAR_MM));
  return isPlace(from) && isPlace(to) && AXES.every((axis) => from[axis] < to[axis]) ? { from: [...from], to: [...to] } : null;
}

/// Розвідане лише додається. Майстер сховав крайню будівлю чи поставив щось за краєм — решітка вже інша, та бачене лишається на своїх місцях.
export function mergeExplored(known: Explored | null, added: Explored): Explored {
  if (!known) return added;
  const grid = known.box && added.box && !isSameGrid(known, added) ? joinGrids(known.box, added.box) : added;
  const [mine, others] = [known, added].map((seen) => fitExplored(seen, grid));
  if (!mine || !others) return added;
  const bytes = readBytes(others.bits);
  return { ...mine, ...others, bits: writeBytes(readBytes(mine.bits).map((byte, at) => byte | bytes[at])) };
}

function joinGrids(one: ExploredBox, other: ExploredBox): ExploredGrid {
  const pick = (choose: typeof Math.min, end: keyof ExploredBox): Vec3Mm => [choose(one[end][0], other[end][0]), choose(one[end][1], other[end][1]), choose(one[end][2], other[end][2])];
  const box = { from: pick(Math.min, "from"), to: pick(Math.max, "to") };
  return { size: findExploredSize(box), box };
}

/// null — невідомо, де стоїть решітка, тож перенести нікуди.
export function fitExplored(seen: Explored, grid: ExploredGrid): Explored | null {
  if (isSameGrid(seen, grid)) return seen;
  if (!seen.box || !grid.box) return null;
  const cells = new Uint8Array(countCells(grid.size));
  const bytes = readBytes(seen.bits);
  const [into, back] = [mapCells(seen, seen.box, grid, grid.box), mapCells(grid, grid.box, seen, seen.box)];
  /// Туди — щоб жодна бачена клітинка не зникла, назад — щоб між ними не лишилося щілин.
  for (const at of listExploredCells(seen)) {
    const cell = into(at);
    if (cell !== null) cells[cell] = 1;
  }
  for (let at = 0; at < cells.length; at += 1) {
    const source = cells[at] ? null : back(at);
    if (source !== null && bytes[source >> 3] & (1 << (source & 7))) cells[at] = 1;
  }
  return packExplored(grid.size, cells, grid.box);
}

/// Яка клітинка другої решітки стоїть там, де середина клітинки першої.
function mapCells(from: ExploredGrid, fromBox: ExploredBox, to: ExploredGrid, toBox: ExploredBox) {
  const [columns, levels, rows] = AXES.map((axis) => Array.from({ length: from.size[axis] }, (_, index) => {
    const middle = fromBox.from[axis] + ((index + 0.5) * (fromBox.to[axis] - fromBox.from[axis])) / from.size[axis];
    const cell = Math.floor(((middle - toBox.from[axis]) * to.size[axis]) / (toBox.to[axis] - toBox.from[axis]));
    return cell >= 0 && cell < to.size[axis] ? cell : null;
  }));
  return (at: number): number | null => {
    const [x, level, z] = [columns[at % from.size[0]], levels[Math.floor(at / from.size[0]) % from.size[1]], rows[Math.floor(at / (from.size[0] * from.size[1]))]];
    return x === null || level === null || z === null ? null : (z * to.size[1] + level) * to.size[0] + x;
  };
}

const isSameGrid = (one: ExploredGrid, other: ExploredGrid) =>
  AXES.every((axis) => one.size[axis] === other.size[axis] && (!one.box || !other.box || (one.box.from[axis] === other.box.from[axis] && one.box.to[axis] === other.box.to[axis])));

/// Клітинки — по байту на кожну, ненульове означає «бачив».
export function packExplored(size: Explored["size"], cells: Uint8Array, box?: ExploredBox): Explored {
  const bytes = new Uint8Array(countBytes(size));
  cells.forEach((cell, at) => { if (cell) bytes[at >> 3] |= 1 << (at & 7); });
  return { size, bits: writeBytes(bytes), ...(box && { box }) };
}

export function listExploredCells({ size, bits }: Explored): number[] {
  const bytes = readBytes(bits);
  return Array.from({ length: countCells(size) }, (_, at) => at).filter((at) => bytes[at >> 3] & (1 << (at & 7)));
}

const isIntegerWithin = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && (value as number) >= low && (value as number) <= high;
const readBytes = (bits: string) => Uint8Array.from(atob(bits), (letter) => letter.charCodeAt(0));

function writeBytes(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}
