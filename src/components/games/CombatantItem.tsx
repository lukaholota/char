"use client";

import { X } from "lucide-react";
import { useContext, useState, type CSSProperties, type ReactNode } from "react";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { ContentImage, useIsArtHidden } from "@/components/no-ai/ContentImage";
import { buildFullSizeMediaUrl, isMediaImageUrl } from "@/lib/media-url";
import { PRIVATE_ELEMENT_CLASS } from "@/lib/monitoring/session-replay";
import { cn } from "@/lib/utils";
import { clampInitiative, type CombatantView, INITIATIVE_LIMITS } from "@/rules/game-combat";
import { buildCreatureInitials, type MapCreatureView } from "@/rules/game-map-creatures";
import { GameAvatar } from "./GameAvatar";
import { CREATURE_BORDER_CLASSES } from "./token-cutout";
import { DownMark, HitPointBar } from "./MapCreatureHitPoints";
import { WorldPortraitButton, WorldPortraitsContext } from "./world-portraits";
import { OpenCreatureCardContext } from "./MapCreatureTokens";
import type { SpotlightStyle } from "@/rules/token-conditions";
import { SpotlightFrameAura, hasSpotlightAura } from "./combat-turn";
import { usePortraitSpotlight, type PortraitSpotlightInput, type SpotlightControl } from "./use-token-conditions";

/// Тонша за кільце токена: ряд портретів прокручується й обрізав би ширше сяйво.
const SPOTLIGHT_PORTRAIT_CLASS = "ring-2 ring-arcane-300 shadow-[0_0_0.6rem_0.1rem] shadow-arcane-300/80";

export const CARD_WIDTH = "w-[calc(3.5rem*var(--portrait-scale,1))] [@container(min-width:48rem)]:w-[calc(4.5rem*var(--portrait-scale,1))]";
const CURRENT_CARD_WIDTH = "w-[calc(4.25rem*var(--portrait-scale,1))] [@container(min-width:48rem)]:w-[calc(5.5rem*var(--portrait-scale,1))]";

export function usePortraitScaleStyle(): CSSProperties {
  const scale = useGameSessionStore((state) => state.portraitScale);
  return { "--portrait-scale": scale / 100 } as CSSProperties;
}

type CombatantItemProps = { combatant: CombatantView; isCurrent: boolean; canEdit: boolean; spotlight: PortraitSpotlightInput | null; onEditInitiative: (combatantId: number, initiative: number) => void; onRemove?: () => void };

/// Портрет у стрічці ініціативи: хто зараз ходить — більший і в кільці, ініціатива — під портретом.
export function CombatantItem({ combatant, isCurrent, canEdit, spotlight: spotlightInput, onEditInitiative, onRemove }: CombatantItemProps) {
  const [isEditing, setIsEditing] = useState(false);
  const name = combatant.hero?.name ?? combatant.creature?.label ?? "";
  const openCreatureCard = useContext(OpenCreatureCardContext);
  const worldPortraits = useContext(WorldPortraitsContext);
  const creatureId = combatant.creature?.id ?? null;
  const spotlight = usePortraitSpotlight(spotlightInput);
  const shown = combatant.initiative ?? "?";
  const spoken = combatant.initiative === null ? "ще не кинули" : String(combatant.initiative);
  const portrait = <CombatantPortrait creature={combatant.creature} avatarUrl={combatant.hero?.avatarUrl ?? null} name={name} isCurrent={isCurrent} isDown={Boolean(combatant.creature?.isDown)} spotlight={spotlight.style} />;
  return (
    <li aria-current={isCurrent ? "true" : undefined} className={cn("group/combatant relative flex shrink-0 flex-col items-center gap-1", isCurrent ? CURRENT_CARD_WIDTH : CARD_WIDTH)}>
      {worldPortraits ? (
        <WorldPortraitButton portraits={worldPortraits} actorKey={combatant.hero ? worldPortraits.findHeroKey(combatant.hero.persId) : `creature:${creatureId}`} name={name}>{portrait}</WorldPortraitButton>
      ) : openCreatureCard && creatureId !== null ? (
        <button type="button" onClick={() => openCreatureCard(creatureId)} aria-label={canEdit ? `Статблок «${name}»` : `Картка «${name}»`} className="block w-full rounded-xl text-left">
          {portrait}
        </button>
      ) : (
        <SpotlightPortraitButton control={spotlight.control} name={name}>{portrait}</SpotlightPortraitButton>
      )}
      {onRemove ? <button type="button" aria-label={`Прибрати з бою: ${name}`} title="Прибрати з бою" onClick={onRemove} className="absolute -right-1 -top-2 z-10 grid size-10 place-items-center rounded-full bg-slate-950/90 text-slate-200 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/combatant:opacity-100 focus-visible:opacity-100"><X aria-hidden className="size-4" /></button> : null}
      {isEditing ? (
        <InitiativeEditor
          initiative={combatant.initiative}
          label={`Ініціатива: ${name}`}
          onCommit={(value) => {
            setIsEditing(false);
            onEditInitiative(combatant.id, value);
          }}
          onCancel={() => setIsEditing(false)}
        />
      ) : canEdit ? (
        <button type="button" aria-label={`Ініціатива ${name}: ${spoken}. Змінити`} title={combatant.initiative === null ? "Гравець ще не кинув ініціативу — можна вписати самому" : undefined} onClick={() => setIsEditing(true)} className={cn(INITIATIVE_CLASS, combatant.initiative === null && "text-slate-400", "relative rounded-lg before:absolute before:-inset-y-2 before:inset-x-0 before:content-[''] hover:bg-white/10")}>
          {shown}
        </button>
      ) : (
        <span aria-label={`Ініціатива ${spoken}`} className={cn(INITIATIVE_CLASS, combatant.initiative === null && "text-slate-400")}>{shown}</span>
      )}
    </li>
  );
}

