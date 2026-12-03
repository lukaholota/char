import { parseTokenPosition, type TokenPosition } from "./game-map";

export type LiveTokenDrag = TokenPosition & { key: string };

export const MAX_LIVE_DRAG_TOKENS = 24;

const TOKEN_KEY = /^(hero|creature)-\d{1,9}$/;
export const isLiveTokenKey = (key: string) => TOKEN_KEY.test(key);

export function parseLiveTokenDrags(raw: unknown): LiveTokenDrag[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_LIVE_DRAG_TOKENS) return null;
  const drags: LiveTokenDrag[] = [];
  for (const item of raw) {
    const key = typeof item === "object" && item !== null ? (item as { key?: unknown }).key : null;
    const at = parseTokenPosition(item);
    if (typeof key !== "string" || !isLiveTokenKey(key) || !at) return null;
    drags.push({ key, ...at });
  }
  return drags;
}

type TokenView = { members: ReadonlyArray<{ heroId: number; token: TokenPosition | null }>; creatures: ReadonlyArray<{ id: number; token: TokenPosition | null }> };

/// Глядач отримує лише рух токенів, які вже бачить: невидимі істоти й сховані герої до гравця не доходять.
export function listTokenPositions(view: TokenView): Map<string, TokenPosition> {
  return new Map([
    ...view.members.flatMap((member) => (member.token ? [[`hero-${member.heroId}`, member.token] as const] : [])),
    ...view.creatures.flatMap((creature) => (creature.token ? [[`creature-${creature.id}`, creature.token] as const] : [])),
  ]);
}
