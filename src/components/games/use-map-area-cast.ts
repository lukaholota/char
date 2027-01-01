import { useEffect } from "react";
import { castOnArea, placeAreaCast, registerReadyMapBoard, useAreaCastStore } from "@/lib/components/game/area-cast";
import { describeTargetSave, findPressedTargetSave } from "@/lib/components/dice/roll-contexts";
import type { AreaPlacement } from "@/rules/game-areas";
import type { AreaStart } from "./AreaToolPanel";
import { useSharedBoard } from "./shared-board";

type Token = { key: string; creatureId?: number; persId?: number };
type MapAreaCast = {
  sessionId: number;
  isNewDraftOpen: boolean;
  draftPlacement?: AreaPlacement;
  hasImage: boolean;
  hasFrame: boolean;
  tokensInArea: Token[];
  savedAreas: Array<{ id: number }>;
  removeSavedArea: (id: number) => void;
  openPlacedCast: (start: AreaStart) => number | null;
  finishCast: () => void;
};

export function useMapAreaCast({ sessionId, isNewDraftOpen, draftPlacement, hasImage, hasFrame, tokensInArea, savedAreas, removeSavedArea, openPlacedCast, finishCast }: MapAreaCast) {
  const { skippedKeys, setSkippedKeys, replacedAreaId } = useSharedBoard();
  const castState = useAreaCastStore((state) => state.cast);
  const cast = castState?.isPlaced && castState.sessionId === sessionId && isNewDraftOpen ? castState : null;
  useEffect(() => (hasImage ? registerReadyMapBoard(sessionId, hasFrame) : undefined), [hasImage, hasFrame, sessionId]);
  useEffect(() => {
    const placed = hasFrame && castState && !castState.isPlaced ? placeAreaCast(sessionId) : null;
    if (!placed) return;
    setSkippedKeys([]);
    replacedAreaId.current = openPlacedCast({ shape: placed.area.shape, sizeFeet: placed.area.sizeFeet, label: placed.area.name });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- зону ставить лише новий каст, а не кожен рендер мапи
  }, [castState, hasFrame, sessionId]);

  const castSave = cast ? findPressedTargetSave(cast.roll) : undefined;
  const targets = tokensInArea.filter((token) => !skippedKeys.includes(token.key));
  const castTargets = { creatureIds: targets.flatMap((token) => (token.creatureId === undefined ? [] : [token.creatureId])), persIds: targets.flatMap((token) => (token.persId === undefined ? [] : [token.persId])) };
  const toggleCastTarget = (key: string) => setSkippedKeys((keys) => (keys.includes(key) ? keys.filter((skipped) => skipped !== key) : [...keys, key]));
  const castSpell = () => {
    if (!cast) return;
    /// Поки зону ставили, кінець концентрації міг уже прибрати давню зону.
    const replaced = savedAreas.find((saved) => saved.id === replacedAreaId.current);
    if (replaced) removeSavedArea(replaced.id);
    replacedAreaId.current = null;
    finishCast();
    castOnArea(cast, castTargets, draftPlacement);
  };
  const castPanel = castSave || cast?.show ? { save: castSave ? describeTargetSave(castSave) : null, skippedKeys, onToggle: toggleCastTarget, onCast: castSpell } : undefined;
  return { castState, cast, castPanel, toggleCastTarget };
}
