/// Розвідане: решітка X×Y×Z, біт на клітинку. Порядок клітинок: at = (z * size[1] + level) * size[0] + x.
export type Explored = { size: [number, number, number]; bits: string };
export const EXPLORED_LIMITS = { minSide: 2, maxSide: 128, maxLevels: 48 } as const;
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
  const { size, bits } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(size) || size.length !== 3 || typeof bits !== "string") return null;
  const { minSide, maxSide, maxLevels } = EXPLORED_LIMITS;
  const [x, y, z] = size as unknown[];
  if (!isIntegerWithin(x, minSide, maxSide) || !isIntegerWithin(y, minSide, maxLevels) || !isIntegerWithin(z, minSide, maxSide)) return null;
  /// Довжину звіряємо до розкодування: завеликий рядок не має навіть торкатися памʼяті.
  if (bits.length !== Math.ceil(countBytes([x, y, z]) / 3) * 4 || !BASE64.test(bits)) return null;
  return readBytes(bits).length === countBytes([x, y, z]) ? { size: [x, y, z], bits } : null;
}

/// Розвідане лише додається. Інша решітка — інший простір: стару памʼять на неї не натягнути.
export function mergeExplored(known: Explored | null, added: Explored): Explored {
  if (!known || known.size.some((side, axis) => side !== added.size[axis])) return added;
  const [bytes, others] = [readBytes(known.bits), readBytes(added.bits)];
  return { size: added.size, bits: writeBytes(bytes.map((byte, at) => byte | others[at])) };
}

/// Клітинки — по байту на кожну, ненульове означає «бачив».
export function packExplored(size: Explored["size"], cells: Uint8Array): Explored {
  const bytes = new Uint8Array(countBytes(size));
  cells.forEach((cell, at) => { if (cell) bytes[at >> 3] |= 1 << (at & 7); });
  return { size, bits: writeBytes(bytes) };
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
