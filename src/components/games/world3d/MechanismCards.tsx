"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { activateGameSceneAction } from "@/lib/actions/game-sessions";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { cn } from "@/lib/utils";
import { listExitRequests, listTraps, type ExitRequest, type TrapView } from "@/rules/world3d/mechanisms";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useBusyAction } from "../use-busy-action";
import { useTokenConditionChanges } from "../use-token-conditions";
import { listWorldPeople } from "./actors/people";
import type { WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";
import { applyTrap, describeTrap, nameTrap } from "./trap-answer";

type Props = { view: GameSessionView; session: WorldSession; hud: WorldHudStore };
const CALLS = "max-h-48 shrink-0 space-y-1 overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90 p-2 text-sm ring-1 ring-gold-300/30";

/// Лише для майстра: хто ступив у пастку, хто просить перейти, які пастки ще чекають.
export function MechanismCards(props: Props) {
  const { nodes, runtime, actors } = useStore(props.hud);
  const traps = listTraps(nodes, runtime);
  const calls = traps.filter(({ state }) => state === "waiting");
  const requests = listExitRequests(nodes, runtime, actors);
  return (
    <>
      {calls.length ? <ul role="status" aria-label="Пастки: ваше рішення" className={CALLS}>{calls.map((trap) => <TrapCall key={trap.zone.id} trap={trap} {...props} />)}</ul> : null}
      {requests.length ? <ul role="status" aria-label="Прохання перейти" className={CALLS}>{requests.map((request) => <ExitCall key={request.zone.id} request={request} {...props} />)}</ul> : null}
      {traps.length ? <TrapList traps={traps} {...props} /> : null}
    </>
  );
}

function TrapCall({ trap, view, session, hud }: Props & { trap: TrapView }) {
  const { isBusy: isSending } = useStore(hud);
  const [isApplying, setIsApplying] = useState(false);
  const changeConditions = useTokenConditionChanges(view.id, view.viewedSceneId);
  const known = listWorldPeople(view);
  const people = trap.actors.flatMap((key) => known.get(key) ?? []).filter(({ target }) => target);
  const names = people.map(({ name }) => name).join(", ");
  const facts = trap.zone.trap ? describeTrap(trap.zone.trap) : "";
  const isBusy = isSending || isApplying;
  const answer = (choice: "sprung" | "missed" | "rearm") => session.hands.send({ kind: "trap", zoneId: trap.zone.id, answer: choice });
  const apply = async () => {
    setIsApplying(true);
    const isApplied = await applyTrap(view.id, trap, people, changeConditions).catch(() => false);
    if (isApplied) await answer("sprung");
    else toast.error("Не до всіх дійшло. Натисніть «Застосувати» ще раз: шкода не повториться");
    setIsApplying(false);
  };
  return (
    <li className="flex flex-wrap items-center gap-2 px-1">
      <div className="min-w-0 basis-full">
        <p className="text-base text-slate-100">{nameTrap(trap)}: {names ? `${names} на межі` : "учасника вже немає"}</p>
        {facts ? <p className="text-slate-300">{facts}</p> : null}
      </div>
      {names ? <Button type="button" className="h-11 grow" disabled={isBusy} onClick={() => void apply()}>Застосувати</Button> : null}
      <Button type="button" variant="outline" className="h-11" disabled={isBusy} onClick={() => void answer("missed")}>Не спрацювала</Button>
      <Button type="button" variant="outline" className="h-11" disabled={isBusy} onClick={() => void answer("rearm")}>Зарядити знову</Button>
    </li>
  );
}

const TRAP_STATES: Record<TrapView["state"], string> = { armed: "чекає, гравці не бачать", waiting: "чекає на ваше рішення", sprung: "спрацювала, гравці бачать", missed: "не спрацювала, гравці не бачать" };

function TrapList({ traps, session, hud }: Props & { traps: readonly TrapView[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const { isBusy } = useStore(hud);
  return (
    <section aria-label="Пастки" className="flex min-h-0 shrink-0 flex-col rounded-xl bg-slate-950/90 text-sm ring-1 ring-white/10">
      <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className="flex min-h-11 items-center justify-between gap-2 px-3 text-slate-200 hover:text-slate-100">
        Пастки: {traps.length}<ChevronDown className={cn("h-4 w-4", isOpen || "rotate-180")} aria-hidden />
      </button>
      {isOpen ? (
        <ul className="max-h-56 space-y-1 overflow-y-auto overscroll-contain px-3 pb-2">
          {traps.map((trap) => (
            <li key={trap.zone.id} className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-32">
                <p className="text-slate-100">{nameTrap(trap)}</p>
                <p className="text-slate-400">{TRAP_STATES[trap.state]}</p>
              </div>
              {trap.state === "waiting" ? null : (
                <Button type="button" variant="outline" className="h-11" disabled={isBusy} onClick={() => void session.hands.send({ kind: "trap", zoneId: trap.zone.id, answer: trap.state === "armed" ? "show" : "rearm" })}>
                  {trap.state === "armed" ? "Показати гравцям" : "Зарядити знову"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function ExitCall({ request, view, session, hud }: Props & { request: ExitRequest }) {
  const router = useModeRouter();
  const { isBusy: isSending } = useStore(hud);
  const people = listWorldPeople(view);
  const names = request.actorKeys.map((key) => people.get(key)?.name ?? "учасник").join(", ");
  const everyone = view.members.filter(({ role, persId }) => role !== "GM" || persId !== null).map(({ persName, name }) => persName ?? name).join(", ");
  const scene = view.scenes.find(({ id }) => id === request.scene);
  const close = () => session.hands.send({ kind: "pass-close", zoneId: request.zone.id });
  const { isBusy, run } = useBusyAction(() => { captureGameEvent("game_scene_shown", {}); void close(); router.refresh(); });
  const isWaiting = isBusy || isSending;
  return (
    <li className="flex flex-wrap items-center gap-2 px-1">
      <p className="min-w-0 basis-full text-slate-100">{scene ? `Просять перейти до «${scene.name}»: ${names}` : `Просять перейти: ${names}. Цієї сцени вже немає`}</p>
      {scene && everyone ? <p className="min-w-0 basis-full text-slate-300">Підуть усі гравці: {everyone}</p> : null}
      {scene ? <Button type="button" className="h-11 grow" disabled={isWaiting} onClick={() => void run(() => activateGameSceneAction(view.id, scene.id))}>Перевести всіх гравців</Button> : null}
      <Button type="button" variant="outline" className="h-11" disabled={isWaiting} onClick={() => void close()}>Відхилити</Button>
    </li>
  );
}
