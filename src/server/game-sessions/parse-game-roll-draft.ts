import { parseRollTargets, type RollTargets } from "@/rules/map-target-picks";
import { isCueChoice, parseWorldCue } from "@/rules/world3d/cue";
import { MOST_CAST_PICKS } from "@/rules/world3d/combat/cast-target";
import { findGameRollProblem, GAME_ROLL_LIMITS, isBareCast, isGameRollVisibility, isRowId, type GameRoll } from "@/rules/game-roll";
import { parseGameRollHeroTarget } from "@/rules/game-roll-hero-target";
import { parseGameRollSaves } from "@/rules/game-roll-saves";
import { findGameRollTargetProblem, parseGameRollTarget } from "@/rules/game-roll-target";
import type { GameRollDraft } from "@/server/db/game-roll-events";

export const MAX_ROLL_BODY_BYTES = 8 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ROLL_AGE_MS = 24 * 60 * 60_000;

export function parseGameRollDraft(body: unknown, now = Date.now()): { draft: GameRollDraft } | { problem: string } {
  if (typeof body !== "object" || body === null) return { problem: "body is not an object" };
  const input = body as Record<string, unknown>;
  if (typeof input.idempotencyKey !== "string" || !UUID.test(input.idempotencyKey)) return { problem: "bad idempotency key" };
  if (!isGameRollVisibility(input.visibility)) return { problem: "bad visibility" };
  if (input.source !== "CHARACTER" && input.source !== "FREE") return { problem: "bad source" };
  if (input.persId !== null && !isRowId(input.persId)) return { problem: "bad pers" };
  if (input.fromCreatureId !== undefined && !(input.source === "FREE" && isRowId(input.fromCreatureId))) return { problem: "bad roller creature" };
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (!label || label.length > GAME_ROLL_LIMITS.label) return { problem: "bad label" };
  const rolledAt = typeof input.rolledAt === "string" ? new Date(input.rolledAt) : null;
  if (!rolledAt || Number.isNaN(rolledAt.getTime())) return { problem: "bad roll time" };
  const saves = parseGameRollSaves(input.saves, hasWorldVolume(input.roll));
  if (saves === undefined) return { problem: "bad saves" };
  const isSaveOnly = saves?.effect.damageType === null && !hasDice(input.roll);
  const rollProblem = findGameRollProblem(input.roll, { isDiceless: isSaveOnly || isBareCastInput(input) });
  if (rollProblem) return { problem: rollProblem };
  if (saves?.effect.secondDamageType && (input.roll as GameRoll).groups.length !== 2) return { problem: "damage of two types needs two dice groups" };
  if (hasForeignChoice((input.roll as GameRoll).worldCue)) return { problem: "bad spell choice" };
  const target = parseGameRollTarget(input.target);
  if (target === undefined) return { problem: "bad target" };
  const heroTarget = parseGameRollHeroTarget(input.heroTarget);
  if (heroTarget === undefined) return { problem: "bad hero target" };
  if ([target, saves, heroTarget].filter(Boolean).length > 1) return { problem: "a roll has one kind of target" };
  if (saves && !saves.spell && input.source !== "FREE") return { problem: "action saves come from a statblock" };
  const castTargets = input.castTargets === undefined ? undefined : parseCastTargets(input);
  if (castTargets === null) return { problem: "bad cast target" };
  const kind = target?.kind ?? heroTarget?.kind ?? (saves && !isSaveOnly ? "damage" : null);
  const targetProblem = kind ? findGameRollTargetProblem(input.roll as GameRoll, kind) : null;
  if (targetProblem) return { problem: targetProblem };
  return {
    draft: {
      idempotencyKey: input.idempotencyKey.toLowerCase(),
      visibility: input.visibility,
      source: input.source,
      persId: input.persId,
      label,
      roll: pickRollFields(input.roll as GameRoll),
      rolledAt: alignRollTime(rolledAt, readClientTime(input.sentAt), now),
      target,
      saves,
      heroTarget,
      fromCreatureId: input.fromCreatureId ?? null,
      isInitiative: input.isInitiative === true && input.source === "CHARACTER" && !target && !saves && !heroTarget,
      ...(castTargets ? { castTargets } : {}),
    },
  };
}

