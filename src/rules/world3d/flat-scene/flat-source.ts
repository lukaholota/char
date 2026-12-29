import { hashId } from "../broken-top";
import type { MakeId } from "../edit/document";
import type { FlatPoint } from "../edit/outline";
import type { WallNode, WorldNode } from "../nodes";
import { rotateFlat } from "../units";
import type { MapSize } from "./map-size";
import type { FlatScene, FlatTaken } from "./scene";

/// row — річ 2D-мапи, з якої вийшов вузол: `o` і `l` з номером предмета чи світла, `t` з ключем підлоги.
/// Стіни впізнаємо за місцем: 2D-редактор після кожної правки дає стіні новий номер, а в намальованих «Місцевістю» номера немає.
export type MakeRowId = (kind: Parameters<MakeId>[0], row?: string) => string;
/// Шари, які 3D-сцена додала сама: у 2D таких речей немає, тож і питати про них майстра нічого.
export const OWN_LAYERS = { ceiling: "+ceiling", torch: "+torch", rubble: "+rubble" } as const;
export const isOwnLayer = (key: string) => key.startsWith("+");

const LEAST_SHARE = 0.3;
const ASIDE_MM = 300;

export const printValue = (value: unknown): string => hashId(JSON.stringify(value, sortFields)).toString(36);

/// База повертає поля в довільному порядку.
function sortFields(_: string, value: unknown): unknown {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value;
}

/// Група, поверх, замок і відчинені двері — справа 3D-сцени: вони не роблять річ зміненою.
export function printNode(node: WorldNode): string {
  const look = { ...node, id: undefined, group: undefined, level: undefined, isLocked: undefined };
  return printValue(node.kind === "wall" ? { ...look, openings: node.openings.map((opening) => ({ ...opening, id: undefined, isOpen: undefined })) } : look);
}

/// Вхід героїв сюди не йде: у 2D герої ходять щохвилини.
export function buildTaken(nodes: readonly WorldNode[], rows: ReadonlyMap<string, string>, scene: FlatScene, size: MapSize): FlatTaken[] {
  const prints = printRows(scene, size);
  return nodes.flatMap((node): FlatTaken[] => {
    const key = node.kind === "wall" ? buildWallKey(node) : node.kind === "terrain" ? node.id : rows.get(node.id);
    return key ? [[node.id, key, printNode(node), prints.get(node.kind === "wall" || node.kind === "terrain" ? node.kind : key) ?? ""]] : [];
  });
}

function printRows({ walls, terrain, lights, objects, grid }: FlatScene, size: MapSize): Map<string, string> {
  const drawn = walls.map(({ kind, points, lock, isCurtained }) => ({ kind, points, lock, isCurtained }));
  return new Map([
    ["wall", printValue([drawn, terrain, size])],
    ["terrain", printValue([terrain, size])],
    ...terrain.map((item) => [`t${item.id}`, printValue([item, size])] as const),
    ...lights.map(({ id, ...light }) => [`l${id}`, printValue([light, size])] as const),
    ...objects.map(({ id, ...object }) => [`o${id}`, printValue([{ ...object, art: undefined }, size, grid?.columns])] as const),
  ]);
}

function buildWallKey({ at, yaw, size }: WallNode): string {
  const { x, z } = rotateFlat(size[0] / 2, 0, yaw);
  return `w${[at[0] - x, at[2] - z, at[0] + x, at[2] + z].map(Math.round).join(",")}`;
}

/// Ключ нової стіни → ключ тієї самої стіни минулого разу: вони лежать на одній лінії й найбільше збігаються.
export function matchWalls(before: readonly string[], now: readonly string[]): Map<string, string> {
  const old = before.map((key) => ({ key, line: readLine(key) }));
  const pairs = now.flatMap((key) => { const line = readLine(key); return old.map((wall) => ({ now: key, before: wall.key, share: findCommonShare(wall.line, line) })); });
  const [found, used] = [new Map<string, string>(), new Set<string>()];
  for (const pair of pairs.filter(({ share }) => share >= LEAST_SHARE).sort((a, b) => b.share - a.share)) {
    if (found.has(pair.now) || used.has(pair.before)) continue;
    found.set(pair.now, pair.before);
    used.add(pair.before);
  }
  return found;
}

type Line = { from: FlatPoint; to: FlatPoint };
export const isWallKey = (key: string) => key.startsWith("w");
function readLine(key: string): Line {
  const [ax, az, bx, bz] = key.slice(1).split(",").map(Number);
  return { from: [ax, az], to: [bx, bz] };
}

/// Спільна довжина як частка довшої стіни; 0 — стіни не на одній лінії.
function findCommonShare({ from, to }: Line, other: Line): number {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const [ux, uz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const ends = [other.from, other.to].map(([x, z]) => ({ along: (x - from[0]) * ux + (z - from[1]) * uz, aside: Math.abs((z - from[1]) * ux - (x - from[0]) * uz) }));
  if (ends.some(({ aside }) => aside > ASIDE_MM)) return 0;
  const [start, end] = ends.map(({ along }) => along).sort((a, b) => a - b);
  return Math.max(0, Math.min(length, end) - Math.max(0, start)) / Math.max(length, end - start);
}
