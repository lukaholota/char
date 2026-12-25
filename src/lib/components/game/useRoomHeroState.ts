"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { readOfflineQueue, subscribeToOfflineQueue } from "@/lib/offline/queue";
import type { HeroCombatState, RoomHeroState } from "@/server/db/hero-combat-state";
import { useGameSessionLiveStore } from "./game-session-live-store";

function useRoomHeroChange(persId: number, pick: (state: RoomHeroState) => unknown, onChange: (value: string, previous: string | null) => void) {
  const current = useGameSessionLiveStore((state) => {
    const heroState = state.view?.members.find((member) => member.persId === persId)?.heroState;
    return heroState ? JSON.stringify(pick(heroState)) : null;
  });
  const hasQueuedOperations = useSyncExternalStore(subscribeToOfflineQueue, () => readOfflineQueue().some((operation) => operation.persId === persId), () => false);
  /// Лист щойно завантажено, а кімната могла запамʼятати старіше — перше значення не чіпає лист.
  const seen = useRef(current);
  const latestOnChange = useRef(onChange);
  useEffect(() => {
    latestOnChange.current = onChange;
  });
  useEffect(() => {
    if (current === null || current === seen.current || hasQueuedOperations) return;
    const previous = seen.current;
    seen.current = current;
    latestOnChange.current(current, previous);
  }, [current, hasQueuedOperations]);
}

const pickCombat = (state: RoomHeroState) => state.combat;
const pickConcentration = (state: RoomHeroState) => state.concentrationSpellId;
const pickBeastHitPoints = (state: RoomHeroState) => state.beastHitPoints;

/// Хіти, які змінив на листі хтось інший за столом: майстер — гравцю або гравець — майстру.
export function useRoomCombatState(persId: number, applyCombatState: (combat: HeroCombatState) => void) {
  useRoomHeroChange(persId, pickCombat, (value) => applyCombatState(JSON.parse(value) as HeroCombatState));
}

export function useRoomBeastHitPoints(persId: number, reloadBeastForm: () => void) {
  useRoomHeroChange(persId, pickBeastHitPoints, reloadBeastForm);
}

/// У 3D-світі концентрацію починає майстер, що чаклує за героя, а завершує й зникла зона. Пласка кімната відкритого листа не чіпає.
export function useRoomConcentration(persId: number, followConcentration: (spellId: number | null, heldSpellId: number | null) => void) {
  useRoomHeroChange(persId, pickConcentration, (value, previous) => {
    if (useGameSessionLiveStore.getState().view?.world) followConcentration(JSON.parse(value), JSON.parse(previous ?? "null"));
  });
}
