"use client";

import { useEffect, useRef } from "react";
import { isLiveTokenKey, MAX_LIVE_DRAG_TOKENS, type LiveTokenDrag } from "@/rules/live-token-drag";
import { shiftGroup } from "@/rules/map-group";
import type { TokenDrag, TokenGroupBinding } from "./MapTokenSlot";
import { useLiveSender } from "./use-live-sender";

/// Інші бачать, як токен їде під пальцем: коли палець відпустили — кадр із клітинкою, куди токен ляже.
export function useShareTokenDrag(sessionId: number, drag: TokenDrag | null, group: TokenGroupBinding) {
  const send = useLiveSender(`/api/game-sessions/${sessionId}/drag`);
  const landing = useRef<string | null>(null);
  const latest = useRef({ drag, group });
  latest.current = { drag, group };
  const motion = drag ? JSON.stringify([drag.key, drag.from, drag.to, drag.at]) : null;

  useEffect(() => {
    const { drag, group } = latest.current;
    const body = drag ? serializeDrags(collectDraggedTokens({ ...drag, to: drag.at ?? drag.to }, group)) : null;
    const next = body ?? landing.current;
    landing.current = drag && body ? serializeDrags(collectDraggedTokens(drag, group)) : null;
    if (next) send(next);
  }, [motion, send]);
}

const serializeDrags = (drags: LiveTokenDrag[]) => (drags.length ? JSON.stringify(drags) : null);

export function collectDraggedTokens(drag: Pick<TokenDrag, "key" | "from" | "to">, group: TokenGroupBinding): LiveTokenDrag[] {
  const { from, to } = drag;
  if (!from || !to) return [];
  const leader = { key: drag.key, ...to };
  if (!group.isGrouped(drag.key)) return [leader];
  const followers = group.findMembers().filter((member) => member.key !== drag.key && isLiveTokenKey(member.key));
  return [leader, ...shiftGroup(followers, { x: to.x - from.x, y: to.y - from.y }).map(({ key, next }) => ({ key, ...next }))].slice(0, MAX_LIVE_DRAG_TOKENS);
}
