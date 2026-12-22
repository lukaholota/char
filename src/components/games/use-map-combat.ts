"use client";

import { useEffect, useRef } from "react";
import type { TokenPosition } from "@/rules/game-map";
import type { GameSessionView } from "@/server/db/game-sessions";
import { collectCombatPick, useShareMapPick, useShownCombat } from "./CombatTracker";
import type { PlacedToken } from "./MapTokenSlot";

type Options = {
  view: GameSessionView;
  heroes: readonly PlacedToken[];
  creatures: readonly PlacedToken[];
  canPick: boolean;
  canOpenActions: boolean;
  selected: string | null;
  group: readonly { key: string }[];
  openActions: (key: string) => void;
  centerOn: (at: TokenPosition) => void;
};

export function useMapCombat({ view, heroes, creatures, canPick, canOpenActions, selected, group, openActions, centerOn }: Options) {
  const combat = useShownCombat(view);
  const turnId = combat?.currentId ?? null;
  const round = combat?.round;
  const turnScene = view.viewedSceneId === view.combat?.sceneId ? view.viewedSceneId : null;
  const previousTurn = useRef({ id: turnId, round });
  useEffect(() => {
    const previous = previousTurn.current;
    previousTurn.current = { id: turnId, round };
    if (turnScene === null || turnId === null || (previous.id === turnId && previous.round === round)) return;
    const current = combat?.combatants.find((entry) => entry.id === turnId);
    const hero = current?.hero ? view.members.find((member) => member.persId === current.hero?.persId) : null;
    const creature = current?.creature ? creatures.find((token) => token.key === `creature-${current.creature?.id}`) : null;
    const token = hero ? heroes.find((item) => item.key === `hero-${hero.heroId}`) : creature;
    if (!token) return;
    if (creature && canOpenActions) openActions(creature.key);
    centerOn(token.position);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- центр змінюється лише з передачею ходу
  }, [turnId, round, turnScene]);

  const keys = !canPick ? [] : group.length ? group.map(({ key }) => key) : combat && selected ? [selected] : [];
  useShareMapPick(collectCombatPick(view, keys));
}
