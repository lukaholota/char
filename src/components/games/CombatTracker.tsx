"use client";

import { findIdInGroupKey } from "@/rules/map-group";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronLeft, ChevronRight, Dices, Swords, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { create } from "zustand";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  addCombatantsAction,
  removeCombatantAction,
  advanceCombatTurnAction,
  endCombatAction,
  endOwnCombatTurnAction,
  setCombatantInitiativeAction,
  startCombatAction,
} from "@/lib/actions/game-sessions";
import { askServer } from "@/lib/offline/ask-server";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { moveTurn as moveTurnPosition, type CombatantView, type CombatPick, type CombatView } from "@/rules/game-combat";
import type { GameSessionView } from "@/server/db/game-sessions";
import { changeRollTarget } from "./RoomRollTarget";
import { PortraitScaleHandle } from "./PortraitScaleHandle";
import { CARD_WIDTH, CombatantItem, CombatantPortrait, SpotlightPortraitButton, usePortraitScaleStyle } from "./CombatantItem";
import { usePortraitSpotlight, type PortraitSpotlightInput } from "./use-token-conditions";
import { WorldPortraitButton, WorldPortraitsContext } from "./world-portraits";
import { sendOptimistic, useOptimistic } from "./optimistic-values";
import { askToConfirm } from "@/components/ui/confirm-dialog";

type CommandResult<T> = { ok: true; value: T } | { ok: false; error: string };

type TurnShown = { round: number; currentId: number | null };
const findTurnKey = (sessionId: number) => `combat-turn:${sessionId}`;

/// Хід, переданий майстром, видно одразу: і в черзі, і кільцем на токені.
export function useShownCombat(view: GameSessionView): CombatView | null {
  const combat = view.combat;
  const turn = useOptimistic<TurnShown | null>(findTurnKey(view.id), null);
  return useMemo(() => (combat && turn ? { ...combat, ...turn } : combat), [combat, turn]);
}

/// Де стоять портрети: поверх верхнього краю мапи (мапа лишається на весь екран) або окремим рядом над нею.
export type PortraitPlacement = { isOverMap: boolean; onChange: (isOverMap: boolean) => void };
const OVER_MAP = "bg-slate-950/90 shadow-xl shadow-black/50";

function PlacementButton({ placement }: { placement: PortraitPlacement }) {
  const label = placement.isOverMap ? "Винести портрети в ряд над мапою" : "Покласти портрети на мапу";
  const Arrow = placement.isOverMap ? ArrowUpToLine : ArrowDownToLine;
  return (
    <Button type="button" variant="ghost" onClick={() => placement.onChange(!placement.isOverMap)} aria-label={label} title={label} className="h-11 w-11 shrink-0 p-0 text-slate-300">
      <Arrow className="h-4 w-4" aria-hidden />
    </Button>
  );
}

export function CombatTracker({ view, placement }: { view: GameSessionView; placement?: PortraitPlacement }) {
  const canControl = view.myRole === "GM" && !view.isArchived;
  const combat = useShownCombat(view);
  const areRollsElsewhere = useGameSessionStore((state) => state.isHydrated && state.active?.id !== view.id);
  const rollHere = areRollsElsewhere && !canControl ? () => changeRollTarget(view, true) : undefined;
  if (combat) return <ActiveCombat rollHere={rollHere} sessionId={view.id} combat={combat} canControl={canControl} myUserId={view.isArchived ? null : view.myUserId} canAddCreatures={view.viewedSceneId === combat.sceneId} fightSceneName={view.viewedSceneId === combat.sceneId ? undefined : view.scenes.find(({ id }) => id === combat.sceneId)?.name} placement={placement} findSpotlight={(combatant) => findCombatantSpotlight(view, combatant)} />;
  return canControl ? <StartCombatButton view={view} /> : null;
}

type HeroMember = GameSessionView["members"][number];

