import type { DamageDefense } from "@/rules/creature-save";
import { toDamageTypeKey } from "@/rules/damage-parts";
import { findNaturalD20, isBareCast, type GameRoll, type GameRollSource } from "@/rules/game-roll";
import type { GameRollHeroTargetView } from "@/rules/game-roll-hero-target";
import type { GameRollSaveRowView, GameRollSavesView } from "@/rules/game-roll-saves";
import type { GameRollTargetView } from "@/rules/game-roll-target";
import type { RollTargetRef } from "@/rules/map-target-picks";
import { TOKEN_CONDITION_LABELS } from "@/rules/token-conditions";
import type { WorldCue } from "../cue";

/// Подія журналу такою, якою її отримав саме цей глядач: чого йому не показано, того тут немає.
export type RolledEvent = {
  seq: number; authorUserId: number | null; label: string; source: GameRollSource; roll: GameRoll | null;
  target: GameRollTargetView | null; saves: GameRollSavesView | null; heroTarget: GameRollHeroTargetView | null;
  fromCreatureId?: number; castTargets?: RollTargetRef[]; isCancelled?: true; cancelsSeq?: number; confirmsSeq?: number; damageReview?: { isPending: boolean };
};

export type BeatOutcome = "hit" | "miss" | "saved" | "healed" | null;
export type BeatTarget = {
  key: { persId: number } | { creatureId: number };
  outcome: BeatOutcome;
  reaction: "hurt" | "dodge" | null;
  /// Опір, імунітет чи вразливість, що змінили цю шкоду; журнал показує це всім.
  defense: DamageDefense | null;
  /// Рядки над ціллю: «−7», «Промах», «Врятувався».
  notes: string[];
  tone: "harm" | "heal" | "calm";
};
/// Одна дія в бою, готова до показу. kind відрізняє замах від шкоди, що прийшла після нього; cast — чари без кидка й цілі.
export type Beat = {
  seq: number; kind: "attack" | "damage" | "heal" | "save" | "cast"; authorUserId: number | null; fromCreatureId: number | null;
  cue: WorldCue | null; damageType: string | null; isCritical: boolean; isConfirmation: boolean; dice: number; targets: BeatTarget[];
};

export function findBeat(event: RolledEvent): Beat | null {
  const { roll } = event;
  if (!roll || event.isCancelled || event.cancelsSeq || event.source === "MESSAGE") return null;
  const isCast = isBareCast(event);
  const targets = isCast ? listCastTargets(event.castTargets) : event.saves ? listSaveTargets(event.saves.rows) : listRollTargets(event, roll);
  if (!targets.length && !roll.worldCue?.volume && !roll.worldCue?.area && !isCast) return null;
  return {
    seq: event.seq,
    kind: isCast ? "cast" : event.saves ? "save" : (event.target?.kind ?? event.heroTarget?.kind ?? "damage"),
    authorUserId: event.authorUserId,
    fromCreatureId: event.fromCreatureId ?? null,
    cue: roll.worldCue ?? null,
    damageType: roll.damageType ?? roll.worldCue?.damageType ?? (event.saves?.damageType ? toDamageTypeKey(event.saves.damageType) : null),
    isCritical: roll.critical !== undefined || (roll.d20Mode !== null && findNaturalD20(roll) === "NAT_20"),
    isConfirmation: event.confirmsSeq !== undefined,
    dice: roll.groups.reduce((sum, { values }) => sum + values.length, 0),
    targets,
  };
}

/// Чари без кидка вдаються: ціль отримує їх як влучання без хітів і приміток.
const listCastTargets = (targets: readonly RollTargetRef[] = []): BeatTarget[] => targets.map((key) => ({ key, outcome: "hit", reaction: null, defense: null, notes: [], tone: "calm" }));

function listSaveTargets(rows: readonly GameRollSaveRowView[]): BeatTarget[] {
  return rows.flatMap((row): BeatTarget[] => {
    const key = row.persId !== null ? { persId: row.persId } : row.creatureId !== null ? { creatureId: row.creatureId } : null;
    if (!key) return [];
    const defense = findMainDefense(row.defenses);
    const notes = [row.isSaved ? "Врятувався" : null, row.damage ? `−${row.damage}` : null, defense ? DEFENSE_NOTES[defense] : null, row.condition ? TOKEN_CONDITION_LABELS[row.condition] : null].filter((note) => note !== null);
    return [{ key, outcome: row.isSaved ? "saved" : "hit", reaction: row.damage ? "hurt" : row.isSaved ? "dodge" : null, defense, notes: notes.length ? notes : ["Не врятувався"], tone: row.isSaved && !row.damage ? "calm" : "harm" }];
  });
}

