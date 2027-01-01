"use client";

import { useMemo, useState, type ReactNode } from "react";
import { DoorOpen, PackagePlus, UserRound } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { findBuildLabel, LIVE_BUILDS, type LiveBuild } from "@/rules/world3d/combat/live-builds";
import type { GameSessionView } from "@/server/db/game-sessions";
import { AddMapCreaturesDialog } from "../../AddMapCreaturesDialog";
import { GameAvatar } from "../../GameAvatar";
import { ToolPanel } from "../../MapToolbar";
import { QuickNpcDialog } from "../../QuickNpcDialog";
import { listWorldPeople, type WorldPerson } from "../actors/people";
import { FormNote } from "../FormNote";
import { LootPlacing } from "../loot/LootPlacing";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { createQuickEdit } from "./quick-edit";
import { BuildPlacing, PassagePlacing } from "./QuickPlacing";
import { UndoRow } from "./UndoRow";

type Props = { view: GameSessionView; session: WorldSession; hud: WorldHudStore; onPerson(key: string): void; onHero(): void; onClose(): void };
type Step = LiveBuild | "passage" | "loot" | null;

const PLACING_HINT = "натисніть «Поставити» і торкніться місця";
const BUILD_PICTURES: Record<LiveBuild, string> = { barricade: "/images/world3d/barricade.webp", table: "/images/world3d/table.webp", sacks: "/images/world3d/sacks.webp" };
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300";