function findHeroSpotlight(view: GameSessionView, hero: HeroMember): PortraitSpotlightInput {
  const canToggle = !view.isArchived && (view.myRole === "GM" || hero.userId === view.myUserId);
  return { sessionId: view.id, sceneId: view.viewedSceneId, token: { kind: "hero", id: hero.heroId }, conditions: hero.conditions, canToggle };
}

/// Портрет істоти дотиком відкриває статблок, тож її підсвітку майстер вмикає на токені, а тут вона лише видна.
function findCombatantSpotlight(view: GameSessionView, combatant: CombatantView): PortraitSpotlightInput | null {
  if (combatant.creature) return { sessionId: view.id, sceneId: view.viewedSceneId, token: { kind: "creature", id: combatant.creature.id }, conditions: combatant.creature.conditions, canToggle: false };
  const hero = view.members.find((member) => member.persId !== null && member.persId === combatant.hero?.persId);
  return hero ? findHeroSpotlight(view, hero) : null;
}

function useCombatCommand() {
  const router = useModeRouter();
  const [isPending, startTransition] = useTransition();
  const run = <T,>(command: () => Promise<CommandResult<T>>, onDone?: (value: T) => void) =>
    startTransition(async () => {
      const result = await askServer(command());
      if (!result) return;
      if (!result.ok) return void toast.error(result.error);
      onDone?.(result.value);
      router.refresh();
    });
  return { isPending, run };
}

/// Рамка вибору живе в мапі, а «Почати бій» — поза нею: вибрані токени ділимо тут, щоб бій почався лише з ними.
const useMapPickStore = create<{ pick: CombatPick }>(() => ({ pick: null }));

