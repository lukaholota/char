"use client";

import { create } from "zustand";
import type { MapRuler } from "@/rules/map-ruler";
import { useGameSessionLiveStore } from "./game-session-live-store";

/// Автор повторює лінійку, поки вона на мапі, тож обірвана (вкладку закрили) зникає сама.
export const LIVE_RULER_REPEAT_MS = 10_000;
const LIVE_RULER_MS = LIVE_RULER_REPEAT_MS * 2.5;

export const useLiveRulers = create<Record<number, MapRuler>>(() => ({}));
const dropTimers = new Map<number, ReturnType<typeof setTimeout>>();

export function showLiveRuler(sessionId: number, userId: number, ruler: MapRuler | null) {
  if (useGameSessionLiveStore.getState().sessionId !== sessionId) return;
  clearTimeout(dropTimers.get(userId));
  if (!ruler) return dropLiveRuler(userId);
  dropTimers.set(userId, setTimeout(() => dropLiveRuler(userId), LIVE_RULER_MS));
  useLiveRulers.setState({ [userId]: ruler });
}

function dropLiveRuler(userId: number) {
  clearTimeout(dropTimers.get(userId));
  dropTimers.delete(userId);
  useLiveRulers.setState((rulers) => Object.fromEntries(Object.entries(rulers).filter(([key]) => Number(key) !== userId)), true);
}

useGameSessionLiveStore.subscribe(({ view }, { view: previous }) => {
  if (view?.id === previous?.id && view?.viewedSceneId === previous?.viewedSceneId) return;
  Object.keys(useLiveRulers.getState()).forEach((userId) => dropLiveRuler(Number(userId)));
});
