import type { WorldDocument, WorldNode, WorldRuntime } from "../nodes";

/// Світ, у який грають: hidden — вузли, які майстер сховав; у nodes їх немає ні для кого.
export type PlayedWorld = WorldDocument & { hidden: readonly WorldNode[] };
/// group null — сховані вузли, що до жодної групи не належать.
export type HiddenGroup = { group: string | null; count: number };

export const isNodeHidden = ({ id, group }: Pick<WorldNode, "id" | "group">, { hidden }: Pick<WorldRuntime, "hidden">) =>
  hidden !== undefined && (hidden.nodes.includes(id) || (group !== undefined && hidden.groups.includes(group)));

export function splitHidden({ settings, nodes }: WorldDocument, runtime: WorldRuntime): PlayedWorld {
  const hidden = nodes.filter((node) => isNodeHidden(node, runtime));
  return { settings, nodes: hidden.length ? nodes.filter((node) => !isNodeHidden(node, runtime)) : nodes, hidden };
}

export function dropHidden(document: WorldDocument, runtime: WorldRuntime): WorldDocument {
  const { settings, nodes } = splitHidden(document, runtime);
  return nodes === document.nodes ? document : { settings, nodes };
}

export function listHiddenGroups(hidden: readonly WorldNode[]): HiddenGroup[] {
  const counts = new Map<string | null, number>();
  for (const { group = null } of hidden) counts.set(group, (counts.get(group) ?? 0) + 1);
  return [...counts].map(([group, count]) => ({ group, count })).sort((one, other) => (one.group ?? "").localeCompare(other.group ?? "", "uk"));
}

/// Нова версія могла перейменувати чи розібрати сховану групу. Усе, що було сховане, лишається схованим, хоч би разом із ним зникло й зайве.
export function carryHidden(runtime: WorldRuntime, before: readonly WorldNode[], after: readonly WorldNode[]): WorldRuntime {
  const known = new Set(before.filter((node) => isNodeHidden(node, runtime)).map(({ id }) => id));
  const shown = after.filter((node) => known.has(node.id) && !isNodeHidden(node, runtime));
  if (!shown.length) return runtime;
  const { groups, nodes } = runtime.hidden ?? { groups: [], nodes: [] };
  return {
    ...runtime,
    hidden: {
      groups: [...new Set([...groups, ...shown.flatMap(({ group }) => group ?? [])])],
      nodes: [...nodes, ...shown.flatMap(({ id, group }) => (group === undefined ? [id] : []))],
    },
  };
}

export const hideGroup = (runtime: WorldRuntime, group: string): WorldRuntime =>
  ({ ...runtime, hidden: { groups: [...new Set([...(runtime.hidden?.groups ?? []), group])], nodes: runtime.hidden?.nodes ?? [] } });

export function showGroup(runtime: WorldRuntime, group: string | null, hidden: readonly WorldNode[]): WorldRuntime {
  if (!runtime.hidden) return runtime;
  const returned = new Set(hidden.filter((node) => (node.group ?? null) === group).map(({ id }) => id));
  const groups = runtime.hidden.groups.filter((known) => known !== group);
  const nodes = runtime.hidden.nodes.filter((id) => !returned.has(id));
  const { hidden: _hidden, ...rest } = runtime;
  return groups.length || nodes.length ? { ...rest, hidden: { groups, nodes } } : rest;
}
