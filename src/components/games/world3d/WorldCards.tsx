"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Blinds, Cog, DoorClosed, DoorOpen, Eye, EyeOff, Flame, FlameKindling, Lock, MapPinPlus, Package, RotateCw, Undo2, UserPlus, Users, WifiOff, X } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { findTargetName, useMapTargetingStore, type MapTargeting } from "@/lib/components/game/map-targeting";
import { cn } from "@/lib/utils";
import { isLootThing } from "@/rules/world3d/loot";
import { TRAP_STOP } from "@/rules/world3d/mechanisms";
import type { WorldThing } from "@/rules/world3d/things";
import { formatFeet } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { GameAvatar } from "../GameAvatar";
import { Segmented, Stepper, ToolPanel } from "../MapToolbar";
import { useShareMapPick } from "../CombatTracker";
import { frameDuel } from "./actors/frame-duel";
import { listWorldPeople, type WorldPerson } from "./actors/people";
import { BudgetButtons } from "./BudgetButtons";
import { FormNote } from "./FormNote";
import { describeSlowdown, STATE_NAMES } from "./hud-voice";
import { useFocusReturn } from "./keep-focus";
import { LootCard } from "./loot/LootCard";
import { LootRequests } from "./loot/LootRequests";
import { LowStrip, LowTargeting } from "./LowStrip";
import { useLowScreen } from "../use-low-screen";
import { MechanismCards } from "./MechanismCards";
import { PersonCard } from "./PersonCard";
import { shortenRisks } from "./shorten-risks";
import { WorldStatblock } from "./WorldStatblock";
import { ZoneCards } from "./ZoneCards";
import { HELPLESS } from "./session/can-lead";
import { isSceneFighting } from "./session/scene-fight";
import { TABLE_BUSY, ZONE_UNSENT, type AimCard, type GroupCard, type PlanCard, type TargetCard, type ThingReach, type WallCard, type WorldHudStore } from "./session/world-hud-store";
import type { WorldSession } from "./session/world-session";
import type { PersonSheet } from "./use-person-sheet";

type Props = { view: GameSessionView; session: WorldSession; hud: WorldHudStore; sheet: PersonSheet };