/// Усе, що майстер ставить на сцену посеред гри: хто, що лежить, за чим сховатися і куди перейти.
export function AddPanel({ view, session, hud, onPerson, onHero, onClose }: Props) {
  const [step, setStep] = useState<Step>(null);
  const edit = useMemo(() => createQuickEdit({ hands: session.hands, hud }), [session, hud]);
  const leave = () => setStep(null);
  if (step === "loot") return <LootPlacing view={view} session={session} hud={hud} onClose={leave} />;
  if (step === "passage") return <PassagePlacing view={view} session={session} hud={hud} edit={edit} onClose={leave} />;
  if (step) return <BuildPlacing build={step} session={session} hud={hud} edit={edit} onClose={leave} />;
  return (
    <ToolPanel title="Додати" onClose={onClose}>
      <div className="grid grid-cols-2 gap-1.5 [&>*]:w-full [&>:last-child:nth-child(odd)]:col-span-2">
        <AddMapCreaturesDialog sessionId={view.id} placingHint={PLACING_HINT} />
        <QuickNpcDialog sessionId={view.id} placingHint={PLACING_HINT} />
        <Button type="button" variant="outline" className="h-11 gap-1.5 px-3" onClick={() => setStep("loot")}><PackagePlus className="h-4 w-4" aria-hidden />Покласти лут</Button>
        <Button type="button" variant="outline" className="h-11 gap-1.5 px-3" onClick={onHero}><UserRound className="h-4 w-4" aria-hidden />Героя на стіл</Button>
      </div>
      <Waiting view={view} session={session} hud={hud} />
      <PlacedHeroes view={view} hud={hud} onPerson={onPerson} />
      <Section title="Укриття">
        <div className="grid grid-cols-3 gap-1.5">
          {LIVE_BUILDS.map((build) => (
            <button key={build} type="button" onClick={() => setStep(build)} className={cn("overflow-hidden rounded-xl border border-white/10 bg-slate-950/60 text-sm leading-tight text-slate-200 hover:bg-white/10", FOCUS)}>
              {/* eslint-disable-next-line @next/next/no-img-element -- власна картинка на 4 КБ, оптимізатор їй не потрібен */}
              <img src={BUILD_PICTURES[build]} alt="" width={96} height={72} className="aspect-[4/3] w-full object-cover" />
              <span className="flex min-h-11 items-center justify-center px-1 py-1 text-center">{findBuildLabel(build)}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Прохід">
        <button type="button" aria-label="Перехід" onClick={() => setStep("passage")} className={cn("flex min-h-11 w-full items-center gap-3 rounded-xl border border-white/10 px-3 py-2 text-left hover:bg-white/10", FOCUS)}>
          <DoorOpen className="h-5 w-5 shrink-0 text-slate-300" aria-hidden />
          <span><span className="block text-sm text-slate-200">Перехід</span><span className="block text-xs text-slate-400">Герой стає на нього й опиняється в іншому місці або на іншій сцені</span></span>
        </button>
      </Section>
      <PlacedCreatures view={view} hud={hud} onPerson={onPerson} />
      <UndoRow hud={hud} edit={edit} />
    </ToolPanel>
  );
}

function Waiting({ view, session, hud }: Pick<Props, "view" | "session" | "hud">) {
  const waiting = useScenePeople(view, hud).filter(({ isPlaced, persId, creatureId }) => !isPlaced && (persId ?? creatureId) !== null);
  const placingKey = useStore(hud, (state) => state.placingKey);
  const isBusy = useStore(hud, (state) => state.isBusy);
  if (!waiting.length) return null;
  return (
    <Section title="Ще не на сцені">
      {waiting.some(({ creatureId }) => creatureId === null) ? (
        <Button type="button" variant="outline" className="h-11 w-full" disabled={isBusy} onClick={() => void session.hands.send({ kind: "enter" })}>Поставити всіх героїв на мапу</Button>
      ) : null}
      <ul>
        {waiting.map(({ key, name, imageUrl, form }) => {
          const isPlacing = placingKey === key;
          return (
            <li key={key} className="flex min-h-12 items-center gap-2.5 text-sm">
              <GameAvatar src={imageUrl} name={name} className="h-9 w-9" />
              <span className="min-w-0 flex-1 text-slate-200"><span className="block truncate">{name}</span><FormNote form={form} /></span>
              <button type="button" aria-label={`Поставити «${name}»`} aria-pressed={isPlacing} onClick={() => session.hands.startPlacing(isPlacing ? null : key)} className={cn("h-11 shrink-0 rounded-xl px-2 text-sm text-arcane-200 hover:bg-white/10", FOCUS, isPlacing && "bg-arcane-300/20 text-arcane-100 ring-1 ring-inset ring-arcane-300/60")}>Поставити</button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/// Рядком, а не списком: герої вже стоять портретами над світом, тут лиш відповідь «де він».
function PlacedHeroes({ view, hud, onPerson }: Pick<Props, "view" | "hud" | "onPerson">) {
  const heroes = useScenePeople(view, hud).filter(({ isPlaced, persId }) => isPlaced && persId !== null);
  if (!heroes.length) return null;
  return (
    <Section title="Герої вже на сцені">
      <div className="flex flex-wrap gap-1.5">
        {heroes.map(({ key, name }) => <button key={key} type="button" aria-label={`Показати «${name}»`} onClick={() => onPerson(key)} className={cn("h-11 max-w-full truncate rounded-xl border border-white/10 px-3 text-sm text-slate-200 hover:bg-white/10", FOCUS)}>{name}</button>)}
      </div>
    </Section>
  );
}

function PlacedCreatures({ view, hud, onPerson }: Pick<Props, "view" | "hud" | "onPerson">) {
  const creatures = useScenePeople(view, hud).filter(({ isPlaced, creatureId }) => isPlaced && creatureId !== null);
  const selectedKey = useStore(hud, (state) => state.selectedKey);
  if (!creatures.length) return null;
  return (
    <Section title="Істоти на сцені">
      <ul>
        {creatures.map(({ key, name, imageUrl, isDown }) => (
          <li key={key}>
            <button type="button" aria-label={`Показати «${name}»`} aria-pressed={selectedKey === key} onClick={() => onPerson(key)} className={cn("flex min-h-12 w-full items-center gap-2.5 rounded-xl text-left text-sm text-slate-200 hover:bg-white/10", FOCUS, selectedKey === key && "bg-white/10")}>
              <GameAvatar src={imageUrl} name={name} className={cn("h-9 w-9", isDown && "opacity-50 grayscale")} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function useScenePeople(view: GameSessionView, hud: WorldHudStore): (WorldPerson & { isPlaced: boolean })[] {
  const actors = useStore(hud, (state) => state.actors);
  const placed = new Set(actors.map(({ key }) => key));
  return [...listWorldPeople(view).values()].map((person) => ({ ...person, isPlaced: placed.has(person.key) }));
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-1.5">
    <h3 className="text-sm text-slate-400">{title}</h3>
    {children}
  </section>
);
