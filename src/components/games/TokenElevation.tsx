"use client";

import { useState } from "react";
import { setHeroTokenElevationAction, setMapCreatureElevationAction } from "@/lib/actions/game-scene-tools";
import { FEET_PER_CELL, type SceneGrid } from "@/rules/game-grid";
import { clampElevationFeet, findAirborneLayer, findElevationUnit, formatElevation, MAX_TOKEN_ELEVATION_FEET, parseElevationText } from "@/rules/token-elevation";
import type { GameSessionView } from "@/server/db/game-sessions";
import { rememberUndo } from "./map-history";
import { Stepper } from "./MapToolbar";
import { sendOptimistic, useOptimisticReader } from "./optimistic-values";
import type { TokenLightTarget } from "./use-map-lights";

type SlotLook = { zIndex: number; elevation: string | null };
const AIRBORNE_Z_INDEX = 34;
const SELECTED_Z_INDEX = 38;
const BELOW_GROUND_Z_SHIFT = 3;

/// Висота токена над мапою: героя міняє його гравець або майстер, істоти — майстер.
export function useTokenElevations(view: GameSessionView, grid: SceneGrid | null) {
  const read = useOptimisticReader();
  const sceneId = view.viewedSceneId;
  const findKey = (target: TokenLightTarget) => (target.kind === "hero" ? `hero-elevation:${sceneId}:${target.member.heroId}` : `creature-elevation:${target.creature.id}`);
  const find = (target: TokenLightTarget): number => read(findKey(target), target.kind === "hero" ? target.member.elevationFeet : target.creature.elevationFeet);
  const change = (target: TokenLightTarget, feet: number) => {
    if (sceneId === null) return;
    rememberUndo(sceneId, findKey(target), find(target), feet, (before) => change(target, before));
    void sendOptimistic(findKey(target), feet, () => (target.kind === "hero" ? setHeroTokenElevationAction(view.id, sceneId, target.member.heroId, feet) : setMapCreatureElevationAction(view.id, target.creature.id, feet)));
  };
  const allFeet = [...view.members.map((member) => find({ kind: "hero", member })), ...view.creatures.map((creature) => find({ kind: "creature", creature }))];
  /// Вибраний токен завжди зверху, щоб його ручки було видно й під драконом.
  const findSlotLook = (target: TokenLightTarget, groundZIndex: number, isSelected: boolean): SlotLook => {
    const feet = find(target);
    const zIndex = isSelected ? SELECTED_Z_INDEX : feet > 0 ? AIRBORNE_Z_INDEX + findAirborneLayer(feet, allFeet) : feet < 0 ? groundZIndex - BELOW_GROUND_Z_SHIFT : groundZIndex;
    return { zIndex, elevation: feet ? formatElevation(feet, grid) : null };
  };
  return { find, change, findSlotLook };
}

export type TokenElevations = ReturnType<typeof useTokenElevations>;

export function TokenElevationRow({ target, elevations, grid }: { target: TokenLightTarget; elevations: TokenElevations; grid: SceneGrid | null }) {
  const feet = elevations.find(target);
  const [text, setText] = useState<string | null>(null);
  const label = `Висота, ${findElevationUnit(grid)}`;
  const saveText = () => {
    const typed = text === null ? null : parseElevationText(text, grid);
    setText(null);
    if (typed !== null && typed !== feet) elevations.change(target, typed);
  };
  return (
    <div className="border-t border-white/10 pt-2">
      <Stepper label={label} value="" onStep={(direction) => elevations.change(target, clampElevationFeet(feet + direction * FEET_PER_CELL))} canDecrease={feet > -MAX_TOKEN_ELEVATION_FEET} canIncrease={feet < MAX_TOKEN_ELEVATION_FEET}>
        <input
          aria-label={label}
          inputMode="decimal"
          autoComplete="off"
          value={text ?? formatElevation(feet, grid)}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          onBlur={saveText}
          className="h-11 w-16 shrink-0 rounded-xl border border-white/10 bg-slate-950/60 text-center text-base tabular-nums text-slate-100"
        />
      </Stepper>
    </div>
  );
}
