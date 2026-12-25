import type { WorldDocument, WorldNode, WorldNodeKind, WorldSettings } from "../nodes";

/// Операції редактора повертають лише те, що змінилося: одна правка — один зворотний крок.
export type NodeEdits = { put?: readonly WorldNode[]; remove?: readonly string[]; settings?: WorldSettings };
export type NodeChange = { id: string; before: WorldNode | null; after: WorldNode | null };
export type WorldStep = { label: string; changes: NodeChange[]; settings?: { before: WorldSettings; after: WorldSettings } };

export type MakeId = (kind: WorldNodeKind | "group" | "level" | "opening") => string;
export const makeRandomId: MakeId = (kind) => `${kind}-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

/// База повертає поля в довільному порядку, тож рядки JSON порівнювати не можна.
export function isSameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || !left || !right || Array.isArray(left) !== Array.isArray(right)) return false;
  const [a, b] = [left as Record<string, unknown>, right as Record<string, unknown>];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) => isSameValue(a[key], b[key]));
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export const sortNodes = (nodes: readonly WorldNode[]) => [...nodes].sort(byId);

export function buildStep(document: WorldDocument, label: string, edits: NodeEdits): WorldStep | null {
  const known = new Map(document.nodes.map((node) => [node.id, node]));
  const removed = new Set(edits.remove);
  const after = new Map((edits.put ?? []).filter(({ id }) => !removed.has(id)).map((node) => [node.id, node]));
  const changes = [
    ...[...after.values()].map((node): NodeChange => ({ id: node.id, before: known.get(node.id) ?? null, after: node })),
    ...[...removed].map((id): NodeChange => ({ id, before: known.get(id) ?? null, after: null })),
  ].filter((change) => !isSameValue(change.before, change.after));
  const settings = edits.settings && !isSameValue(edits.settings, document.settings) ? { before: document.settings, after: edits.settings } : undefined;
  return changes.length || settings ? { label, changes, ...(settings && { settings }) } : null;
}

export function applyStep(document: WorldDocument, step: WorldStep): WorldDocument {
  if (!step.changes.length) return { ...document, settings: step.settings?.after ?? document.settings };
  const touched = new Set(step.changes.map(({ id }) => id));
  const put = step.changes.flatMap(({ after }) => (after ? [after] : []));
  return { settings: step.settings?.after ?? document.settings, nodes: sortNodes([...document.nodes.filter(({ id }) => !touched.has(id)), ...put]) };
}

export const reverseStep = (step: WorldStep): WorldStep => ({
  label: step.label,
  changes: step.changes.map(({ id, before, after }) => ({ id, before: after, after: before })),
  ...(step.settings && { settings: { before: step.settings.after, after: step.settings.before } }),
});

export function applyEdits(document: WorldDocument, edits: NodeEdits): WorldDocument {
  const step = buildStep(document, "", edits);
  return step ? applyStep(document, step) : document;
}

/// Кілька операцій поспіль стають одним кроком скасування.
export function joinEdits(...parts: readonly NodeEdits[]): NodeEdits {
  const put = new Map<string, WorldNode>();
  const remove = new Set<string>();
  let settings: WorldSettings | undefined;
  for (const part of parts) {
    for (const node of part.put ?? []) {
      put.set(node.id, node);
      remove.delete(node.id);
    }
    for (const id of part.remove ?? []) {
      put.delete(id);
      remove.add(id);
    }
    settings = part.settings ?? settings;
  }
  return { put: [...put.values()], remove: [...remove], ...(settings && { settings }) };
}