function listRollTargets(event: RolledEvent, roll: GameRoll): BeatTarget[] {
  const { target, heroTarget } = event;
  if (heroTarget?.kind === "heal") return [{ key: { persId: heroTarget.persId }, outcome: "healed", reaction: null, defense: null, notes: [`+${heroTarget.healing ?? roll.total}`], tone: "heal" }];
  const found = target?.creatureId ? { ...target, key: { creatureId: target.creatureId } } : heroTarget ? { ...heroTarget, key: { persId: heroTarget.persId } } : null;
  if (!found) return [];
  if (found.kind === "attack") return [{ key: found.key, ...describeAttack(roll, found.isHit) }];
  if (event.damageReview?.isPending) return [{ key: found.key, outcome: "hit", reaction: "hurt", defense: null, notes: ["Шкода чекає майстра"], tone: "calm" }];
  const damage = found.damage ?? roll.total;
  const defense = findMainDefense(found.damageDefenses);
  const notes = [damage ? `−${damage}` : "Без шкоди", ...(defense ? [DEFENSE_NOTES[defense]] : [])];
  return [{ key: found.key, outcome: "hit", reaction: damage ? "hurt" : null, defense, notes, tone: damage ? "harm" : "calm" }];
}

/// Майстер може ще не знати КЗ: тоді показуємо замах без вироку.
function describeAttack(roll: GameRoll, isHit: boolean | null): Omit<BeatTarget, "key"> {
  if (isHit === null) return { outcome: null, reaction: null, defense: null, notes: [], tone: "calm" };
  if (!isHit) return { outcome: "miss", reaction: "dodge", defense: null, notes: ["Промах"], tone: "calm" };
  return { outcome: "hit", reaction: "hurt", defense: null, notes: [findNaturalD20(roll) === "NAT_20" ? "Критичне влучання" : "Влучання"], tone: "harm" };
}

const DEFENSE_NOTES: Record<DamageDefense, string> = { vulnerable: "Вразливість", immune: "Імунітет", resistant: "Опір" };

/// У мішаній шкоді найпомітніша одна: вразливість, далі імунітет, далі опір.
const findMainDefense = (notes: readonly { defense: DamageDefense }[]): DamageDefense | null =>
  (Object.keys(DEFENSE_NOTES) as DamageDefense[]).find((defense) => notes.some((note) => note.defense === defense)) ?? null;

const isSameTarget = (left: BeatTarget["key"], right: BeatTarget["key"]) =>
  "persId" in left ? "persId" in right && left.persId === right.persId : "creatureId" in right && left.creatureId === right.creatureId;

/// Шкода після атаки того самого автора по тій самій цілі: замах за неї вже показано.
export function isAfterAttack(previous: Beat | null, beat: Beat): previous is Beat {
  if (!previous || previous.kind !== "attack" || beat.kind !== "damage" || previous.authorUserId !== beat.authorUserId || previous.fromCreatureId !== beat.fromCreatureId) return false;
  const [before, after] = [previous.targets[0], beat.targets[0]];
  return !!before && !!after && isSameTarget(before.key, after.key);
}

const namesOtherSpell = (attack: Beat, damage: Beat) => !!damage.cue?.spell && damage.cue.spell !== attack.cue?.spell;

/// Кара чи шипи понад удар зброєю: чари грають самі, без другого замаху.
export const isAddedStrike = (previous: Beat | null, beat: Beat): boolean => !beat.isConfirmation && isAfterAttack(previous, beat) && namesOtherSpell(previous, beat);

/// Завершення того самого удару: лише здригання й число.
export const isFollowUp = (previous: Beat | null, beat: Beat): boolean => beat.isConfirmation || (isAfterAttack(previous, beat) && !namesOtherSpell(previous, beat));

export const awaitsDamage = (beat: Beat): boolean => beat.kind === "attack" && beat.targets[0]?.outcome === "hit";

/// Удар і його шкода однією миттю: замах від атаки, наслідок від шкоди.
export function mergeStrike(attack: Beat, damage: Beat): Beat {
  const [hit] = attack.targets;
  const [harm] = damage.targets;
  const [first, ...others] = harm.notes;
  const notes = first.startsWith("−") ? [`${hit.notes[0]} ${first}`, ...others] : [...hit.notes, ...harm.notes];
  return { ...attack, damageType: damage.damageType ?? attack.damageType, isCritical: attack.isCritical || damage.isCritical, dice: damage.dice, targets: [{ ...harm, notes }] };
}

export type StrikeAct = "cast" | "shoot" | "throw" | "slash" | "cut" | "chop" | "bash";
export type StrikeFacts = { isSpell: boolean; isShot: boolean; isClose: boolean; damageType: string | null; seq: number };

export function findStrikeAct({ isSpell, isShot, isClose, damageType, seq }: StrikeFacts): StrikeAct {
  if (isSpell) return "cast";
  if (isShot) return "shoot";
  if (!isClose) return "throw";
  if (damageType === "BLUDGEONING") return "bash";
  if (damageType === "PIERCING") return "cut";
  return seq % 2 ? "slash" : "chop";
}
