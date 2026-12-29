"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AimSpending } from "@/lib/stores/diceUIStore";
import { toEntitySlug } from "@/lib/slug-utils";
import { isLeapSpell } from "@/rules/world3d/combat/leap";
import type { GameSessionView } from "@/server/db/game-sessions";
import { findMapRoomId, showMapForPicking } from "./area-cast";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { findMasterCaster } from "./master-caster";
import { isWorldOpen } from "./open-room-roll";

/// Без spending слот уже не повернути, тож вибір місця можна відкласти, доки триває той самий хід.
export type LeapCast = { roomId: number; spell: string; name: string; turnId: string | null; isPicking: boolean; casterPersId?: number; spending?: AimSpending };

/// Перезавантаження закриває вибір і повертає слот. Коли вкладку вбила система чи сервер ще відповідав, лишається збережений вибір.
export const useLeapCastStore = create<{ cast: LeapCast | null }>()(persist((): { cast: LeapCast | null } => ({ cast: null }), { name: "holota-leap-cast", storage: createJSONStorage(() => sessionStorage), partialize: ({ cast }) => ({ cast: cast && { ...cast, spending: undefined } }) }));

/// «Туманний крок» та інші перенесення з листа одразу просять місце у 3D-світі. На пласкій мапі токен переставляють рукою.
export function startLeapCast(spellEngName: string | null | undefined, name: string, spending?: AimSpending): boolean {
  const { view } = useGameSessionLiveStore.getState();
  const spell = toEntitySlug(spellEngName ?? "");
  if (!isLeapSpell(spell) || !view || findMapRoomId() === null || !isWorldOpen()) return false;
  const casterPersId = findMasterCaster(view);
  if (casterPersId === null) return false;
  cancelLeapCast();
  useLeapCastStore.setState({ cast: { roomId: view.id, spell, name: name.replace(/\s*\[[^\]]+\]$/u, ""), turnId: findTurnId(view), isPicking: true, casterPersId, spending } });
  showMapForPicking();
  return true;
}

export const setLeapPicking = (isPicking: boolean) => useLeapCastStore.setState(({ cast }) => ({ cast: cast && { ...cast, isPicking } }));
/// Героя перенесено: витрачене лишається витраченим.
export const keepLeapCast = () => takeLeapCast()?.keep?.();
/// Місця так і не обрали: витрачене повертається.
export const cancelLeapCast = () => takeLeapCast()?.giveBack();

function takeLeapCast() {
  const { cast } = useLeapCastStore.getState();
  useLeapCastStore.setState({ cast: null });
  return cast?.spending;
}

/// Поза боєм ходу немає, тож вибір чекає скільки треба.
export const isLeapOver = ({ turnId }: LeapCast, view: GameSessionView) => turnId !== null && turnId !== findTurnId(view);

const findTurnId = ({ combat }: GameSessionView) => (combat ? `${combat.round}:${combat.currentId}` : null);