/// Під рукою завжди одна картка: те, що зараз вирішує людина.
export function WorldCards({ view, session, hud, sheet, isUnderStrip, className }: Props & { isUnderStrip?: boolean; className?: string }) {
  const { actors, aim, group, candidates, candidateId, placingKey, placingProblem, isPlacingBodiless, isPlacingDropped, plan, thing, selectedKey, isCardQuiet, problem, retry, trouble, isBusy, isGoing, nearby, targetCard: pointed, openCardId } = useStore(hud);
  const targeting = useMapTargetingStore((state) => state.targeting);
  const targetCard = warnOwnHero(view, targeting, pointed);
  const { hands } = session;
  const picks = targeting?.picks;
  useEffect(() => {
    const { targeting: aimed } = useMapTargetingStore.getState();
    if (aimed?.picks.length) frameDuel(session.context, aimed);
  }, [session, picks]);
  const isTargeting = targeting !== null;
  /// Відкрита зона забирала б дотики собі, і ціль було б не обрати.
  useEffect(() => { if (isTargeting) session.aim.cancel(); }, [session, isTargeting]);
  const isAiming = isTargeting || aim !== null;
  /// Вікно під час прицілювання ховало б ціль; картка збоку цілитися не заважає.
  const isCovering = isAiming && !sheet.isWide;
  const openCreature = isCovering ? undefined : view.creatures.find(({ id }) => id === openCardId);
  useEffect(() => { if (isCovering) hud.setState({ openCardId: null }); }, [hud, isCovering]);
  useFocusReturn(openCreature !== undefined && !sheet.isWide, () => session.context.host);
  const canLeadGroup = !isSceneFighting() && !view.isArchived && actors.filter(({ canMove }) => canMove).length > 1 && actors.some(({ key, canMove }) => key === selectedKey && canMove) && (view.myRole === "GM" || !listWorldPeople(view).get(selectedKey ?? "")?.isDown);
  const card = targeting ? <LowTargeting view={view} targeting={targeting} card={targetCard} notes={targetCard ? <TargetNotes card={targetCard} /> : null} />
    : aim ? <LowAim aim={aim} session={session} />
    : candidates ? (
      <Solid>
        <ToolPanel title="Що тут є" onClose={() => hands.press("Escape")}>
          <ul className="space-y-1">
            {candidates.map(({ id, label, note }) => (
              <li key={id}>
                <button type="button" onClick={() => hands.choose(id)} className={cn("flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-sm text-slate-200 hover:bg-white/10", id === candidateId && "bg-arcane-300/20 ring-1 ring-inset ring-arcane-300/60")}>
                  <span className="min-w-0 truncate">{label}</span>
                  {note ? <span className="shrink-0 text-slate-400">{note}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        </ToolPanel>
      </Solid>
    )
    : placingKey ? <PlacingCard person={listWorldPeople(view).get(placingKey)} problem={placingProblem} isBodiless={isPlacingBodiless} isDropped={isPlacingDropped} onCancel={() => hands.startPlacing(null)} />
    : group ? <GroupPanel group={group} isBusy={isBusy} session={session} />
    : plan && !isGoing ? <PlanRow plan={plan} isBusy={isBusy} session={session}>{selectedKey ? <BudgetButtons view={view} actorKey={selectedKey} session={session} hud={hud} offered={plan.isBeyond ? ["stand", "dash"] : ["stand"]} /> : null}</PlanRow>
    : thing && isLootThing(thing.thing) ? <LootCard key={thing.thing.key} view={view} thing={thing.thing} reach={thing.reach} session={session} hud={hud} />
    : thing ? <ThingRow thing={thing.thing} reach={thing.reach} isMaster={view.myRole === "GM"} isBusy={isBusy} session={session} />
    : selectedKey && (!isCardQuiet || isSceneFighting()) ? <Card className={TWO_COLUMNS_ON_PHONE}><PersonCard key={selectedKey} view={view} actorKey={selectedKey} session={session} hud={hud} sheet={sheet} />{canLeadGroup ? <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => { hands.gather(selectedKey); session.wake(); }}><Users className="h-4 w-4" aria-hidden />Вести разом</Button> : null}</Card>
    : null;
  const notice = findNotice(problem, actors.some(({ isHeld }) => isHeld), view.myRole === "GM");
  /// Поки звʼязку немає, повтор не вдасться: на 320×568 рядок із ним не лишав місця картці героя. Повернеться зі звʼязком.
  const canRetry = problem === TABLE_BUSY || problem === ZONE_UNSENT;
  const isUnderBuildButton = view.canBuildWorlds && view.myRole === "GM" && !view.isArchived;
  const top = `calc(100% - ${isUnderBuildButton ? "4.25rem" : "1rem"}${isUnderStrip ? " - var(--world-strip, 0px)" : ""})`;
  return (
    <div data-hud style={{ "--cards-max": top } as CSSProperties} className={cn("pointer-events-none flex max-h-[var(--cards-max)] flex-col justify-end gap-2 [&>*]:pointer-events-auto [&>:is(ul,section)]:min-h-11 [&>:is(ul,section)]:shrink [&>section:has(ul)]:min-h-24", className, isAiming && "max-h-[60%] [@container(min-width:40rem)]:max-h-[var(--cards-max)] [@container(min-width:40rem)]:w-[calc(100%-11rem)] [@container(min-width:40rem)]:max-w-[34rem]")}>
      {trouble ? <p className="flex items-center gap-2 rounded-xl bg-slate-950/90 px-3 py-2 text-sm text-gold-200 ring-1 ring-white/10"><WifiOff className="h-4 w-4 shrink-0" aria-hidden />{trouble}</p> : null}
      {notice && !(trouble && canRetry) ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-950/90 px-3 py-2 text-sm text-rose-200 ring-1 ring-rose-300/30">
          <p role="alert" className="flex-1">{notice}</p>
          {canRetry && retry ? <Button type="button" variant="outline" className="h-11 gap-2" disabled={isBusy} onClick={retry}><RotateCw className="h-4 w-4" aria-hidden />Повторити</Button> : null}
        </div>
      ) : null}
      {!card && nearby.length ? (
        <div className="flex flex-wrap gap-1">
          {nearby.slice(0, 3).map((near) => <Button key={`${near.kind}:${near.key}`} type="button" variant="outline" className="h-11 gap-2 bg-slate-950/85" onClick={() => hands.inspect(near)}><ThingIcon thing={near} />{near.name}</Button>)}
        </div>
      ) : null}
      <LootRequests session={session} hud={hud} />
      {view.myRole === "GM" && !view.isArchived && !isAiming ? <MechanismCards view={view} session={session} hud={hud} /> : null}
      <ZoneCards view={view} session={session} hud={hud} />
      {card}
      {openCreature ? <WorldStatblock key={openCreature.id} view={view} creature={openCreature} session={session} isWide={sheet.isWide} isAiming={isAiming} onClose={() => hud.setState({ openCardId: null })} /> : null}
    </div>
  );
}

/// Гравцеві рядок про пастку стоїть рівно доти, доки герой чекає; майстер має картку пастки, йому досить відповіді на його дію.
function findNotice(problem: string | null, isHeld: boolean, isGm: boolean): string | null {
  const notes = problem?.split(". ") ?? [];
  const isHoldShown = isHeld && (!isGm || notes.includes(TRAP_STOP));
  return [...notes.filter((note) => note !== TRAP_STOP), ...(isHoldShown ? [TRAP_STOP] : [])].join(". ") || null;
}

/// Вдарити себе гра дозволяє, але не мовчки: палець міг промахнутися.
function warnOwnHero(view: GameSessionView, targeting: MapTargeting | null, card: TargetCard | null): TargetCard | null {
  if (!targeting || !("roll" in targeting) || targeting.isHeal || targeting.cast || targeting.roll.rollerCreatureId !== undefined) return card;
  const own = targeting.picks.find((pick) => "persId" in pick && view.myPersIds.includes(pick.persId));
  if (!own) return card;
  const { warnings, ...rest } = card ?? { name: findTargetName(view, own), facts: [], advantages: [], disadvantages: [], warnings: [] };
  return { ...rest, warnings: ["Це ваш герой", ...warnings] };
}

const Solid = ({ children }: { children: ReactNode }) => <div className="min-h-0 overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90">{children}</div>;
/// Поки відкрито панель дії, вузький екран показує лише її: решта картки ховала б місце, якого треба торкнутися.
const ONLY_OPEN_PANEL = "[@container(max-width:40rem)]:[&:has([data-map-tool-panel])>:not(:has([data-map-tool-panel]))]:hidden";
/// На телефоні дії героя йдуть у два стовпці: картка в повний зріст ховала б того, до кого щойно поїхала камера.
const TWO_COLUMNS_ON_PHONE = "max-sm:grid max-sm:grid-cols-2 max-sm:[&>:not(button):not(:first-child)]:col-span-2 max-sm:[&_button:not([aria-label])>svg]:hidden max-sm:[&_button]:px-2";

const Card = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn("flex min-h-0 flex-wrap items-center gap-2 overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90 p-3 shadow-xl shadow-black/50 ring-1 ring-white/10 [@media(max-height:30rem)]:[&_button:not([aria-label])>svg]:hidden", ONLY_OPEN_PANEL, className)}>{children}</div>;
const PlacingCard = ({ person, problem, isBodiless, isDropped, onCancel }: { person: WorldPerson | undefined; problem: string | null; isBodiless: boolean; isDropped: boolean; onCancel(): void }) => (
  <Card>
    {person ? <GameAvatar src={person.imageUrl} name={person.name} className="h-9 w-9" /> : null}
    <div className="min-w-0 flex-1 text-sm text-slate-200">
      <p>{person ? <>{isDropped ? "Ставимо" : "У руці"} <span className="text-slate-100">«{person.name}»</span>{isDropped ? "…" : ": натисніть там, де поставити"}</> : "Натисніть там, де поставити"}</p>
      <FormNote form={person?.form ?? null} />
      {isBodiless ? <p className="text-xs text-slate-400">Власної 3D-моделі ще нема: стане фігурка з портретом</p> : null}
      <p role="status" className="text-rose-200 empty:hidden">{problem}</p>
    </div>
    <Button type="button" variant="outline" className="h-11" onClick={onCancel}>Скасувати</Button>
  </Card>
);

function PlanRow({ plan, isBusy, session, children }: { plan: PlanCard; isBusy: boolean; session: WorldSession; children: ReactNode }) {
  const { hands } = session;
  const act = (change: () => void) => () => { change(); session.wake(); };
  const notes = [
    plan.isHandClimb ? "лише вилізши по стіні" : null,
    plan.pins ? `проміжних точок: ${plan.pins}` : null,
    Math.abs(plan.riseMm) >= 300 ? `${plan.riseMm > 0 ? "підйом" : "спуск"} ${formatFeet(Math.abs(plan.riseMm))}` : null,
    ...plan.slowdowns.map(describeSlowdown),
    plan.leftMm === null ? null : plan.isBeyond ? (plan.turns > 1 ? `до цілі ${plan.turns} ходи, зараз — до позначки на шляху` : "зараз — до позначки на шляху") : `лишиться ${formatFeet(plan.leftMm - plan.costMm)}`,
  ].filter(Boolean);
  return (
    <Card>
      <PlanNotes plan={plan} notes={notes} />
      {plan.heightMm === null ? null : (
        <div className="flex basis-full flex-wrap items-center gap-2">
          <div className="min-w-56 flex-1"><Stepper label="Висота" value={formatFeet(plan.heightMm)} canDecrease={plan.heightMm > 0} onStep={(direction) => act(() => hands.liftGoal(direction))()} /></div>
          {plan.flight === "held" ? <Button type="button" variant="outline" className="h-11" onClick={act(hands.land)}>Сісти</Button> : null}
          {plan.flight === "landing" ? <Button type="button" variant="outline" className="h-11" onClick={act(hands.keepLevel)}>Тримати висоту</Button> : null}
        </div>
      )}
      {children}
      {plan.pins ? <Button type="button" variant="outline" className="h-11 w-11 px-0" aria-label="Прибрати останню точку" title="Прибрати останню точку" onClick={act(hands.unpinPoint)}><Undo2 className="h-4 w-4" aria-hidden /></Button> : null}
      {plan.isPinned ? null : <Button type="button" variant="outline" className="h-11 gap-2 px-3" onClick={act(hands.pinPoint)}><MapPinPlus className="h-4 w-4" aria-hidden />Далі звідси</Button>}
      <Button type="button" variant="outline" className="h-11" onClick={act(() => hands.dropPlan())}>Ні</Button>
      <Button type="button" className="h-11 grow px-5" disabled={!plan.canStop || isBusy} onClick={act(() => void hands.confirmMove())}>{plan.isHandClimb ? "Лізти" : plan.isBeyond ? "Іти, скільки є" : "Іти"}</Button>
    </Card>
  );
}

/// На низькому екрані — два рядки, а повний текст за дотиком: інакше картка закриває і героя, і ціль руху.
function PlanNotes({ plan, notes }: { plan: PlanCard; notes: (string | null)[] }) {
  const isLow = useLowScreen();
  const [isOpen, setIsOpen] = useState(false);
  const place = cn("min-w-0 flex-1 text-left text-sm", plan.pins && !isLow ? "basis-full" : "basis-40");
  const risks = plan.risks ?? [];
  const cost = <span className="text-base tabular-nums text-slate-100">{formatFeet(plan.costMm)}</span>;
  const full = (
    <>
      <span className="block">{cost}</span>
      {plan.isPinned ? <span className="block text-slate-200">Точку закріплено. Торкніться, куди далі</span> : null}
      {notes.length ? <span className="block text-slate-400">{notes.join(" · ")}</span> : null}
      {risks.map((risk) => <span key={risk} className="block text-gold-200">{risk}</span>)}
    </>
  );
  if (!isLow) return <div className={place}>{full}</div>;
  return (
    <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)} className={cn(place, "min-h-11 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-arcane-300")}>
      {isOpen ? full : (
        <>
          <span className="block truncate text-slate-400">{cost}{[plan.isPinned ? "торкніться, куди далі" : null, ...notes].filter(Boolean).map((note) => ` · ${note}`)}</span>
          {risks.length ? <span className="block truncate text-gold-200">{shortenRisks(risks)}</span> : null}
        </>
      )}
    </button>
  );
}

