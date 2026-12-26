import { listPullableKeys } from "../links";
import type { WorldNode } from "../nodes";
import type { NodeEdits } from "./document";

/// Id зони, ключ дверей, люка чи лампи або номер сцени.
type Link = string | number;
const listLinkable = (node: WorldNode): string[] => (node.kind === "zone" ? [node.id] : listPullableKeys(node));

/// Той самий вузол, якщо прибирати нема чого. Важіль без жодної речі лишається важелем.
function clearLinks(node: WorldNode, isLost: (link: Link) => boolean): WorldNode {
  if (node.kind === "zone" && node.target) {
    const { target, ...rest } = node;
    return isLost("zone" in target ? target.zone : target.scene) ? rest : node;
  }
  return node.kind === "prop" && node.pulls?.some(isLost) ? { ...node, pulls: node.pulls.filter((key) => !isLost(key)) } : node;
}

/// Прибрали зону, двері, люк чи лампу — посилання на них зникають у тій самій правці, тож і повертаються разом.
export function followLinks(nodes: readonly WorldNode[], edits: NodeEdits): NodeEdits {
  const put = new Map((edits.put ?? []).map((node) => [node.id, node]));
  const removed = new Set(edits.remove);
  const kept = new Set([...put.values()].flatMap(listLinkable));
  const lost = new Set<Link>(nodes.filter(({ id }) => put.has(id) || removed.has(id)).flatMap(listLinkable).filter((key) => !kept.has(key)));
  if (!lost.size) return edits;
  for (const node of [...nodes.filter(({ id }) => !put.has(id) && !removed.has(id)), ...put.values()]) {
    const cleared = clearLinks(node, (link) => lost.has(link));
    if (cleared !== node) put.set(node.id, cleared);
  }
  return { ...edits, put: [...put.values()] };
}

/// Заготовка з іншого світу: того, на що вона посилалася назовні, тут немає. `cleared` — у кого забрали ціль.
export function dropLostLinks(copies: readonly WorldNode[], nodes: readonly WorldNode[], scenes: readonly number[]): { put: WorldNode[]; cleared: WorldNode[] } {
  const known = new Set<Link>([...[...nodes, ...copies].flatMap(listLinkable), ...scenes]);
  const put = copies.map((node) => clearLinks(node, (link) => !known.has(link)));
  return { put, cleared: put.filter((node, index) => node !== copies[index]) };
}
