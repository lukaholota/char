"use client";

import { toast } from "sonner";
import { create } from "zustand";
import type { AreaSpellList } from "@/lib/actions/game-area-spells";
import { findPressedAction } from "@/lib/components/dice/roll-contexts";
import { useDiceUIStore, type AimSpending, type DiceRollContext } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { findSpellSaveDamage } from "@/rules/creature-save";
import type { AreaPlacement, AreaShape } from "@/rules/game-areas";
import { findGameRollKind } from "@/rules/game-roll-target";
import type { RollTargets } from "@/rules/map-target-picks";
import { showRoomTab } from "@/components/games/room-tabs";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { findOwnSheetPersId } from "./own-sheet-hero";
import { findZoneForm } from "./zone-orders";

export type CastArea = { name: string; shape: AreaShape; sizeFeet: number };
/// show — закляття без кидка: замість кубиків стіл побачить його в поставленій зоні.
export type AreaCast = { sessionId: number; roll: DiceRollContext; engName?: string; area: CastArea; isPlaced: boolean; spending?: AimSpending; show?: (area: AreaPlacement, targets: RollTargets) => void };

const spellLists = new Map<string, Promise<AreaSpellList | null>>();
const readyMapBoards = new Map<number, number>();
const griddedMapBoards = new Map<number, number>();

export const useAreaCastStore = create<{ cast: AreaCast | null }>(() => ({ cast: null }));

/// Список заклинань з областю не змінюється посеред гри, тож тягнемо його раз на героя в кімнаті.
/// Дію вантажимо ліниво: лист і статблоки імпортують цей модуль, а серверна дія тягне за собою next-auth.
export function loadAreaSpells(sessionId: number, persId = findOwnSheetPersId(useGameSessionLiveStore.getState().view)) {
  const key = `${sessionId}:${persId ?? ""}`;
  const cached = spellLists.get(key);
  if (cached) return cached;
  const loading = import("@/lib/actions/game-area-spells").then(({ listAreaSpellsAction }) => listAreaSpellsAction(sessionId, persId)).then((result) => (result.ok ? result.value : null)).catch(() => null);
  spellLists.set(key, loading);
  void loading.then((list) => list === null && spellLists.delete(key));
  return loading;
}

/// Цілі обирають дотиком по токену на будь-якій мапі; зону заклинання ставлять лише там, де є сітка.
export function registerReadyMapBoard(sessionId: number, hasGrid: boolean) {
  const releases = [countMapBoard(readyMapBoards, sessionId), hasGrid ? countMapBoard(griddedMapBoards, sessionId) : null];
  return () => releases.forEach((release) => release?.());
}

function countMapBoard(boards: Map<number, number>, sessionId: number) {
  boards.set(sessionId, (boards.get(sessionId) ?? 0) + 1);
  return () => {
    const left = (boards.get(sessionId) ?? 1) - 1;
    if (left > 0) boards.set(sessionId, left);
    else boards.delete(sessionId);
  };
}

/// Кімната, у якій зараз відкрита мапа; поза нею кидок іде як звичайно.
export function findMapRoomId({ needsGrid = false }: { needsGrid?: boolean } = {}): number | null {
  const sessionId = useGameSessionLiveStore.getState().view?.id ?? null;
  if (sessionId === null || useGameSessionStore.getState().active?.id !== sessionId) return null;
  return (needsGrid ? griddedMapBoards : readyMapBoards).has(sessionId) ? sessionId : null;
}

/// Лоток минулого кидка закрив би панель вибору з кнопкою «Кинути».
export function showMapForPicking() {
  useDiceUIStore.getState().close();
  showRoomTab("map");
}

/// Кидок з ряткидком і областю (заклинання чи подих істоти) спершу просить поставити зону на мапі.
export async function startAreaCast({ spending, ...roll }: DiceRollContext): Promise<boolean> {
  const sessionId = findCastSessionId(roll);
  const area = sessionId === null ? null : await findCastArea(sessionId, roll);
  if (sessionId === null || !area) return false;
  openAreaCast({ sessionId, roll, area, isPlaced: false, spending });
  return true;
}