function GroupPanel({ group, isBusy, session }: { group: GroupCard; isBusy: boolean; session: WorldSession }) {
  const { hands } = session;
  useShareMapPick({ persIds: group.members.flatMap(({ persId }) => persId ?? []), creatureIds: group.members.flatMap(({ creatureId }) => creatureId ?? []) });
  const act = (change: () => void) => () => { change(); session.wake(); };
  const hint = group.members.length < 2 ? "Додайте ще когось: торкніться фігурки чи імені" : group.hasGoal ? "Тіні показують, де стануть" : "Торкніться місця збору";
  const chip = "flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm";
  return (
    <Card>
      <div className="flex w-full items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-sm text-slate-200">{hint}</p>
        <Button type="button" variant="ghost" className="h-11 w-11 shrink-0 px-0" aria-label="Не вести разом" title="Не вести разом" onClick={act(() => hands.group.clear())}><X className="h-4 w-4" aria-hidden /></Button>
      </div>
      <ul aria-label="Хто йде" className="flex max-h-40 w-full flex-wrap gap-1 overflow-y-auto overscroll-contain">
        {[...group.members.map((member) => ({ ...member, isIn: true })), ...group.others.map((member) => ({ ...member, isIn: false }))].map(({ key, name, isIn }) => (
          <li key={key}>
            <button type="button" aria-pressed={isIn} onClick={act(() => hands.group.toggle(key))} className={cn(chip, isIn ? "border-gold-300/40 bg-gold-300/10 text-gold-200 hover:bg-gold-300/20" : "border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200")}>
              {name}{isIn ? <X className="h-4 w-4 shrink-0" aria-hidden /> : <UserPlus className="h-4 w-4 shrink-0" aria-hidden />}
            </button>
          </li>
        ))}
      </ul>
      {group.hasGoal ? <Button type="button" className="h-12 w-full" disabled={!group.canGo || isBusy} onClick={act(() => void hands.confirmGather())}>Іти сюди разом: {group.members.length}</Button> : null}
    </Card>
  );
}

