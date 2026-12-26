"use client";

import { useState } from "react";
import { Activity, DoorOpen, ScrollText } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { describeHeroLifeState } from "@/rules/hero-life-state";
import { buildTokenConditionMarks } from "@/rules/token-conditions";
import { findPassageAt, isInSprungTrap } from "@/rules/world3d/mechanisms";
import type { WorldActorView } from "@/rules/world3d/protocol";
import type { ZoneNode } from "@/rules/world3d/nodes";
import { canAct } from "@/rules/world3d/turn";
import { formatFeet } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { CreatureLookButton } from "../hero-workshop/CreatureLookButton";
import { HeroLookButton } from "../hero-workshop/HeroLookButton";
import { HeroConditionsDialog } from "../HeroConditionsDialog";
import { listWorldPeople } from "./actors/people";
import { BudgetButtons } from "./BudgetButtons";
import { BagControl } from "./loot/HeroBag";
import { LeapControl, PushControl, SummonControl } from "./PickPanels";
import { useFocusReturn } from "./keep-focus";
import { HELPLESS } from "./session/can-lead";
import { toRef } from "./session/world-hands";
import type { WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";
import { CreatureModelUpdate } from "./workshop/import/CreatureModelUpdate";

type Props = { view: GameSessionView; actorKey: string; session: WorldSession; hud: WorldHudStore };

/// На низькому екрані все про учасника — один рядок: картка у три рядки ховала б пів світу.
const FACTS = "min-w-0 flex-1 basis-40 text-sm [@media(max-height:30rem)]:flex [@media(max-height:30rem)]:basis-full [@media(max-height:30rem)]:flex-wrap [@media(max-height:30rem)]:items-baseline [@media(max-height:30rem)]:gap-x-3";

/// Вибраний учасник: хто це, що з ним, скільки руху лишилось і що з цим рухом можна зробити.
export function PersonCard({ view, actorKey, session, hud }: Props) {
  const { turn, actors, nodes, runtime, isBusy } = useStore(hud);
  const [isMarking, setMarking] = useState(false);
  useFocusReturn(isMarking, () => session.context.host);
  const person = listWorldPeople(view).get(actorKey);
  if (!person) return null;
  const creature = view.creatures.find(({ id }) => id === person.creatureId);
  const hero = view.members.find(({ heroId }) => actorKey === `hero:${heroId}`);
  const canMark = hero && !view.isArchived && (view.myRole === "GM" || hero.userId === view.myUserId);
  const life = hero ? describeHeroLifeState(hero.lifeState) : null;
  const marks = buildTokenConditionMarks(person).map(({ label }) => label);
  const actor = actors.find(({ key }) => key === actorKey);
  const canChangeCreature = creature && actor && view.viewedSceneId !== null && view.myRole === "GM" && !view.isArchived;
  const isInTurn = turn?.key === actorKey;
  const canCommand = !view.isArchived && Boolean(actor?.canMove);
  const isMaster = view.myRole === "GM";
  const canUseHands = canCommand && (isMaster || (!person.isDown && canAct(person.conditions)));
  const passage = canUseHands && actor ? findPassageAt(nodes, actor.at) : null;
  const left = isInTurn && !life ? describeLeft(actor?.ability?.budgetsMm, turn.spentMm) : null;
  return (
    <>
      <div className={FACTS}>
        <p className="truncate text-base text-slate-100">{person.name}</p>
        {person.health ? <p className="tabular-nums text-slate-300">{person.health.label} хітів</p> : null}
        {life ? <p className="tabular-nums text-rose-200 first-letter:uppercase">{life}</p> : null}
        {left ? <p className="tabular-nums text-slate-300">Рух до кінця ходу: {left}</p> : null}
        {actor && isInSprungTrap(nodes, runtime, actor.at) ? <p className="text-gold-200">У пастці, що спрацювала</p> : null}
        {marks.length ? <p className="text-gold-200">{marks.join(", ")}</p> : null}
      </div>
      {canCommand && !canUseHands && !life ? <p className="basis-full text-sm text-gold-200">{HELPLESS}</p> : null}
      {passage ? <Button type="button" className="h-11 gap-2" disabled={isBusy} onClick={() => void session.hands.send({ kind: "pass", actor: toRef(actorKey), zoneId: passage.id })}><DoorOpen className="h-4 w-4" aria-hidden />{PASS_LABELS[passage.use]}</Button> : null}
      {life || (person.isDown && !isMaster) ? null : <BudgetButtons view={view} actorKey={actorKey} session={session} hud={hud} />}
      {creature ? <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => hud.setState({ openCardId: creature.id })}><ScrollText className="h-4 w-4" aria-hidden />{creature.creatureKey ? "Статблок" : "Картка"}</Button> : null}
      {canMark ? <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setMarking(true)}><Activity className="h-4 w-4" aria-hidden />Стани</Button> : null}
      {person.tone === "own" && person.persId !== null ? <HeroLookButton persId={person.persId} name={hero?.persName ?? person.name} portraitUrl={person.imageUrl} /> : null}
      {canChangeCreature ? <CreatureLookButton world={{ sessionId: view.id, sceneId: view.viewedSceneId! }} creature={creature} size={actor.size} shown={actor.creature ?? null} modelId={actor.model?.assetId ?? null} modelVersion={actor.model?.version ?? null} onSaved={session.refresh} /> : null}
      {canChangeCreature ? <CreatureModelUpdate world={{ sessionId: view.id, sceneId: view.viewedSceneId! }} creatureId={creature.id} model={actor.model ?? null} onSaved={session.refresh} /> : null}
      {canCommand && isMaster ? <PushControl person={person} session={session} hud={hud} /> : null}
      {canUseHands && person.tone === "own" ? <LeapControl person={person} session={session} hud={hud} /> : null}
      {canUseHands && person.tone === "own" ? <SummonControl sessionId={view.id} person={person} session={session} hud={hud} /> : null}
      {canUseHands && hero && hero.persId !== null ? <BagControl view={view} memberId={hero.heroId} session={session} hud={hud} /> : null}
      {canMark ? <HeroConditionsDialog view={view} hero={isMarking ? hero : null} onClose={() => setMarking(false)} /> : null}
    </>
  );
}

const PASS_LABELS: Partial<Record<ZoneNode["use"], string>> = { portal: "Увійти в портал", descent: "Спуститися", exit: "Попросити перейти" };

function describeLeft(budgetsMm: NonNullable<WorldActorView["ability"]>["budgetsMm"] | undefined, spentMm: number): string | null {
  if (!budgetsMm) return null;
  const findLeft = (mode: "walk" | "fly") => formatFeet(Math.max(0, budgetsMm[mode] - spentMm));
  return budgetsMm.fly ? `${findLeft("walk")}, політ ${findLeft("fly")}` : findLeft("walk");
}
