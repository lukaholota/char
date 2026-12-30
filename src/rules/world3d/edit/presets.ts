import type { WorldDocument, WorldNode, WorldNodeKind } from "../nodes";
import { parseWorldNode } from "../parse";
import type { Vec3Mm } from "../units";
import { ensureLevel } from "./building";
import type { MakeId, NodeEdits } from "./document";
import { findPivot } from "./node-box";
import { duplicateNodes, nameNextGroup } from "./transform";

export const KIND_NAMES: Record<WorldNodeKind, string> = {
  terrain: "Земля", hollow: "Порожнина", cut: "Виїмка", water: "Рідина", slab: "Перекриття", wall: "Стіна", stairs: "Сходи", ladder: "Драбина", roof: "Дах", bridge: "Міст",
  block: "Блок", hatch: "Люк", prop: "Предмет", light: "Світло", zone: "Зона", asset: "Власна модель",
};

/// Заготовка — це названа група в самій сцені: вона видна в дереві, зберігається з чернеткою й ставиться копією.
export type Preset = { group: string; count: number };

export function listPresets(nodes: readonly WorldNode[]): Preset[] {
  const counts = new Map<string, number>();
  for (const { group } of nodes) if (group) counts.set(group, (counts.get(group) ?? 0) + 1);
  return [...counts].map(([group, count]) => ({ group, count })).sort((a, b) => a.group.localeCompare(b.group, "uk"));
}

export function placeCopy(source: readonly WorldNode[], at: Vec3Mm, taken: readonly WorldNode[], makeId: MakeId): WorldNode[] {
  const [x, , z] = findPivot(source);
  const pivot: Vec3Mm = [x, findFoot(source), z];
  const groups = new Set(taken.flatMap(({ group }) => (group ? [group] : [])));
  return duplicateNodes(source, [at[0] - pivot[0], at[1] - pivot[1], at[2] - pivot[2]], makeId, (group) => {
    const name = groups.has(group) ? nameNextGroup(group, groups) : group;
    groups.add(name);
    return name;
  });
}

/// Копія стає на землю порогом, а не дном погреба чи нижнім краєм зони.
function findFoot(nodes: readonly WorldNode[]): number {
  const pitTops = nodes.flatMap((node) => (node.kind === "cut" ? [node.at[1] + node.size[1]] : []));
  const walls = nodes.filter((node) => node.kind === "wall" && pitTops.every((top) => node.at[1] + node.size[1] > top));
  if (walls.length) return Math.min(...walls.map(({ at }) => at[1]));
  const things = nodes.filter(({ kind }) => kind !== "zone" && kind !== "cut");
  return findPivot(things.length ? things : nodes)[1];
}

const STOREY_MM = 3048;
/// Поверхи копії стають поверхами цієї сцени: чужий рівень не вибрати ні в кнопках, ні в розрізі.
export function placeAssembly(document: WorldDocument, source: readonly WorldNode[], at: Vec3Mm, makeId: MakeId): NodeEdits {
  const copy = placeCopy(source, at, document.nodes, makeId);
  const known = new Set(document.settings.levels.map(({ id }) => id));
  const levels = new Map<string, string | undefined>();
  const floors = [...new Set(copy.flatMap(({ level }) => level ?? []))].map((level) => ({ level, y: Math.min(...copy.flatMap((node) => (node.kind === "slab" && node.level === level ? [node.at[1]] : []))) }));
  let { settings } = document;
  for (const { level, y } of floors.sort((a, b) => a.y - b.y)) {
    if (y === Infinity) { levels.set(level, known.has(level) ? level : undefined); continue; }
    const walls = copy.flatMap((node) => (node.kind === "wall" && node.top !== "rail" && Math.abs(node.at[1] - y) < 300 ? [node.size[1]] : []));
    const ensured = ensureLevel(settings, y, Math.max(...walls, STOREY_MM), makeId);
    settings = ensured.settings;
    levels.set(level, ensured.levelId);
  }
  const put = copy.map((node): WorldNode => {
    const { level: old, ...rest } = node;
    const level = old && levels.get(old);
    return (level ? { ...rest, level } : rest) as WorldNode;
  });
  return { put, ...(settings !== document.settings && { settings }) };
}

const CLIPBOARD_MARK = "holota-world-1";
export const packNodes = (nodes: readonly WorldNode[]) => JSON.stringify({ mark: CLIPBOARD_MARK, nodes });

export type ReadNodes = { nodes: WorldNode[]; broken: string[] };
/// Що не розібралося, названо, а не викинуто: інакше збірка мовчки втратила б стіну.
export function readNodes(values: readonly unknown[]): ReadNodes {
  const read = values.map((value) => ({ value, node: parseWorldNode(value) }));
  return { nodes: read.flatMap(({ node }) => (node ? [node] : [])), broken: read.flatMap(({ node, value }) => (node ? [] : [nameBroken(value)])) };
}

function nameBroken(value: unknown): string {
  const { name, kind } = (value ?? {}) as { name?: unknown; kind?: WorldNodeKind };
  return (typeof name === "string" && name.trim().slice(0, 80)) || (kind && KIND_NAMES[kind]) || "Невідомий предмет";
}

const NOTHING: ReadNodes = { nodes: [], broken: [] };
/// Буфер приходить ззовні, тож кожен вузол проходить той самий розбір, що й на сервері.
export function unpackNodes(text: string | null): ReadNodes {
  if (!text) return NOTHING;
  try {
    const packed = JSON.parse(text) as { mark?: unknown; nodes?: unknown };
    if (packed.mark !== CLIPBOARD_MARK || !Array.isArray(packed.nodes)) return NOTHING;
    return readNodes(packed.nodes);
  } catch {
    return NOTHING;
  }
}