/// Причини, а не вирок: перевагу, укриття й дальність підтверджує стіл.
function TargetNotes({ card }: { card: TargetCard }) {
  const facts = [...card.facts, card.cover].filter(Boolean);
  const rows = [
    { title: "Перевага", texts: card.advantages, tone: "text-emerald-200" },
    { title: "Перешкода", texts: card.disadvantages, tone: "text-rose-200" },
  ].filter(({ texts }) => texts.length);
  return (
    <section aria-label={`Ціль: ${card.name}`} aria-live="polite" className="space-y-1 text-sm">
      <p className="text-base text-slate-100">{card.name}</p>
      {facts.length ? <p className="tabular-nums text-slate-300">{facts.join(" · ")}</p> : null}
      {rows.map(({ title, texts, tone }) => <p key={title} className={tone}>{title}: {texts.join("; ")}</p>)}
      {rows.length > 1 ? <p className="text-slate-300">Перевага й перешкода гасять одна одну</p> : null}
      {card.warnings.map((warning) => <p key={warning} className="text-gold-200">{warning}</p>)}
    </section>
  );
}

function ThingRow({ thing, reach, isMaster, isBusy, session }: { thing: WorldThing; reach: ThingReach; isMaster: boolean; isBusy: boolean; session: WorldSession }) {
  const { hands } = session;
  const canReach = reach === "near" || isMaster;
  const isPlain = thing.kind === "light" || thing.kind === "lever";
  const setOpening = (state: "open" | "closed" | "barred") => void hands.send({ kind: "opening", key: thing.key, state });
  return (
    <Card>
      <div className="min-w-0 flex-1 basis-32 text-sm">
        <p className="text-base text-slate-100">{thing.name}</p>
        <p className="text-slate-400">{STATE_NAMES[thing.state]}{thing.isCurtained ? ", заслонено" : ""}{thing.isSecret ? ` · ${isPlain || thing.state === "open" ? "таємне, гравці не бачать" : "таємне: гравці побачать, щойно відчините"}` : ""}</p>
      </div>
      {isMaster && !isPlain && thing.state !== "open" ? <Button type="button" variant="outline" className="h-11 gap-2" disabled={isBusy} onClick={() => setOpening(thing.state === "barred" ? "closed" : "barred")}><Lock className="h-4 w-4" aria-hidden />{thing.state === "barred" ? "Відімкнути" : "Замкнути"}</Button> : null}
      {isMaster && thing.isSecret ? <Button type="button" variant="outline" className="h-11 gap-2" disabled={isBusy} onClick={() => void hands.send({ kind: "reveal", key: thing.key, isRevealed: true })}><Eye className="h-4 w-4" aria-hidden />Відкрити гравцям</Button> : null}
      {canReach && thing.isCurtained !== undefined ? <Button type="button" variant="outline" className="h-11 gap-2" disabled={isBusy} onClick={() => void hands.send({ kind: "curtain", key: thing.key, state: thing.isCurtained ? "open" : "drawn" })}><Blinds className="h-4 w-4" aria-hidden />{thing.isCurtained ? "Розслонити" : "Заслонити"}</Button> : null}
      {!canReach && reach !== "far" ? <p className="text-sm text-slate-300">{reach === "waiting" ? "Зараз не ваш хід" : HELPLESS}</p>
        : !canReach ? <Button type="button" className="h-11" onClick={() => hands.approach(thing)}>Підійти</Button>
        : thing.kind === "lever" ? <Button type="button" className="h-11" disabled={isBusy} onClick={() => void hands.send({ kind: "pull", nodeId: thing.nodeId })}>Потягнути</Button>
        : thing.kind === "light" ? <Button type="button" className="h-11" disabled={isBusy} onClick={() => void hands.send({ kind: "light", nodeId: thing.nodeId, state: thing.state === "on" ? "off" : "on" })}>{thing.state === "on" ? "Погасити" : "Засвітити"}</Button>
        : <Button type="button" className="h-11" disabled={isBusy} onClick={() => setOpening(thing.state === "open" ? "closed" : "open")}>{thing.state === "open" ? "Зачинити" : "Відчинити"}</Button>}
    </Card>
  );
}

