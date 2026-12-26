"use client";

import { useEffect, useState } from "react";
import { MoveRight, RotateCcw, RotateCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { cancelLeapCast, keepLeapCast, setLeapPicking, useLeapCastStore, type LeapCast } from "@/lib/components/game/leap-cast";
import { openRollOrRollQuietly } from "@/lib/components/game/quiet-attack-roll";
import type { WorldReply } from "@/rules/world3d/protocol";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { formatFeet } from "@/rules/world3d/units";
import { Stepper, ToolPanel } from "../MapToolbar";
import type { WorldPerson } from "./actors/people";
import type { WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";
import { LeapPick, type LeapCard } from "./staging/leap-pick";
import type { PickKit, PickTool } from "./staging/pick-tool";
import { MAX_PUSH_FEET, MIN_PUSH_FEET, PushPick, type PushCard } from "./staging/push-pick";

type Props = { person: WorldPerson; session: WorldSession; hud: WorldHudStore };
type Done = Extract<WorldReply, { ok: true }>;

/// Майстер відштовхує учасника: спершу видно, де той зупиниться і звідки впаде.
export function PushControl({ person, session, hud }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [pushed, setPushed] = useState<Done | null>(null);
  if (isOpen) return <PushPanel person={person} session={session} hud={hud} onOpen={setIsOpen} onPush={setPushed} />;
  const push = pushed?.push;
  return (
    <>
      <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => { setPushed(null); setIsOpen(true); }}><MoveRight className="h-4 w-4" aria-hidden />Штовхнути</Button>
      {pushed?.message ? <p role="status" className="basis-full text-sm text-slate-100">{pushed.message}</p> : null}
      {push?.dice ? (
        <div role="status" className="flex basis-full flex-wrap items-center gap-2 text-sm text-gold-200">
          <p className="min-w-0 flex-1 basis-40">{person.name} падає на {formatFeet(push.fallMm)}. Кого падіння поранило, той повалений.</p>
          <Button type="button" className="h-11" onClick={() => { rollFallDamage(person, push.dice); setPushed(null); }}>Шкода від падіння: {push.dice}к6</Button>
        </div>
      ) : null}
    </>
  );
}

function PushPanel({ person, session, hud, onOpen, onPush }: Props & { onOpen(isOpen: boolean): void; onPush(reply: Done): void }) {
  const { isBusy } = useStore(hud);
  const { card, pick } = usePick<PushCard, PushPick>(person.key, session, hud, buildPushPick, (reply) => { onPush(reply); onOpen(false); }, () => onOpen(false));
  return (
    <div className="basis-full">
      <ToolPanel title={`Штовхнути: ${person.name}`} onClose={() => onOpen(false)}>
        <p className="text-sm text-slate-300">Торкніться місця, куди штовхнути, або того, хто штовхає.</p>
        {card && pick ? (
          <>
            <Stepper label="Відстань" value={`${card.feet} фт`} canDecrease={card.feet > MIN_PUSH_FEET} canIncrease={card.feet < MAX_PUSH_FEET} onStep={(step) => pick.stretch(step)} />
            <div role="status" className="text-sm">{describePush(card).map((line) => <p key={line} className="text-slate-100">{line}</p>)}</div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" className="h-11 w-11 p-0" aria-label="Повернути напрям ліворуч" onClick={() => pick.turn(1)}><RotateCcw className="h-4 w-4" aria-hidden /></Button>
              <Button type="button" variant="outline" className="h-11 w-11 p-0" aria-label="Повернути напрям праворуч" onClick={() => pick.turn(-1)}><RotateCw className="h-4 w-4" aria-hidden /></Button>
              <Button type="button" className="h-11 flex-1" disabled={isBusy || card.movedMm === null} onClick={() => void pick.confirm()}>Штовхнути</Button>
            </div>
          </>
        ) : null}
      </ToolPanel>
    </div>
  );
}

const buildPushPick = (kit: PickKit<PushCard>) => new PushPick(kit);

export function describePush({ movedMm, stoppedBy, fallMm, dice, slideMm }: PushCard): string[] {
  if (movedMm === null) return ["У той бік немає підлоги"];
  return [
    `Зсунеться на ${formatFeet(movedMm)}${stoppedBy === "wall" ? " — далі стіна" : stoppedBy === "actor" ? " — далі хтось стоїть" : ""}`,
    ...(fallMm ? [`Впаде на ${formatFeet(fallMm)}: ${dice ? `${dice}к6 шкоди` : "без шкоди"}`] : []),
    ...(slideMm ? [`Далі зʼїжджає схилом на ${formatFeet(slideMm)}`] : []),
  ];
}

/// Кидок майстра без нападника: інакше відкритий статблок став би тим, хто бʼє.
function rollFallDamage({ name, target }: WorldPerson, dice: number) {
  openRollOrRollQuietly({
    title: `Падіння: ${name}`, isCreatureRoll: true, rollTarget: target,
    actions: [{ key: "fall", label: "Шкода", count: dice, sides: 6, bonus: 0, isD20: false, damageType: "BLUDGEONING" }],
  });
}

/// Після перезавантаження сторінки комірку вже не повернути, тож без місця заклинання лишається «в руках» до кінця ходу.
export function LeapControl({ person, session, hud }: Props) {
  const cast = useLeapCastStore((state) => state.cast);
  if (!cast) return null;
  if (cast.isPicking) return <LeapPanel cast={cast} person={person} session={session} hud={hud} />;
  return <Button type="button" className="h-11 gap-2" onClick={() => setLeapPicking(true)}><Sparkles className="h-4 w-4" aria-hidden />{cast.name}: обрати місце</Button>;
}

function LeapPanel({ cast, person, session, hud }: Props & { cast: LeapCast }) {
  const { isBusy } = useStore(hud);
  const close = () => hud.getState().isBusy || closeLeap();
  const { card, pick } = usePick<LeapCard, LeapPick>(person.key, session, hud, (kit) => new LeapPick(kit, findSpatialProfile("RULES_2014", cast.spell)!), keepLeapCast, close);
  return (
    <div className="basis-full">
      <ToolPanel title={cast.name} onClose={close}>
        <div role="status" className="text-sm">
          {!card || card.distanceMm === null ? <p className="text-slate-300">Торкніться місця, де опиниться герой.</p>
            : <p className="tabular-nums text-slate-100">{formatFeet(card.distanceMm)}{describeRise(card.riseMm)}</p>}
          {card?.problem ? <p className="text-rose-200">{card.problem}</p> : null}
        </div>
        <Button type="button" className="h-11 w-full" disabled={isBusy || !card || card.distanceMm === null || card.problem !== null} onClick={() => void pick?.confirm()}>Перенестися</Button>
      </ToolPanel>
    </div>
  );
}

const describeRise = (riseMm: number) => (Math.abs(riseMm) < 300 ? "" : ` · ${riseMm > 0 ? "вище" : "нижче"} на ${formatFeet(Math.abs(riseMm))}`);

function closeLeap() {
  const { cast } = useLeapCastStore.getState();
  if (!cast?.isPicking) return;
  if (cast.spending) return cancelLeapCast();
  setLeapPicking(false);
  toast.info(`«${cast.name}» уже витрачено`, { description: `Місце можна обрати в картці героя${cast.turnId === null ? "" : " до кінця ходу"}.` });
}

/// Поки панель відкрита, дотики й клавіші у світі належать її вибору.
function usePick<Card, Pick extends PickTool<Card>>(actorKey: string, session: WorldSession, hud: WorldHudStore, build: (kit: PickKit<Card>) => Pick, onDone: (reply: Done) => void, onCancel: () => void) {
  const [card, setCard] = useState<Card | null>(null);
  const [first] = useState(() => ({ build, onDone, onCancel }));
  const [pick, setPick] = useState<Pick | null>(null);
  const actors = useStore(hud, (state) => state.actors);
  useEffect(() => {
    const tool = first.build({ context: session.context, actorKey, onCard: setCard, onDone: first.onDone, onCancel: first.onCancel });
    session.takeTool(tool);
    session.context.host.focus({ preventScroll: true });
    setPick(tool);
    return () => {
      session.takeTool(null);
      tool.dispose();
    };
  }, [session, actorKey, first]);
  useEffect(() => pick?.refresh(), [pick, actors]);
  return { card, pick };
}
