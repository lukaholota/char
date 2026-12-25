"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { toEntitySlug } from "@/lib/slug-utils";
import { isLeapSpell } from "@/rules/world3d/combat/leap";
import type { GameSessionView } from "@/server/db/game-sessions";
import { findMapRoomId, showMapForPicking } from "./area-cast";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { isWorldOpen } from "./open-room-roll";

/// Комірку вже списано: вибір місця можна відкласти, доки триває той самий хід.
export type LeapCast = { roomId: number; spell: string; name: string; turnId: string | null; isPicking: boolean };

/// Перезавантаження сторінки комірки не поверне, тож і вибір місця має його пережити.
export const useLeapCastStore = create<{ cast: LeapCast | null }>()(persist((): { cast: LeapCast | null } => ({ cast: null }), { name: "holota-leap-cast", storage: createJSONStorage(() => sessionStorage) }));

/// «Туманний крок» та інші перенесення з листа одразу просять місце у 3D-світі. На пласкій мапі токен переставляють рукою.
export function startLeapCast(spellEngName: string | null | undefined, name: string): boolean {
  const { view } = useGameSessionLiveStore.getState();
  const spell = toEntitySlug(spellEngName ?? "");
  if (!isLeapSpell(spell) || !view || view.myRole === "GM" || findMapRoomId() === null || !isWorldOpen()) return false;
  useLeapCastStore.setState({ cast: { roomId: view.id, spell, name: name.replace(/\s*\[[^\]]+\]$/u, ""), turnId: findTurnId(view), isPicking: true } });
  showMapForPicking();
  return true;
}

export const setLeapPicking = (isPicking: boolean) => useLeapCastStore.setState(({ cast }) => ({ cast: cast && { ...cast, isPicking } }));
export const dropLeapCast = () => useLeapCastStore.setState({ cast: null });

/// Поза боєм ходу немає, тож вибір чекає скільки треба.
export const isLeapOver = ({ turnId }: LeapCast, view: GameSessionView) => turnId !== null && turnId !== findTurnId(view);

const findTurnId = ({ combat }: GameSessionView) => (combat ? `${combat.round}:${combat.currentId}` : null);