function ThingIcon({ thing }: { thing: WorldThing }) {
  const Icon = isLootThing(thing) ? Package : thing.isSecret ? EyeOff : thing.kind === "lever" ? Cog : thing.kind === "light" ? (thing.state === "on" ? Flame : FlameKindling) : thing.state === "open" ? DoorOpen : DoorClosed;
  return <Icon className="h-4 w-4" aria-hidden />;
}

const TONES = { own: "text-arcane-100", ally: "text-emerald-200", foe: "text-rose-200", neutral: "text-slate-200" };

type AimProps = { aim: AimCard; session: WorldSession };

function LowAim({ aim, session }: AimProps) {
  const act = (change: () => void) => () => { change(); session.wake(); };
  const friends = listFriends(aim);
  const note = aim.obstacle ? { text: aim.obstacle, tone: "text-rose-200" }
    : friends && aim.isPlaced ? { text: friends, tone: "text-gold-200" }
    : aim.warning ? { text: aim.warning, tone: "text-gold-200" }
    : { text: describeAim(aim), tone: "text-slate-300" };
  const details = (
    <>
      <p className="text-sm text-slate-300">{describeAim(aim)}</p>
      {[aim.obstacle, friends, aim.warning].filter(Boolean).map((text) => <p key={text} className="text-sm text-gold-200">{text}</p>)}
      {aim.wall ? <WallTools wall={aim.wall} isPlaced={aim.isPlaced} act={act} control={session.aim} /> : null}
      <AimTurns aim={aim} act={act} control={session.aim} />
      <AimTargets aim={aim} act={act} control={session.aim} />
    </>
  );
  return (
    <LowStrip title={aim.name} headline={aim.name} note={note} details={details} onClose={act(() => session.aim.cancel())}>
      {aim.wall && !aim.isPlaced
        ? <Button type="button" variant="outline" className="h-11 shrink-0 px-3" onClick={act(session.aim.pinPoint)}>Поставити точку</Button>
        : <Button type="button" className="h-11 shrink-0 px-4" disabled={!aim.isPlaced || aim.obstacle !== null} onClick={act(() => session.aim.confirm())}>{nameAimAction(aim)}</Button>}
    </LowStrip>
  );
}

