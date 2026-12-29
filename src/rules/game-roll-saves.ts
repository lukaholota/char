import type { D20Mode } from "./dice-roll";
import { canSeeHiddenCreature, isRowId, scaleDamage, type GameRoll, type HiddenCreature } from "./game-roll";
import { findSpellSaveDamage, type CreatureSaveResult, type DamageDefense, type DamageType, type SaveDieRoll, type SaveEffect } from "./creature-save";
import { ABILITY_KEYS } from "./feat-grants";
import { isRuleConditionKey, type RuleConditionKey } from "./token-conditions";
import type { AbilityKey, DamageTypeKey } from "./types";
import { toDamageTypeKey } from "./damage-parts";
import { toEntitySlug } from "@/lib/slug-utils";
import { isSpellChoice } from "./world3d/spells/spell-choices";

export const MAX_SAVE_TARGETS = 40;
const DC_RANGE = { min: 1, max: 40 } as const;
const DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"] as const satisfies readonly DamageType[];

/// choice — варіант закляття з реєстру (`spell-choices.ts`): вид шкоди, дія, форма.
export type SaveSpellRef = { engName: string; level: number; ruleset: "RULES_2014" | "RULES_2024"; choice?: string };
/// spell — заклинання з листа чи статблоку, ефект сервер бере з таблиці; без нього ефект прийшов із дії статблоку, і такий кидок приймається лише від майстра чи того, хто керує істотою.
export type GameRollSavesDraft = { creatureIds: number[]; persIds: number[]; spell: SaveSpellRef | null; effect: SaveEffect; dc: number };
/// Що надсилає клієнт: ефект заклинання сервер бере з довідника сам, тож effect потрібен лише дії статблоку.
export type GameRollSavesRequest = { creatureIds: number[]; persIds: number[]; spell: SaveSpellRef | null; effect?: SaveEffect; dc: number };

/// Рядок героя хітів не знімає: їх знімає гравець на своєму листі, тож hpChange там завжди null.
/// isConditionAdded — провал справді додав стан (його не було), тож скасування його зніме.
export type StoredSaveRow = CreatureSaveResult & { creatureId?: number; persId?: number; name: string; hpBefore: number | null; hpChange: number | null; tempHpChange?: number; isUndone: boolean; isAppliedToSheet?: boolean; isConditionAdded?: boolean; hidden?: HiddenCreature };
export type StoredSaves = { ability: AbilityKey; dc: number; damageType: DamageType | null; secondDamageType?: DamageType; isHalfOnSave: boolean; condition?: RuleConditionKey; rows: StoredSaveRow[] };

export type GameRollSaveRowView = {
  name: string;
  creatureId: number | null;
  persId: number | null;
  isSaved: boolean;
  damage: number;
  condition: RuleConditionKey | null;
  isAppliedToSheet: boolean;
  /// Опори видно всім: гравець має знати, чому шкода менша за кинуту.
  defenses: SaveDefense[];
  isUndone: boolean;
  gm: { d20: number[]; mode: D20Mode; bonus: number; dice: SaveDieRoll[]; total: number; isAutoFail: boolean; hitPointsBefore: number | null; hitPointsAfter: number | null; canUndo: boolean } | null;
};
export type GameRollSavesView = { ability: AbilityKey; dc: number; damageType: DamageType | null; secondDamageType?: DamageType; rows: GameRollSaveRowView[] };

export type SaveDefense = { damageType: DamageTypeKey; defense: DamageDefense };
export type SaveDamageParts = { rolledDamage: number; secondRolledDamage: number };

/// Друга група кубиків — шкода другого типу; бонус і додаткові кубики лишаються в першій частині.
export function splitSaveDamage(roll: Pick<GameRoll, "groups" | "total" | "damageMultiplier" | "critical">, effect: SaveEffect): SaveDamageParts {
  const secondBase = effect.secondDamageType ? (roll.groups[1]?.values ?? []).reduce((sum, value) => sum + value, 0) : 0;
  const secondRolledDamage = scaleDamage(roll.critical === "TOTAL" ? secondBase * 2 : secondBase, roll.damageMultiplier);
  return { rolledDamage: Math.max(0, roll.total - secondRolledDamage), secondRolledDamage };
}

