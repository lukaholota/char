"use client";

import { create } from "zustand";
import type { AimSpending } from "@/lib/stores/diceUIStore";
import { isSummonSpell } from "@/rules/summon-spells";
import { findMapRoomId, showMapForPicking } from "./area-cast";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { isWorldOpen } from "./open-room-roll";

type SummonCast = { sessionId: number; spellEngName: string; spending?: AimSpending };

export const useSummonCastStore = create<{ cast: SummonCast | null }>(() => ({ cast: null }));

/// Каст фамільяра чи духа з листа гравця одразу відкриває на мапі «Виклик» з цим заклинанням. У 3D-світі цієї панелі немає.
export function startSummonCast(spellEngName: string | null | undefined, spending?: AimSpending): boolean {
  const sessionId = findMapRoomId();
  const isPlayer = useGameSessionLiveStore.getState().view?.myRole !== "GM";
  if (!spellEngName || !isSummonSpell(spellEngName) || sessionId === null || !isPlayer || isWorldOpen()) return false;
  cancelSummonCast();
  useSummonCastStore.setState({ cast: { sessionId, spellEngName, spending } });
  showMapForPicking();
  return true;
}

/// Закриває виклик без істоти й повертає витрачене на закляття.
export function cancelSummonCast() {
  const { cast } = useSummonCastStore.getState();
  useSummonCastStore.setState({ cast: null });
  cast?.spending?.giveBack();
}

/// Поки сервер відповідає, закрита панель слот не повертає: істота могла вже стати на мапу.
export function holdSummonCast() {
  const { cast } = useSummonCastStore.getState();
  if (!cast) return { keep: () => undefined, release: () => undefined };
  const { spending, ...sent } = cast;
  useSummonCastStore.setState({ cast: sent });
  return {
    keep: () => spending?.keep?.(),
    release: () => (useSummonCastStore.getState().cast === sent ? useSummonCastStore.setState({ cast }) : spending?.giveBack()),
  };
}
