"use client";

import { MapPin, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { placeHeroesOnSceneAction } from "@/lib/actions/game-sessions";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { cn } from "@/lib/utils";
import type { FloorId } from "@/rules/game-floors";
import type { MapFrame } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import { findPartySpots } from "@/rules/map-group";
import type { GameSessionMemberView, GameSessionView } from "@/server/db/game-sessions";
import { findHeroPositionKey } from "./HeroTokens";
import { ToolPanel } from "./MapToolbar";
import { sendOptimisticMany } from "./optimistic-values";
import { clampShare } from "./use-map-tools";

type PlacementChoice = "party" | number;
type PlacedOnMap = { key: string; position: TokenPosition };
type HeroPlacementInput = {
  view: GameSessionView;
  frame: MapFrame | null;
  aspect: number | null;
  findTokens: () => PlacedOnMap[];
  findLanding: (at: TokenPosition) => FloorId | null;
};

export type HeroPlacement = ReturnType<typeof useHeroPlacement>;

const listPlaceableHeroes = (view: GameSessionView) => view.members.filter((member) => member.persId !== null);

export function useHeroPlacement({ view, frame, aspect, findTokens, findLanding }: HeroPlacementInput) {
  const [choice, setChoice] = useState<PlacementChoice | null>(null);
  const heroes = listPlaceableHeroes(view);
  const chosen = choice === "party" ? heroes : heroes.filter((hero) => hero.heroId === choice);

  const placeAt = (point: TokenPosition | null) => {
    const sceneId = view.viewedSceneId;
    if (!point || !chosen.length || sceneId === null) return;
    const at = clampShare(point);
    const movedKeys = new Set(chosen.map((hero) => `hero-${hero.heroId}`));
    const occupied = findTokens().filter((token) => !movedKeys.has(token.key)).map((token) => token.position);
    const spots = findPartySpots(at, chosen.length, occupied, frame, aspect ?? 1);
    const placed = chosen.map((hero, index) => ({ id: hero.heroId, at: spots[index] }));
    setChoice(null);
    captureGameEvent("game_heroes_placed", { hero_count: placed.length, is_party: choice === "party" });
    void sendOptimisticMany(Object.fromEntries(placed.map((hero) => [findHeroPositionKey(sceneId, hero.id), hero.at])), () => placeHeroesOnSceneAction(view.id, sceneId, placed, findLanding(at)));
  };

  return { heroes, choice, setChoice, placeAt, isAiming: chosen.length > 0 };
}

export function HeroPlacementPanel({ view, placement, creatures, findViewCentre, onClose }: { view: GameSessionView; placement: HeroPlacement; creatures: ReactNode; findViewCentre: () => TokenPosition; onClose: () => void }) {
  const { heroes, choice, setChoice, placeAt, isAiming } = placement;
  return (
    <ToolPanel title="Розмістити" onClose={onClose}>
      {creatures}
      {heroes.length ? (
        <div role="radiogroup" aria-label="Кого розмістити" className="space-y-1">
          {heroes.length > 1 ? <PlacementOption label="Партія" hint={`Усі герої: ${heroes.length}`} icon="party" isChosen={choice === "party"} onChoose={() => setChoice("party")} /> : null}
          {heroes.map((hero) => (
            <PlacementOption key={hero.heroId} label={hero.persName ?? hero.name} hint={describeHeroPlace(view, hero)} icon="hero" isChosen={choice === hero.heroId} onChoose={() => setChoice(hero.heroId)} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-slate-300">У партії ще немає персонажів. Гравці обирають їх у своїй вкладці «Герой».</p>
      )}
      {isAiming ? (
        <div className="space-y-2">
          <p role="status" className="text-sm text-slate-100">Торкніться місця на мапі.</p>
          <Button type="button" variant="outline" onClick={() => placeAt(findViewCentre())} className="h-11 w-full">Поставити посередині екрана</Button>
        </div>
      ) : heroes.length ? (
        <p className="text-sm text-slate-300">Гравець перейде на цю мапу разом зі своїм героєм. Решта лишиться на своїх.</p>
      ) : null}
    </ToolPanel>
  );
}

function describeHeroPlace(view: GameSessionView, hero: GameSessionMemberView): string {
  if (hero.token) return "На цій мапі";
  if (hero.sceneId === view.viewedSceneId) return "Бачить цю мапу, токена ще немає";
  return view.scenes.find((scene) => scene.id === hero.sceneId)?.name ?? "Ще ніде";
}

function PlacementOption({ label, hint, icon, isChosen, onChoose }: { label: string; hint: string; icon: "party" | "hero"; isChosen: boolean; onChoose: () => void }) {
  const Icon = icon === "party" ? Users : MapPin;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isChosen}
      onClick={onChoose}
      className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-1 text-left", isChosen ? "border-arcane-300/60 bg-arcane-300/20" : "border-white/10 hover:bg-white/5")}
    >
      <Icon className={cn("h-4 w-4 shrink-0", isChosen ? "text-arcane-100" : "text-slate-400")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base text-slate-100">{label}</span>
        <span className="block truncate text-xs text-slate-300">{hint}</span>
      </span>
    </button>
  );
}