/// «Павутиння» чи «Туманна хмара» нічого не кидають, але місце на мапі в них є.
export async function startShownAreaCast(engName: string, { spending, show }: Pick<AreaCast, "spending" | "show">): Promise<boolean> {
  const sessionId = findMapRoomId({ needsGrid: true });
  const area = sessionId === null ? null : await findListedArea(sessionId, engName);
  if (sessionId === null || !area) return false;
  openAreaCast({ sessionId, roll: { title: area.name, actions: [] }, engName, area, isPlaced: false, spending, show });
  return true;
}

function openAreaCast(cast: AreaCast) {
  cancelAreaCast();
  useAreaCastStore.setState({ cast });
  showMapForPicking();
}

export const canCastOnArea = (roll: DiceRollContext) => findCastSessionId(roll) !== null;

/// Без сітки зону не виміряти у футах: кидок іде по токену, а гравець бачить чому.
export async function warnAreaWithoutGrid(roll: DiceRollContext) {
  const sessionId = hasSaveEffect(roll) && findMapRoomId({ needsGrid: true }) === null ? findMapRoomId() : null;
  const area = sessionId === null ? null : await findCastArea(sessionId, roll);
  if (area) toast.info(`«${area.name}»: на мапі без сітки зону не поставити, тож оберіть ціль токеном`, { description: "Сітку вмикає майстер: «Сітка» на панелі мапи." });
}

function findCastSessionId(roll: DiceRollContext): number | null {
  return hasSaveEffect(roll) ? findMapRoomId({ needsGrid: true }) : null;
}

function hasSaveEffect(roll: DiceRollContext): boolean {
  const save = roll.targetSave;
  return Boolean(findPressedAction(roll)?.targetSave || save?.effect || (save?.spell && findSpellSaveDamage(save.spell)));
}

async function findCastArea(sessionId: number, roll: DiceRollContext): Promise<CastArea | null> {
  if (roll.targetArea) return { name: roll.targetArea.label, shape: roll.targetArea.shape, sizeFeet: roll.targetArea.sizeFeet };
  const engName = roll.targetSave?.spell?.engName;
  if (!engName) return null;
  const listed = await findListedArea(sessionId, engName);
  if (listed && !listed.isFlatOnly) return listed;
  return (roll.worldCue ? findWorldArea(engName, roll.title) : null) ?? listed;
}

const findListedArea = async (sessionId: number, engName: string): Promise<(CastArea & { isFlatOnly?: true }) | null> => (await loadAreaSpells(sessionId))?.spells.find((spell) => spell.engName === engName) ?? null;

/// Відкритий 3D-світ знає власну форму зони: вона переважає пласку лінію замість стіни.
function findWorldArea(engName: string, name: string): CastArea | null {
  const form = findZoneForm(engName);
  return form && { name, shape: form.shape, sizeFeet: form.sizeFeet };
}

/// Перша мапа, що побачила каст, ставить зону; друга (на весь екран) його вже не підхопить.
export function placeAreaCast(sessionId: number): AreaCast | null {
  const cast = useAreaCastStore.getState().cast;
  if (!cast || cast.isPlaced || cast.sessionId !== sessionId) return null;
  useAreaCastStore.setState({ cast: { ...cast, isPlaced: true } });
  return cast;
}

/// Зону поставлено: витрачене лишається витраченим.
export function keepAreaCast() {
  takeAreaCast()?.keep?.();
}

/// Закриває зону без кидка й повертає витрачене на закляття.
export function cancelAreaCast() {
  takeAreaCast()?.giveBack();
}

function takeAreaCast() {
  const { cast } = useAreaCastStore.getState();
  useAreaCastStore.setState({ cast: null });
  return cast?.spending;
}

/// Кидок шкоди чи ряткидка йде одразу: зону вже обрано, тож панель лише показує результат. area — зона на пласкій мапі.
export function castOnArea({ show, ...cast }: AreaCast, targets: RollTargets, area?: AreaPlacement) {
  keepAreaCast();
  if (show && area) return show(area, targets);
  const worldCue = cast.roll.worldCue && area ? { ...cast.roll.worldCue, area } : cast.roll.worldCue;
  const damage = findPressedAction(cast.roll)?.targetSave ? undefined : cast.roll.actions.find((action) => findGameRollKind(action) === "damage");
  useDiceUIStore.getState().openRoll({ ...cast.roll, ...(worldCue ? { worldCue } : {}), areaTargets: targets, ...(damage ? { autoRollKey: damage.key } : {}) });
}
