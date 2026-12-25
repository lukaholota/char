import type { WorldNode } from "../nodes";
import type { DraftEdit, DraftNode } from "../protocol";
import { isSameValue, sortNodes } from "./document";

/// Те, що востаннє підтвердив сервер: від нього рахуються і правки, і конфлікти.
export type DraftBase = ReadonlyMap<string, DraftNode>;
export const buildDraftBase = (nodes: readonly DraftNode[]): DraftBase => new Map(nodes.map((node) => [node.doc.id, node]));

export type NodeConflict = { id: string; mine: WorldNode | null; theirs: WorldNode | null };

/// Вузли в конфлікті чекають рішення майстра й на сервер не йдуть.
export function listDraftEdits(base: DraftBase, nodes: readonly WorldNode[], waiting: ReadonlySet<string> = new Set()): DraftEdit[] {
  const mine = new Set(nodes.map(({ id }) => id));
  const put = nodes
    .filter((node) => !waiting.has(node.id) && !isSameValue(base.get(node.id)?.doc ?? null, node))
    .map((node): DraftEdit => ({ nodeId: node.id, baseRevision: base.get(node.id)?.revision ?? null, doc: node }));
  const removed = [...base.values()]
    .filter(({ doc }) => !mine.has(doc.id) && !waiting.has(doc.id))
    .map(({ revision, doc }): DraftEdit => ({ nodeId: doc.id, baseRevision: revision, doc: null }));
  return [...put, ...removed];
}

export function acceptSaved(base: DraftBase, edits: readonly DraftEdit[], draftRevision: number): DraftBase {
  const next = new Map(base);
  for (const { nodeId, doc } of edits) {
    if (doc) next.set(nodeId, { revision: draftRevision, doc });
    else next.delete(nodeId);
  }
  return next;
}

/// Запит міг дійти, а відповідь — ні: свою ж версію на сервері впізнаємо за надісланим, і вона не чужа.
export function claimSent(base: DraftBase, sent: readonly DraftEdit[], remote: DraftBase): DraftBase {
  const next = new Map(base);
  for (const { nodeId, doc } of sent) {
    const theirs = remote.get(nodeId);
    if (!isSameValue(theirs?.doc ?? null, doc)) continue;
    if (theirs) next.set(nodeId, theirs);
    else next.delete(nodeId);
  }
  return next;
}

export type DraftMerge = { nodes: WorldNode[]; base: DraftBase; conflicts: NodeConflict[]; changed: string[] };

/// Тристороннє зведення: чужі зміни беремо самі, а де змінили обоє — лишаємо моє на екрані й питаємо.
export function mergeRemoteDraft(base: DraftBase, nodes: readonly WorldNode[], remote: readonly DraftNode[], open: readonly NodeConflict[] = []): DraftMerge {
  const mine = new Map(nodes.map((node) => [node.id, node]));
  const theirs = new Map(remote.map((node) => [node.doc.id, node.doc]));
  const merged: WorldNode[] = [];
  const conflicts: NodeConflict[] = [];
  const changed: string[] = [];
  const waiting = new Set(open.map(({ id }) => id));
  for (const id of new Set([...mine.keys(), ...theirs.keys(), ...base.keys()])) {
    const [was, my, their] = [base.get(id)?.doc ?? null, mine.get(id) ?? null, theirs.get(id) ?? null];
    const isMineChanged = waiting.has(id) || !isSameValue(was, my);
    const kept = isMineChanged || isSameValue(my, their) ? my : their;
    if (kept) merged.push(kept);
    if (kept !== my) changed.push(id);
    if (isMineChanged && !isSameValue(my, their) && (waiting.has(id) || !isSameValue(was, their))) conflicts.push({ id, mine: my, theirs: their });
  }
  return { nodes: sortNodes(merged), base: buildDraftBase(remote), conflicts, changed };
}

export type ConflictChoice = "mine" | "theirs" | "both";

/// «Обидва» лишає чужий варіант на місці, а мій додає копією з новим id.
export function resolveConflict(nodes: readonly WorldNode[], conflict: NodeConflict, choice: ConflictChoice, newId: string): WorldNode[] {
  if (choice === "mine") return [...nodes];
  const rest = nodes.filter(({ id }) => id !== conflict.id);
  const copy = choice === "both" && conflict.mine ? [{ ...conflict.mine, id: newId }] : [];
  return sortNodes([...rest, ...(conflict.theirs ? [conflict.theirs] : []), ...copy]);
}
