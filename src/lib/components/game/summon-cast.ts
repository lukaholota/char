"use client";

import { create } from "zustand";
import type { AimSpending } from "@/lib/stores/diceUIStore";
import { isSummonSpell } from "@/rules/summon-spells";
import { findMapRoomId, showMapForPicking } from "./area-cast";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { findMasterCaster } from "./master-caster";
import { findOwnSheetPersId } from "./own-sheet-hero";

type SummonCast = { sessionId: number; spellEngName: string; casterPersId?: number; sheetPersId?: number; spending?: AimSpending };

export const useSummonCastStore = create<{ cast: SummonCast | null }>(() => ({ cast: null }));

/// Каст фамільяра чи духа з листа одразу відкриває «Виклик» з цим заклинанням: на мапі чи в картці героя у 3D-світі.
export function startSummonCast(spellEngName: string | null | undefined, spending?: AimSpending): boolean {
  const sessionId = findMapRoomId();
  const { view } = useGameSessionLiveStore.getState();
  const casterPersId = view ? findMasterCaster(view) : undefined;
  if (!spellEngName || !isSummonSpell(spellEngName) || sessionId === null || casterPersId === null) return false;
  cancelSummonCast();
  useSummonCastStore.setState({ cast: { sessionId, spellEngName, casterPersId, sheetPersId: findOwnSheetPersId(view), spending } });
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
