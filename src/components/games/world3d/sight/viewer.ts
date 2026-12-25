import { isTokenHiddenFromViewer } from "@/rules/token-conditions";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { GameSessionView } from "@/server/db/game-sessions";

export type SightViewer = { key: string; userId: number; eyeKeys: string[]; isMasterLooking: boolean };

const buildHeroKey = ({ heroId }: { heroId: number }) => `hero:${heroId}`;

/// Чиїми очима дивиться цей екран. Гравець — своїх героїв, глядач без героя — партії, майстер — лише того, у чиї очі ввійшов.
export function findSightViewer(view: Pick<GameSessionView, "members" | "myUserId" | "myRole">, eyesKey: string | null): SightViewer | null {
  if (view.myRole === "GM") {
    const member = view.members.find((candidate) => buildHeroKey(candidate) === eyesKey);
    return member ? { key: buildHeroKey(member), userId: member.userId, eyeKeys: [buildHeroKey(member)], isMasterLooking: true } : null;
  }
  const heroes = view.members.filter(({ role, persId }) => role === "PLAYER" && persId !== null);
  const own = heroes.filter(({ userId }) => userId === view.myUserId);
  return { key: `user:${view.myUserId}`, userId: view.myUserId, eyeKeys: (own.length ? own : heroes).map(buildHeroKey), isMasterLooking: false };
}

type PeopleView = Pick<GameSessionView, "members" | "creatures">;

/// Свої завжди на видноті, невидимі для чужих — ніколи; решту вирішують очі.
export function findActorShowing({ members, creatures }: PeopleView, { userId, eyeKeys }: SightViewer, key: string): "always" | "never" | "bySight" {
  const member = members.find((candidate) => buildHeroKey(candidate) === key);
  const creature = creatures.find(({ id }) => `creature:${id}` === key);
  const owner = member ?? members.find(({ heroId }) => heroId === creature?.controllerHeroId) ?? null;
  if (eyeKeys.includes(key) || owner?.userId === userId) return "always";
  return isTokenHiddenFromViewer({ userId, isGm: false }, owner, (member ?? creature)?.conditions.conditions ?? []) ? "never" : "bySight";
}

/// Проєкція створює нові обʼєкти; незмінні вузли беремо зі старого документа, щоб квартали світу не перебудовувались.
export function keepSameNodes(shown: WorldDocument, original: WorldDocument): WorldDocument {
  const byId = new Map(original.nodes.map((node) => [node.id, node]));
  const nodes = shown.nodes.map((node) => {
    const before = byId.get(node.id);
    return !before || (node.kind === "wall" && before.kind === "wall" && node.openings.length !== before.openings.length) ? node : before;
  });
  return { settings: shown.settings, nodes };
}
