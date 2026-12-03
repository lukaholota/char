"use client";

import { create } from "zustand";
import type { TokenPosition } from "@/rules/game-map";
import { listTokenPositions, type LiveTokenDrag } from "@/rules/live-token-drag";
import { isSamePoint } from "@/rules/map-strokes";
import { useGameSessionLiveStore } from "./game-session-live-store";

/// Обірване перетягування (вкладку закрили, звʼязок упав) не тримає токен у повітрі довше за це.
const LIVE_DRAG_MS = 2500;

export const useLiveTokenDrags = create<Record<string, TokenPosition>>(() => ({}));
const dropTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function showLiveTokenDrags(sessionId: number, drags: LiveTokenDrag[]) {
  if (useGameSessionLiveStore.getState().sessionId !== sessionId) return;
  for (const { key } of drags) {
    clearTimeout(dropTimers.get(key));
    dropTimers.set(key, setTimeout(() => dropLiveTokenDrags([key]), LIVE_DRAG_MS));
  }
  useLiveTokenDrags.setState(Object.fromEntries(drags.map(({ key, x, y }) => [key, { x, y }])));
}

function dropLiveTokenDrags(keys: string[]) {
  if (!keys.length) return;
  keys.forEach((key) => {
    clearTimeout(dropTimers.get(key));
    dropTimers.delete(key);
  });
  useLiveTokenDrags.setState((drags) => Object.fromEntries(Object.entries(drags).filter(([key]) => !keys.includes(key))), true);
}

/// Хід, що приземлився на сервері, замінює живу позицію одразу, а зміна кімнати чи сцени скидає все.
useGameSessionLiveStore.subscribe((state, previous) => {
  if (state.view === previous.view) return;
  const keys = Object.keys(useLiveTokenDrags.getState());
  if (!keys.length) return;
  if (!state.view || !previous.view || state.view.id !== previous.view.id || state.view.viewedSceneId !== previous.view.viewedSceneId) return dropLiveTokenDrags(keys);
  const [before, next] = [listTokenPositions(previous.view), listTokenPositions(state.view)];
  dropLiveTokenDrags(keys.filter((key) => !isSameSpot(before.get(key), next.get(key))));
});

const isSameSpot = (a: TokenPosition | undefined, b: TokenPosition | undefined) => a === b || (a !== undefined && b !== undefined && isSamePoint(a, b));
