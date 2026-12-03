"use client";

import { useEffect, useRef } from "react";
import { isLiveTokenKey, MAX_LIVE_DRAG_TOKENS, type LiveTokenDrag } from "@/rules/live-token-drag";
import { shiftGroup } from "@/rules/map-group";
import type { TokenDrag, TokenGroupBinding } from "./MapTokenSlot";

const SEND_EVERY_MS = 100;

/// Інші бачать, як токен їде під пальцем: кадр не частіше ніж раз на SEND_EVERY_MS; коли палець відпустили — кадр із клітинкою, куди токен ляже.
export function useShareTokenDrag(sessionId: number, drag: TokenDrag | null, group: TokenGroupBinding) {
  const sender = useRef<{ sentAt: number; pending: string | null; landing: string | null; timer: ReturnType<typeof setTimeout> | null }>({ sentAt: 0, pending: null, landing: null, timer: null });
  const latest = useRef({ drag, group });
  latest.current = { drag, group };
  const motion = drag ? JSON.stringify([drag.key, drag.from, drag.to, drag.at]) : null;

  useEffect(() => {
    const state = sender.current;
    const { drag, group } = latest.current;
    const body = drag ? serializeDrags(collectDraggedTokens({ ...drag, to: drag.at ?? drag.to }, group)) : null;
    const next = body ?? state.landing;
    state.landing = drag && body ? serializeDrags(collectDraggedTokens(drag, group)) : null;
    if (!next) return;
    state.pending = next;
    if (state.timer) return;
    const flush = () => {
      state.timer = null;
      if (!state.pending) return;
      void fetch(`/api/game-sessions/${sessionId}/drag`, { method: "POST", headers: { "content-type": "application/json" }, body: state.pending }).catch(() => undefined);
      state.pending = null;
      state.sentAt = Date.now();
    };
    const wait = state.sentAt + SEND_EVERY_MS - Date.now();
    if (wait <= 0) flush();
    else state.timer = setTimeout(flush, wait);
  }, [motion, sessionId]);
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