/// undefined — запис зіпсований, null — ряткидків немає. Площа у світі може прийти без цілей: прихованих додає сервер.
export function parseGameRollSaves(raw: unknown, isArea = false): GameRollSavesDraft | null | undefined {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "object") return undefined;
  const { creatureIds, persIds = [], spell = null, effect, dc } = raw as Record<string, unknown>;
  if (!isIdList(creatureIds) || !isIdList(persIds)) return undefined;
  const targetCount = creatureIds.length + persIds.length;
  if ((targetCount < 1 && !isArea) || targetCount > MAX_SAVE_TARGETS) return undefined;
  if (!Number.isInteger(dc) || (dc as number) < DC_RANGE.min || (dc as number) > DC_RANGE.max) return undefined;
  const spellRef = spell === null ? null : parseSpellRef(spell);
  if (spell !== null && !spellRef) return undefined;
  const saveEffect = spellRef ? findSpellSaveDamage(spellRef) : parseSaveEffect(effect);
  if (!saveEffect) return undefined;
  return { creatureIds: [...new Set(creatureIds)], persIds: [...new Set(persIds)], spell: spellRef, effect: saveEffect, dc: dc as number };
}

/// Без виду шкоди й без стану ефект мало що значить, але кидок лишається в журналі.
function parseSaveEffect(raw: unknown): SaveEffect | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { ability, damageType, isHalfOnSave, condition } = raw as Record<string, unknown>;
  if (!ABILITY_KEYS.includes(ability as AbilityKey) || (damageType !== null && !DAMAGE_TYPES.includes(damageType as DamageType)) || typeof isHalfOnSave !== "boolean") return null;
  if (condition !== undefined && !isRuleConditionKey(condition)) return null;
  return { ability: ability as AbilityKey, damageType: damageType as DamageType | null, isHalfOnSave, ...(condition ? { condition } : {}) };
}

function parseSpellRef(raw: unknown): SaveSpellRef | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { engName, level, ruleset, choice } = raw as Record<string, unknown>;
  if (typeof engName !== "string" || !Number.isInteger(level) || (ruleset !== "RULES_2014" && ruleset !== "RULES_2024")) return null;
  if (choice === undefined) return { engName, level: level as number, ruleset };
  return typeof choice === "string" && isSpellChoice(ruleset, toEntitySlug(engName), choice) ? { engName, level: level as number, ruleset, choice } : null;
}

const isIdList = (value: unknown): value is number[] => Array.isArray(value) && value.every(isRowId);

/// Гравці бачать успіх чи провал і шкоду; кидок, бонус, опір і хіти — лише майстер.
export function buildGameRollSavesView(saves: StoredSaves | undefined, viewer: { isGm: boolean; userId?: number }): GameRollSavesView | null {
  const shown = (saves?.rows ?? []).filter((row) => canSeeHiddenCreature(row.hidden, viewer));
  if (!saves || !shown.length) return null;
  return {
    ability: saves.ability,
    dc: saves.dc,
    damageType: saves.damageType,
    ...(saves.secondDamageType ? { secondDamageType: saves.secondDamageType } : {}),
    rows: shown.map((row) => ({
      name: row.name,
      creatureId: row.creatureId ?? null,
      persId: row.persId ?? null,
      isSaved: row.isSaved,
      damage: row.damage,
      condition: viewer.isGm || !row.isUndone ? row.condition ?? null : null,
      isAppliedToSheet: row.isAppliedToSheet ?? false,
      defenses: listSaveDefenses(saves, row),
      isUndone: row.isUndone,
      gm: viewer.isGm
        ? {
            d20: row.d20,
            mode: row.mode,
            bonus: row.bonus,
            dice: row.dice ?? [],
            total: row.total,
            isAutoFail: row.isAutoFail,
            hitPointsBefore: row.hpBefore,
            hitPointsAfter: row.hpBefore !== null && row.hpChange !== null ? row.hpBefore - row.hpChange : null,
            canUndo: ((row.hpChange ?? 0) > 0 || (row.tempHpChange ?? 0) > 0 || Boolean(row.isConditionAdded)) && !row.isUndone,
          }
        : null,
    })),
  };
}

function listSaveDefenses(saves: StoredSaves, row: StoredSaveRow): SaveDefense[] {
  const parts: Array<[DamageType | null | undefined, DamageDefense | null | undefined]> = [[saves.damageType, row.defense], [saves.secondDamageType, row.secondDefense]];
  return parts.flatMap(([damageType, defense]) => (damageType && defense ? [{ damageType: toDamageTypeKey(damageType), defense }] : []));
}