export function useShareMapPick(pick: NonNullable<CombatPick>) {
  const key = `${pick.persIds.join(",")}|${pick.creatureIds.join(",")}`;
  useEffect(() => {
    useMapPickStore.setState({ pick: pick.persIds.length + pick.creatureIds.length ? pick : null });
    return () => useMapPickStore.setState({ pick: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- новий обʼєкт вибору на кожен рендер; змінюється лише набір id
  }, [key]);
}

function StartCombatButton({ view }: { view: GameSessionView }) {
  const { isPending, run } = useCombatCommand();
  const pick = useMapPickStore((state) => state.pick);
  const pickedCount = pick ? pick.persIds.length + pick.creatureIds.length : 0;
  const start = () => run(() => startCombatAction(view.id, pick), ({ combatantCount }) => captureGameEvent("game_combat_started", { combatant_count: combatantCount }));
  return (
    <Button type="button" variant="outline" onClick={start} disabled={isPending} title="Усі, хто на цій сцені. Гравців бій нікуди не переносить. Лише декого — виділіть рамкою чи Shift-кліком. Істотам ініціативу кине сервер, гравці кидають самі з листа" className="h-11 gap-2 px-3">
      <Swords className="h-4 w-4" aria-hidden />
      {pickedCount ? `Почати бій з вибраними: ${pickedCount}` : "Почати бій"}
    </Button>
  );
}

export function collectCombatPick(view: GameSessionView, keys: string[]) {
  const persIds = keys.flatMap((key) => (key.startsWith("hero-") ? (view.members.find((member) => member.heroId === findIdInGroupKey(key))?.persId ?? []) : []));
  const creatureIds = keys.filter((key) => key.startsWith("creature-")).map(findIdInGroupKey);
  return { persIds, creatureIds };
}

/// rollHere є лише в гравця, чиї кидки зараз ідуть не в цю кімнату.
type ActiveCombatProps = { rollHere?: () => void; sessionId: number; combat: CombatView; canControl: boolean; myUserId: number | null; canAddCreatures: boolean; fightSceneName?: string; placement?: PortraitPlacement; findSpotlight: (combatant: CombatantView) => PortraitSpotlightInput | null };

/// Поки на мапі відкрита панель, вибір цілі чи лоток кубиків, бій стискається в рядок над ними, щоб хід не загубився за краєм екрана.
export const CompactCombatContext = createContext(false);

/// На телефоні у 3D черга спершу згорнута: розгорнута забирає половину екрана світу.
export const FoldedQueueContext = createContext(false);

/// Поза боєм стоять лише герої, без ініціативи. Відкрита панель чи інструмент забирає їх із мапи, а з ряду над нею — лише на вузькому екрані.
export function PartyPortraits({ view, placement }: { view: GameSessionView; placement?: PortraitPlacement }) {
  const isCompact = useContext(CompactCombatContext);
  const portraitScaleStyle = usePortraitScaleStyle();
  const heroes = view.members.filter((member) => member.persId !== null);
  if (heroes.length === 0) return null;
  return (
    <div style={portraitScaleStyle} className={cn("min-w-0 [container-type:inline-size]", isCompact && (placement?.isOverMap ? "hidden" : "hidden [@container(min-width:40rem)]:block"))}>
      <div className="group/portraits pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-1">
        <span aria-hidden className={cn("shrink-0 rounded-md px-1 text-sm text-slate-400", placement?.isOverMap && cn(OVER_MAP, "text-slate-100"))}>Герої</span>
        <ul aria-label="Герої" className="flex min-w-0 gap-3 overflow-x-auto px-2.5 pb-2.5 pt-4">
          {heroes.map((hero) => (
            <li key={hero.heroId} className={cn("shrink-0", CARD_WIDTH)}>
              <PartyHeroPortrait hero={hero} spotlight={findHeroSpotlight(view, hero)} />
            </li>
          ))}
        </ul>
        <PortraitScaleHandle className={placement?.isOverMap ? OVER_MAP : undefined} />
        {placement ? <span className={cn("shrink-0 rounded-md", placement.isOverMap && OVER_MAP)}><PlacementButton placement={placement} /></span> : null}
      </div>
    </div>
  );
}

function PartyHeroPortrait({ hero, spotlight: spotlightInput }: { hero: HeroMember; spotlight: PortraitSpotlightInput }) {
  const spotlight = usePortraitSpotlight(spotlightInput);
  const worldPortraits = useContext(WorldPortraitsContext);
  const name = hero.persName ?? hero.name;
  const portrait = <CombatantPortrait creature={null} avatarUrl={hero.avatarUrl} name={name} isCurrent={false} isDown={hero.lifeState.kind === "dead"} spotlight={spotlight.style} />;
  if (worldPortraits) return <WorldPortraitButton portraits={worldPortraits} actorKey={`hero:${hero.heroId}`} name={name}>{portrait}</WorldPortraitButton>;
  return <SpotlightPortraitButton control={spotlight.control} name={name}>{portrait}</SpotlightPortraitButton>;
}

/// world — над відкритим 3D-світом: один рядок навіть на телефоні, бо кожен зайвий забирає місце в полотна.
type CombatLook = "open" | "folded" | "compact" | "world";

/// Ширину міряє секція бою: на вузькій — заголовок, портрети й кнопки згори донизу, на широкій — в один ряд над мапою.
const LOOK_LAYOUT: Record<CombatLook, string> = {
  open: "grid gap-2 [@container(min-width:48rem)]:grid-cols-[auto_minmax(0,1fr)_auto] [@container(min-width:48rem)]:items-center [@container(min-width:48rem)]:gap-x-4",
  folded: "flex flex-wrap items-center gap-2",
  compact: "flex flex-wrap items-center gap-2",
  world: "flex flex-wrap items-center gap-1",
};
const TURN_PLACE: Record<CombatLook, string> = {
  open: "min-w-0 flex-1 [@container(min-width:48rem)]:-order-1 [@container(min-width:48rem)]:flex-none",
  folded: "w-full [@container(min-width:30rem)]:ml-auto [@container(min-width:30rem)]:w-auto",
  compact: "ml-auto",
  world: "ml-auto [@container(max-width:30rem)]:[&>:nth-last-child(2)]:hidden",
};

function ActiveCombat({ sessionId, combat, canControl, myUserId, canAddCreatures, fightSceneName, placement, findSpotlight, rollHere }: ActiveCombatProps) {
  const isCompact = useContext(CompactCombatContext);
  const { isPending, run } = useCombatCommand();
  const isFoldedAtFirst = useContext(FoldedQueueContext);
  const [chosenQueue, setIsQueueShown] = useState<boolean | null>(null);
  const isQueueShown = chosenQueue ?? !isFoldedAtFirst;
  const queueId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const look: CombatLook = isCompact ? "compact" : isQueueShown ? "open" : isFoldedAtFirst ? "world" : "folded";
  const [isOpen, isWorld] = [look === "open", look === "world"];
  const currentTurnText = describeCurrentTurn(combat, canControl ? null : myUserId, !rollHere);
  const turnText = fightSceneName ? `${currentTurnText} · бій на сцені «${fightSceneName}»` : currentTurnText;
  const mustRollHere = rollHere && owesInitiative(combat, myUserId);
  const selected = useMapPickStore((state) => canControl ? state.pick : null);
  const newCreatureIds = selected?.creatureIds.filter((id) => !combat.combatants.some((entry) => entry.creature?.id === id)) ?? [];
  const pick = selected ? {
    persIds: selected.persIds.filter((id) => !combat.combatants.some((entry) => entry.hero?.persId === id)),
    creatureIds: canAddCreatures ? newCreatureIds : [],
  } : null;
  const count = pick ? pick.persIds.length + pick.creatureIds.length : 0;
  const addHint = !canAddCreatures && newCreatureIds.length ? "Істот можна додати зі сцени, де йде бій" : "Вибрані вже в черзі ходів";
  const addSelected = () => {
    if (!pick || !count) return;
    run(() => addCombatantsAction(sessionId, pick), ({ addedCount }) => {
      captureGameEvent("game_combatants_added", { added_count: addedCount });
      if (!addedCount) toast.info("Вибрані вже в бою");
    });
  };
  const current = combat.combatants.find((combatant) => combatant.id === combat.currentId);
  useCenterCurrentCombatant(listRef, combat.currentId);
  const portraitScaleStyle = usePortraitScaleStyle();
  const controls = canControl ? { sessionId, combat, rounds: combat.round, isPending, run } : null;
  const isMyTurn = !canControl && myUserId !== null && current?.hero?.userId === myUserId;
  const editInitiative = (combatantId: number, initiative: number) =>
    run(() => setCombatantInitiativeAction(sessionId, combatantId, initiative), () => captureGameEvent("game_combat_initiative_edited", {}));
  return (
    <div style={portraitScaleStyle} className="shrink-0 [container-type:inline-size]">
      <section aria-label="Бій" className={cn("group/portraits pointer-events-auto rounded-2xl border border-arcane-400/30", isWorld ? "p-1" : "p-2", placement?.isOverMap ? cn("mx-auto w-fit max-w-full", OVER_MAP) : "bg-arcane-500/5")}>
        <div className={LOOK_LAYOUT[look]}>
          <div className={cn("flex min-w-0 items-center gap-x-2 pl-1", isOpen ? "[@container(min-width:48rem)]:max-w-[14rem] [@container(min-width:48rem)]:flex-wrap" : "flex-1")}>
            {isWorld ? <WorldTurn round={combat.round} turnText={turnText} /> : <h2 className="shrink-0 font-rpg-display text-lg text-slate-50">{isCompact ? `Раунд ${combat.round}` : `Бій · раунд ${combat.round}`}</h2>}
            {isCompact ? null : (
              <Button type="button" variant="ghost" aria-expanded={isQueueShown} aria-controls={queueId} onClick={() => setIsQueueShown(!isQueueShown)} aria-label={isQueueShown ? "Згорнути чергу" : "Показати чергу"} title={isQueueShown ? "Згорнути чергу" : "Показати чергу"} className="h-11 w-11 shrink-0 p-0 text-slate-300">
                <ChevronDown className={cn("h-4 w-4", isQueueShown && "rotate-180")} aria-hidden />
              </Button>
            )}
            {placement ? <PlacementButton placement={placement} /> : null}
            {isOpen ? <PortraitScaleHandle /> : null}
            {isWorld ? null : <p aria-live="polite" className={cn("min-w-0 flex-1 text-sm leading-tight text-slate-300", isOpen ? "line-clamp-2 [@container(min-width:48rem)]:line-clamp-none [@container(min-width:48rem)]:basis-full" : "line-clamp-3")}>{turnText}</p>}
          </div>
          {isOpen ? (
            <ol id={queueId} ref={listRef} aria-label="Черга ходів" className="relative flex min-w-0 items-end gap-3 overflow-x-auto px-2.5 pb-2.5 pt-4 [&>li:first-child]:ml-auto [&>li:last-child]:mr-auto">
              {combat.combatants.map((combatant) => (
                <CombatantItem key={combatant.id} combatant={combatant} isCurrent={combatant.id === combat.currentId} canEdit={canControl} spotlight={findSpotlight(combatant)} onEditInitiative={editInitiative} onRemove={canControl ? () => run(() => removeCombatantAction(sessionId, combatant.id)) : undefined} />
              ))}
            </ol>
          ) : null}
          {controls || isMyTurn || mustRollHere ? (
            <div className={isOpen ? "flex flex-wrap items-center gap-2 [@container(min-width:48rem)]:w-52 [@container(min-width:48rem)]:flex-col [@container(min-width:48rem)]:flex-nowrap [@container(min-width:48rem)]:items-stretch" : "contents"}>
              {count ? <Button type="button" variant="ghost" onClick={addSelected} disabled={isPending} className="min-h-11 gap-2"><UserPlus aria-hidden className="size-4" />Додати в бій{count > 1 ? ` · ${count}` : ""}</Button> : null}
              {selected && count === 0 ? <p role="status" className="px-2 text-center text-sm text-slate-300">{addHint}</p> : null}
              {controls && isOpen ? <FinishCombatButton {...controls} /> : null}
              {controls ? <TurnButtons {...controls} className={TURN_PLACE[look]} /> : null}
              {mustRollHere ? (
                <Button type="button" onClick={rollHere} className={cn("h-11 gap-2 px-3", TURN_PLACE[look])}>
                  <Dices className="h-4 w-4" aria-hidden />
                  Кидати сюди
                </Button>
              ) : null}
              {isMyTurn && current ? <EndOwnTurnButton sessionId={sessionId} combat={combat} combatantId={current.id} className={TURN_PLACE[look]} /> : null}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

const NOW_ACTS = "Зараз ходить: ";

/// Раунд над іменем, а «Зараз ходить» лише вголос: так хід — один рядок і на телефоні; прохання кинути ініціативу займає два.
function WorldTurn({ round, turnText }: { round: number; turnText: string }) {
  const isOthersTurn = turnText.startsWith(NOW_ACTS);
  return (
    <div className="min-w-0 flex-1 text-sm leading-tight">
      <h2 className="font-rpg-display text-slate-400">Раунд {round}</h2>
      <p aria-live="polite" title={turnText} className="line-clamp-2 text-slate-100">{isOthersTurn ? <span className="sr-only">{NOW_ACTS}</span> : null}{isOthersTurn ? turnText.slice(NOW_ACTS.length) : turnText}</p>
    </div>
  );
}

type CombatControlsProps = { sessionId: number; combat: CombatView; rounds: number; isPending: boolean; run: ReturnType<typeof useCombatCommand>["run"] };

function findTurnAfter(combat: CombatView, step: 1 | -1): TurnShown {
  const index = combat.combatants.findIndex((combatant) => combatant.id === combat.currentId);
  const next = moveTurnPosition({ round: combat.round, index: Math.max(0, index) }, combat.combatants.length, step);
  return { round: next.round, currentId: combat.combatants[next.index]?.id ?? combat.currentId };
}

/// Між двома своїми ходами гравця могла стати істота, якої він не бачить: до відповіді сервера хід нічий.
function findTurnAfterOwn(combat: CombatView): TurnShown {
  const next = findTurnAfter(combat, 1);
  return next.currentId === combat.currentId ? { ...next, currentId: null } : next;
}

const owesInitiative = (combat: CombatView, userId: number | null) => userId !== null && combat.combatants.some(({ hero, initiative }) => hero?.userId === userId && initiative === null);

/// Гравцю — скільки ходів до його героя: можна готуватися, поки ходять інші.
function describeCurrentTurn(combat: CombatView, myUserId: number | null, areRollsHere: boolean): string {
  const currentIndex = combat.combatants.findIndex((combatant) => combatant.id === combat.currentId);
  const current = combat.combatants[currentIndex];
  if (combat.combatants.length === 0) return "У черзі нікого немає";
  if (owesInitiative(combat, myUserId)) return areRollsHere ? "Киньте ініціативу з листа — вона стане в чергу сама" : "Ініціативи не видно: кидки йдуть не сюди";
  if (!current) return "Хід майстра";
  if (myUserId !== null && current.hero?.userId === myUserId) return "Ваш хід";
  const myIndex = myUserId === null ? -1 : combat.combatants.findIndex((combatant) => combatant.hero?.userId === myUserId);
  const name = current.hero?.name ?? current.creature?.label;
  if (myIndex < 0) return `${NOW_ACTS}${name}`;
  const turnsUntilMine = (myIndex - currentIndex + combat.combatants.length) % combat.combatants.length;
  return `${NOW_ACTS}${name} · ваш хід ${turnsUntilMine === 1 ? "наступний" : `через ${turnsUntilMine}`}`;
}

function EndOwnTurnButton({ sessionId, combat, combatantId, className }: { sessionId: number; combat: CombatView; combatantId: number; className: string }) {
  const endTurn = async () => {
    const result = await sendOptimistic(findTurnKey(sessionId), findTurnAfterOwn(combat), () => endOwnCombatTurnAction(sessionId, combatantId));
    if (result.ok) captureGameEvent("game_combat_turn_advanced", { step: 1 });
  };
  return (
    <Button type="button" onClick={() => void endTurn()} className={cn("h-11 gap-1 px-4 text-base", className)}>
      Завершити хід
      <ChevronRight className="h-4 w-4" aria-hidden />
    </Button>
  );
}

function TurnButtons({ sessionId, combat, className }: CombatControlsProps & { className: string }) {
  const moveTurn = async (step: 1 | -1) => {
    const result = await sendOptimistic(findTurnKey(sessionId), findTurnAfter(combat, step), () => advanceCombatTurnAction(sessionId, step));
    if (result.ok) captureGameEvent("game_combat_turn_advanced", { step });
  };
  return (
    <div className={cn("flex gap-2", className)}>
      <Button type="button" variant="outline" onClick={() => void moveTurn(-1)} aria-label="Назад" title="Назад" className="h-11 w-11 shrink-0 p-0">
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </Button>
      <Button type="button" onClick={() => void moveTurn(1)} className="h-11 min-w-0 flex-1 gap-1 px-3 text-base">
        Наступний хід
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

function FinishCombatButton({ sessionId, rounds, isPending, run }: CombatControlsProps) {
  const finish = async () => {
    if (!(await askToConfirm({ title: "Завершити бій?", description: "Черга ініціативи зникне.", confirmLabel: "Завершити бій", isDestructive: true }))) return;
    run(() => endCombatAction(sessionId), () => captureGameEvent("game_combat_ended", { rounds }));
  };
  return (
      <Button type="button" variant="ghost" onClick={finish} disabled={isPending} className="h-11 shrink-0 px-3 text-rose-200 hover:text-rose-100">
        Завершити бій
      </Button>
  );
}

function useCenterCurrentCombatant(listRef: React.RefObject<HTMLOListElement | null>, currentId: number | null) {
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !item) return;
    list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
  }, [listRef, currentId]);
}
