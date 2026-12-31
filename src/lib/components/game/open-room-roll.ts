"use client";

import { useEffect } from "react";
import { create } from "zustand";
import { toEntitySlug } from "@/lib/slug-utils";
import { shortenSpellName } from "@/lib/logic/spell-name";
import { EMPTY_GAME_ROLL, GAME_ROLL_LIMITS } from "@/rules/game-roll";
import { splitRollTargets, type RollTargetRef } from "@/rules/map-target-picks";
import { findSpellDice } from "@/rules/spell-dice";
import type { Ruleset } from "@/rules/types";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { canCastOnArea, startAreaCast, warnAreaWithoutGrid } from "./area-cast";
import { useGameSessionLiveStore } from "./game-session-live-store";
import { cancelMapTargeting, startMapTargeting } from "./map-targeting";
import { captureGameRollTarget, publishGameRoll } from "./game-roll-publisher";
import { openRollOrRollQuietly } from "./quiet-attack-roll";
import { isZoneStanding } from "./zone-orders";

let openStatblock: Pick<DiceRollContext, "fromCreatureId" | "rollerCreatureId"> = {};

/// Відкритий статблок істоти на полі: кидки з нього несуть, з якої вони істоти, — і після вибору цілі на мапі.
/// Істота гравця бʼє ворогів, істота майстра — героїв, тож майстрова йде окремим полем.
export function useOwnCreatureRolls(creatureId: number | null, isMaster = false) {
  useEffect(() => {
    openStatblock = creatureId === null ? {} : isMaster ? { rollerCreatureId: creatureId } : { fromCreatureId: creatureId };
    return () => {
      openStatblock = {};
    };
  }, [creatureId, isMaster]);
}

const useOpenWorldStore = create<{ sceneId: number | null }>(() => ({ sceneId: null }));
const readOpenWorldScene = () => useOpenWorldStore.getState().sceneId;

/// Відкритий 3D-світ: кидок звідси несе сцену, щоб кожен стіл показав його саме у ній.
export function markOpenWorldScene(sceneId: number | null) {
  useOpenWorldStore.setState({ sceneId });
}

export const isWorldOpen = () => readOpenWorldScene() !== null;
export const useIsWorldOpen = () => useOpenWorldStore(({ sceneId }) => sceneId !== null);

/// Кидок у кімнаті з мапою спершу питає, куди він летить: область — поставити зону, ціль — дотикнути токен.
export function openRoomRoll(input: DiceRollContext) {
  const sceneId = readOpenWorldScene();
  const roll = {
    ...input,
    ...(input.isCreatureRoll ? openStatblock : {}),
    ...(sceneId === null ? {} : { worldCue: { sceneId, from: null, spell: null, volume: null } }),
  };
  const zoneSpell = findLaterZoneSpell(roll);
  if (zoneSpell) return void startLaterZone(roll, zoneSpell);
  openAimedRoll(roll);
}

function openAimedRoll(roll: DiceRollContext) {
  if (!canCastOnArea(roll)) {
    void warnAreaWithoutGrid(roll);
    return openTargetedRoll(roll);
  }
  void startAreaCast(roll).then((isStarted) => (isStarted ? cancelMapTargeting() : openTargetedRoll(roll)));
}

/// Чипом шкоди зі статблока таку зону й накладають: спершу місце, а коли зона вже стоїть, чип бʼє ціль.
// shortcut: any standing zone of the spell counts, not only this creature's; match the owner once two casters of one zone spell meet.
function findLaterZoneSpell({ spell, isCreatureRoll }: DiceRollContext) {
  if (!isCreatureRoll || !spell?.engName || !findSpellDice(spell)?.rollsLater || isZoneStanding(toEntitySlug(spell.engName))) return null;
  return { ...spell, engName: spell.engName };
}

/// Накладання зони читає реєстр 3D-світу, тож їде лише за дотиком: цей файл вантажить кожна сторінка.
async function startLaterZone(roll: DiceRollContext, { engName, level, choice }: NonNullable<ReturnType<typeof findLaterZoneSpell>>) {
  const { startZoneCast } = await import("./zone-cast");
  if (!startZoneCast(engName, roll.subtitle?.split(" · ")[0] ?? roll.title, roll, level, choice)) openAimedRoll(roll);
}

/// Заклинання без кубиків у 3D-світі: стіл бачить мить чаклування. На пласкій мапі показувати нічого.
/// persId — чий це запис, коли лист могли вже закрити; без нього автор той, чий лист відкрито. creature — чаклує істота зі статблока.
export function publishSpellCast({ engName, name, ruleset, slotLabel, isSlotSpent, persId, choice, targets, creature }: { engName: string; name: string; ruleset: Ruleset; slotLabel: string | null; isSlotSpent?: true; persId?: number; choice?: string; targets?: RollTargetRef[]; creature?: { id: number; name: string } }) {
  const sceneId = readOpenWorldScene();
  const target = sceneId === null ? null : creature ? captureGameRollTarget("free", null, creature.id) : findCastAuthor(persId);
  if (sceneId === null || !target) return;
  const label = [creature?.name, shortenSpellName(name), slotLabel?.toLocaleLowerCase("uk")].filter(Boolean).join(" · ").slice(0, GAME_ROLL_LIMITS.label);
  const roll = { ...EMPTY_GAME_ROLL, worldCue: { sceneId, from: null, spell: engName, volume: null, ruleset, ...(choice ? { choice } : {}) }, ...(isSlotSpent ? { isSlotSpent } : {}) };
  publishGameRoll(target, { label, roll, isFromSheet: !creature, kind: null, ...(targets?.length ? { castTargets: splitRollTargets(targets) } : {}) });
}

function findCastAuthor(persId?: number) {
  if (persId === undefined) return captureGameRollTarget("sheet", null);
  const room = captureGameRollTarget("free", null);
  return room && { ...room, persId };
}

/// Ряткидок цілі кидає кімната, тож поза нею чи без ролі майстра кидати нічого.
export function useCanRollTargetSave(): boolean {
  const activeRoomId = useGameSessionStore((state) => state.active?.id ?? null);
  return useGameSessionLiveStore((state) => state.view?.myRole === "GM" && state.view.id === activeRoomId);
}

function openTargetedRoll(roll: DiceRollContext) {
  if (startMapTargeting(roll)) return;
  roll.spending?.keep?.();
  openRollOrRollQuietly({ ...roll, spending: undefined });
}