const INITIATIVE_CLASS = "grid h-6 w-full place-items-center font-rpg-display text-lg leading-none text-slate-50 tabular-nums";

/// Без права перемикати портрет лише показує підсвітку, яку ввімкнули інші.
export function SpotlightPortraitButton({ control, name, children }: { control: SpotlightControl | null; name: string; children: ReactNode }) {
  if (!control) return children;
  return (
    <button type="button" aria-pressed={control.isOn} aria-label={`Підсвітити «${name}»`} title={control.isOn ? "Зняти підсвітку" : "Підсвітити для всіх"} onClick={control.onToggle} className="block w-full rounded-xl text-left">
      {children}
    </button>
  );
}

type CombatantPortraitProps = { creature: MapCreatureView | null; avatarUrl: string | null; name: string; isCurrent: boolean; isDown: boolean; spotlight: SpotlightStyle | null };

export function CombatantPortrait({ creature, avatarUrl, name, isCurrent, isDown, spotlight }: CombatantPortraitProps) {
  const border = creature ? CREATURE_BORDER_CLASSES[creature.borderColor ?? "default"].border : "border-white/15";
  return (
    <span className="relative isolate block w-full">
      <SpotlightFrameAura style={spotlight} />
      <span className={cn("relative block aspect-[4/5] w-full overflow-hidden rounded-xl border bg-slate-900", border, isCurrent && !hasSpotlightAura(spotlight) && "ring-2 ring-arcane-300 ring-offset-2 ring-offset-slate-950", spotlight === "glow" && SPOTLIGHT_PORTRAIT_CLASS)}>
        <span className={cn("relative block h-full w-full", isDown && "opacity-50 grayscale")}>
          {creature ? <CreatureArt creature={creature} /> : <HeroArt avatarUrl={avatarUrl} name={name} />}
        </span>
        {isDown ? <DownMark /> : null}
        {creature && creature.badge !== null ? <span aria-hidden className="absolute right-0.5 top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-slate-950 px-1 text-xs leading-none text-slate-100">{creature.badge}</span> : null}
        <span className={cn("absolute inset-x-0 bottom-0 line-clamp-2 break-words bg-gradient-to-t from-slate-950 via-slate-950/80 to-transparent px-0.5 pb-1.5 pt-3 text-center text-[0.625rem] leading-tight [@container(min-width:48rem)]:text-xs", isDown ? "text-slate-400 line-through" : "text-slate-50")}>
          {name}
          {isDown ? <span className="sr-only">, повалений</span> : null}
          {spotlight ? <span className="sr-only">, підсвічено</span> : null}
        </span>
        {creature?.hitPoints ? <span className="absolute inset-x-0 bottom-0 block"><HitPointBar hitPoints={creature.hitPoints} /></span> : null}
      </span>
    </span>
  );
}

function CreatureArt({ creature }: { creature: MapCreatureView }) {
  const isArtHidden = useIsArtHidden(creature.imageUrl, "manual");
  if (!creature.imageUrl || isArtHidden) return <span aria-hidden className="grid h-full w-full place-items-center pb-3 font-rpg-display text-xl text-slate-100">{buildCreatureInitials(creature.label)}</span>;
  return <ContentImage src={creature.imageUrl} alt="" provenance="manual" fill sizes="128px" draggable={false} className={creature.isRoundImage ? "object-contain" : "object-cover object-top"} />;
}

/// Картка вища за мініатюру в 96 px, тож для портрета з медіа беремо повний розмір.
function HeroArt({ avatarUrl, name }: { avatarUrl: string | null; name: string }) {
  if (!isMediaImageUrl(avatarUrl)) return <GameAvatar src={avatarUrl} name={name} className="h-full w-full rounded-none text-xl" />;
  return <ContentImage src={buildFullSizeMediaUrl(avatarUrl)} alt="" provenance="manual" fill sizes="128px" draggable={false} className={cn("object-cover object-top", PRIVATE_ELEMENT_CLASS)} />;
}

type InitiativeEditorProps = { initiative: number | null; label: string; onCommit: (value: number) => void; onCancel: () => void };

function InitiativeEditor({ initiative, label, onCommit, onCancel }: InitiativeEditorProps) {
  const [draft, setDraft] = useState(initiative === null ? "" : String(initiative));
  const commit = () => {
    const value = Math.round(Number(draft));
    if (draft.trim() === "" || Number.isNaN(value)) return onCancel();
    const clamped = clampInitiative(value);
    if (clamped === initiative) return onCancel();
    onCommit(clamped);
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
    >
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={draft}
        min={INITIATIVE_LIMITS.min}
        max={INITIATIVE_LIMITS.max}
        autoFocus
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.preventDefault();
          onCancel();
        }}
        className="h-10 w-16 rounded-lg border border-arcane-300 bg-slate-950 px-2 text-center text-base text-slate-50"
      />
    </form>
  );
}
