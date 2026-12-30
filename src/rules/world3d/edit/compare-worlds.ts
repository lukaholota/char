import type { WorldDocument, WorldNode } from "../nodes";
import { isSameValue } from "./document";

export type WorldChanges = { added: WorldNode[]; changed: WorldNode[]; removed: WorldNode[]; hasSettings: boolean };

/// added і changed — вузли з after, removed — з before.
export function compareWorlds(before: WorldDocument, after: WorldDocument): WorldChanges {
  const known = new Map(before.nodes.map((node) => [node.id, node]));
  const kept = new Set(after.nodes.map(({ id }) => id));
  return {
    added: after.nodes.filter(({ id }) => !known.has(id)),
    changed: after.nodes.filter((node) => known.has(node.id) && !isSameValue(known.get(node.id), node)),
    removed: before.nodes.filter(({ id }) => !kept.has(id)),
    hasSettings: !isSameValue(before.settings, after.settings),
  };
}

export const countChanges = ({ added, changed, removed, hasSettings }: WorldChanges): number => added.length + changed.length + removed.length + (hasSettings ? 1 : 0);