const listChosen = ({ targets }: AimCard) => targets.filter(({ isSkipped }) => !isSkipped);

function listFriends(aim: AimCard): string | null {
  const friends = listChosen(aim).filter(({ tone }) => tone === "own" || tone === "ally");
  return friends.length ? `Зачепить своїх: ${friends.map(({ name }) => name).join(", ")}` : null;
}

function nameAimAction(aim: AimCard): string {
  const count = listChosen(aim).length;
  return aim.moveFeet !== null ? "Пересунути" : count ? `Чаклувати: цілей ${count}` : "Чаклувати";
}

function describeAim({ wall, isPlaced, distanceMm, moveFeet, save }: AimCard): string {
  const step = wall ? `${describeWallStep(wall, isPlaced)} ` : isPlaced ? "" : "Торкніться місця. ";
  const distance = distanceMm === null ? null : moveFeet !== null ? `Від нинішнього місця ${formatFeet(distanceMm)} з ${moveFeet}` : `${wall && !wall.isRound ? "До початку" : "До центру"} ${formatFeet(distanceMm)}`;
  return step + [distance, save].filter(Boolean).join(" · ");
}

type AimTools = { aim: AimCard; act(change: () => void): () => void; control: WorldSession["aim"] };

function AimTurns({ aim, act, control }: AimTools) {
  return (
    <>
      <Stepper label="Висота" value={formatFeet(aim.heightMm)} onStep={(direction) => act(() => control.lift(direction))()} />
      {aim.canTurn ? <Button type="button" variant="outline" className="h-11 w-full gap-2" onClick={act(() => control.spin(1))}><RotateCw className="h-4 w-4" aria-hidden />Повернути</Button> : null}
    </>
  );
}