const hasForeignChoice = (cue: unknown): boolean =>
  typeof cue === "object" && cue !== null && "choice" in cue && !isCueChoice("ruleset" in cue ? cue.ruleset : null, "spell" in cue ? cue.spell : null, cue.choice);

const hasWorldVolume = (roll: unknown): boolean => typeof roll === "object" && roll !== null && "worldCue" in roll && Boolean(parseWorldCue(roll.worldCue)?.volume);

const hasDice = (roll: unknown): boolean => typeof roll === "object" && roll !== null && "groups" in roll && Array.isArray(roll.groups) && roll.groups.length > 0;

/// Порожній кидок без заклинання так і лишається помилкою. Чаклує герой або названа істота зі статблоку.
function isBareCastInput({ source, fromCreatureId, roll, target, saves, heroTarget }: Record<string, unknown>): boolean {
  const isCaster = source === "CHARACTER" || (source === "FREE" && isRowId(fromCreatureId));
  if (!isCaster || typeof roll !== "object" || roll === null) return false;
  const { groups, bonus, worldCue } = roll as Record<string, unknown>;
  return Array.isArray(groups) && bonus === 0 && isBareCast({ roll: { groups, bonus, worldCue: parseWorldCue(worldCue) ?? undefined }, target, saves, heroTarget });
}

/// Ціль без кидка буває лише в чарах без кубиків: кидок називає свою через target.
function parseCastTargets(input: Record<string, unknown>): RollTargets | null {
  const targets = isBareCastInput(input) ? parseRollTargets(input.castTargets, MOST_CAST_PICKS) : null;
  return targets && [...targets.creatureIds, ...targets.persIds].every(isRowId) ? targets : null;
}

function readClientTime(value: unknown): number | null {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? null : time;
}

/// Годинник гравця може відставати на хвилини: беремо лише те, скільки кидок чекав за тим самим годинником.
function alignRollTime(rolledAt: Date, sentAt: number | null, now: number): Date {
  const waited = sentAt === null ? now - rolledAt.getTime() : sentAt - rolledAt.getTime();
  return new Date(now - Math.min(MAX_ROLL_AGE_MS, Math.max(0, waited)));
}

function pickRollFields(roll: GameRoll): GameRoll {
  /// Зіпсована постановка не скасовує кидка: шкода важливіша за картинку.
  const worldCue = parseWorldCue(roll.worldCue);
  return {
    d20Mode: roll.d20Mode,
    modeSources: roll.modeSources,
    groups: roll.groups.map(({ sides, values }) => ({ sides, values })),
    extra: roll.extra.map(({ sides, sign, label, value, damageType }) => ({ sides, sign, label, value, ...(damageType ? { damageType } : {}) })),
    bonus: roll.bonus,
    total: roll.total,
    check: roll.check ? { dc: roll.check.dc, isSuccess: roll.check.isSuccess } : null,
    ...(roll.damageType ? { damageType: roll.damageType } : {}),
    ...(roll.bonusParts?.length ? { bonusParts: roll.bonusParts.map(({ label, value, damageType }) => ({ label, value, ...(damageType ? { damageType } : {}) })) } : {}),
    ...(roll.mood ? { mood: roll.mood } : {}),
    ...(roll.critical ? { critical: roll.critical } : {}),
    ...(roll.damageMultiplier ? { damageMultiplier: roll.damageMultiplier } : {}),
    ...(worldCue ? { worldCue } : {}),
    ...(roll.isSlotSpent === true ? { isSlotSpent: true } : {}),
  };
}