function AimTargets({ aim, act, control }: AimTools) {
  if (!aim.targets.length) return <p className="text-sm text-slate-400">У зоні нікого</p>;
  return (
    <ul aria-label="Цілі" className="flex gap-1 overflow-x-auto overscroll-contain [&>li]:shrink-0">
      {aim.targets.map(({ key, name, tone, isSkipped }) => (
        <li key={key}><button type="button" aria-pressed={!isSkipped} onClick={act(() => control.toggle(key))} className={cn("min-h-11 rounded-xl border border-white/10 px-3 text-sm hover:bg-white/10", isSkipped ? "text-slate-400 line-through" : TONES[tone])}>{name}</button></li>
      ))}
    </ul>
  );
}

function describeWallStep({ isRound, points, leftMm }: WallCard, isPlaced: boolean): string {
  if (isRound) return isPlaced ? "Торкніться іншого місця, щоб перенести." : "Торкніться місця центру.";
  if (!points) return "Торкніться місця, де починається стіна.";
  const left = leftMm ? ` Лишилось ${formatFeet(leftMm)}.` : "";
  return isPlaced && !leftMm ? "Стіну простягнуто на всю довжину." : `Торкніться, куди вона йде далі.${left}`;
}

function WallTools({ wall, isPlaced, act, control }: { wall: WallCard; isPlaced: boolean; act(change: () => void): () => void; control: WorldSession["aim"] }) {
  return (
    <>
      {wall.forms.length > 1 ? <Segmented label="Форма стіни" value={wall.formKey} options={wall.forms.map(({ key, name }) => ({ value: key, label: name }))} onChange={(key) => act(() => control.pickForm(key))()} isTwoRows={wall.forms.length > 2} /> : null}
      {wall.sides.length ? <Segmented label="Який бік палить" value={wall.sideKey} options={wall.sides.map(({ key, name }) => ({ value: key, label: name }))} onChange={(key) => act(() => control.pickSide(key))()} /> : null}
      <div className="flex flex-wrap gap-2">
        {isPlaced ? null : <Button type="button" variant="outline" className="h-11 flex-1 gap-2" onClick={act(control.pinPoint)}><MapPinPlus className="h-4 w-4" aria-hidden />Поставити точку</Button>}
        {wall.points ? <Button type="button" variant="outline" className="h-11 flex-1 gap-2" onClick={act(control.unpinPoint)}><Undo2 className="h-4 w-4" aria-hidden />Прибрати точку</Button> : null}
      </div>
    </>
  );
}
