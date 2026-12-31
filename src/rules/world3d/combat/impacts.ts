import type { DamageDefense } from "@/rules/creature-save";
import type { Beat, BeatTarget } from "./beats";

export type ImpactKind = "hit" | "crit" | "wound" | "miss" | "block" | "resisted" | "immune" | "vulnerable" | "down";
export type ImpactLayers = Readonly<Record<"flash" | "sound" | "particles" | "reaction" | "hitStop" | "shake", boolean>>;
export const ALL_IMPACT_LAYERS: ImpactLayers = { flash: true, sound: true, particles: true, reaction: true, hitStop: true, shake: true };

/// Один удар по одній цілі, як його показує кожен клієнт. attackerKey є лише там, де нападник торкається цілі й завмирає разом із нею.
export type Impact = {
  targetKey: string; attackerKey: string | null; kind: ImpactKind; force: number;
  stopSeconds: number; kickMeters: number; flash: number; shake: number;
};
/// Ваги лише з того, що глядач і так бачить: хіти цілі сюди не входять.
export type ImpactFacts = {
  targetKey: string; attackerKey: string | null; outcome: BeatTarget["outcome"]; isHurt: boolean; defense: DamageDefense | null;
  damageType: Beat["damageType"]; isCritical: boolean; isFollowUp: boolean; isDowning: boolean; isMelee: boolean; isOwn: boolean;
  attackerRank: number | null; targetRank: number;
};

const DAMAGE_WEIGHTS: Record<string, number> = { BLUDGEONING: 1, SLASHING: 0.85, PIERCING: 0.7 };
const OTHER_WEIGHT = 0.8;
const PER_SIZE_STEP = 0.2;
const CRITICAL_WEIGHT = 1.5;
const FEEL: Record<ImpactKind, { stop: number; kick: number; flash: number }> = {
  hit: { stop: 1, kick: 1, flash: 1 }, crit: { stop: 1, kick: 1, flash: 1 }, down: { stop: 1.3, kick: 1, flash: 1 }, vulnerable: { stop: 1, kick: 1.2, flash: 1 },
  resisted: { stop: 0.5, kick: 0.4, flash: 0.5 }, wound: { stop: 0, kick: 0.4, flash: 0.6 }, immune: { stop: 0, kick: 0, flash: 0.5 },
  block: { stop: 0.6, kick: 0.4, flash: 0 }, miss: { stop: 0, kick: 0, flash: 0 },
};
const SHAKING: readonly ImpactKind[] = ["hit", "crit", "down", "vulnerable"];
const HEAVY_FORCE = 1.3;
const STOP = { perForce: 0.045, least: 0.03, most: 0.09, mostForCrit: 0.12 };
const KICK = { perForce: 0.1, most: 0.2 };

export const FLASH_SECONDS = 0.14;
export const KICK_SECONDS = 0.25;
export const SHAKE_SECONDS = 0.18;

export function findImpact(facts: ImpactFacts): Impact | null {
  const kind = findImpactKind(facts);
  if (!kind) return null;
  const force = weighBlow(facts);
  const { targetKey, attackerKey, isMelee, isFollowUp, isOwn } = facts;
  return {
    targetKey, kind, force,
    attackerKey: isMelee && !isFollowUp ? attackerKey : null,
    stopSeconds: findStopSeconds(kind, force),
    kickMeters: Math.min(KICK.most, KICK.perForce * force * FEEL[kind].kick),
    flash: FEEL[kind].flash,
    shake: isShaking(kind, force, isOwn) ? Math.min(1, 0.6 * force) : 0,
  };
}

function findImpactKind({ outcome, isHurt, defense, isCritical, isFollowUp, isDowning, isMelee }: ImpactFacts): ImpactKind | null {
  if (outcome === null || outcome === "healed") return null;
  if (isDowning) return "down";
  if (outcome === "miss" || (outcome === "saved" && !isHurt)) return isMelee ? "block" : "miss";
  if (!isHurt) return defense === "immune" ? "immune" : null;
  if (defense) return defense === "vulnerable" ? "vulnerable" : "resisted";
  if (isFollowUp) return "wound";
  if (outcome === "saved") return "resisted";
  return isCritical ? "crit" : "hit";
}

function weighBlow({ damageType, attackerRank, targetRank, isCritical }: ImpactFacts): number {
  const size = attackerRank === null ? 1 : clamp(1 + PER_SIZE_STEP * (attackerRank - targetRank), 0.6, 1.6);
  return (DAMAGE_WEIGHTS[damageType ?? ""] ?? OTHER_WEIGHT) * size * (isCritical ? CRITICAL_WEIGHT : 1);
}

function findStopSeconds(kind: ImpactKind, force: number): number {
  const share = FEEL[kind].stop;
  if (!share) return 0;
  return clamp(STOP.perForce * force * share, STOP.least, kind === "crit" || kind === "down" ? STOP.mostForCrit : STOP.most);
}

const isShaking = (kind: ImpactKind, force: number, isOwn: boolean) =>
  SHAKING.includes(kind) && (kind === "crit" || kind === "down" || force >= HEAVY_FORCE || isOwn);

/// Важкий удар має свій глухий бас поверх звуку зброї чи чарів; шкода після показаного удару — тихий.
export function findImpactSound({ kind, force }: Impact): "heavy-thump" | "wound-thud" | null {
  if (kind === "wound") return "wound-thud";
  return kind === "crit" || kind === "down" || (SHAKING.includes(kind) && force >= HEAVY_FORCE) ? "heavy-thump" : null;
}

/// Вимкнений шар і reduced motion прибирають своє: рух зникає зовсім, спалах слабшає вдвічі.
export function softenImpact(impact: Impact, layers: ImpactLayers, isCalm: boolean): Impact {
  return {
    ...impact,
    stopSeconds: layers.hitStop && !isCalm ? impact.stopSeconds : 0,
    kickMeters: layers.reaction && !isCalm ? impact.kickMeters : 0,
    flash: layers.flash ? impact.flash * (isCalm ? 0.5 : 1) : 0,
    shake: layers.shake && !isCalm ? impact.shake : 0,
  };
}

/// Стан фігури через at секунд після дотику: спершу вона завмерла й тремтить, далі повертається на місце.
export function readBlow(at: number, stopSeconds: number): { isFrozen: boolean; flashShare: number; kickShare: number; isOver: boolean } {
  const isFrozen = at < stopSeconds;
  const after = Math.max(0, at - stopSeconds);
  const shudder = Math.floor(at * 60) % 2 ? 0.75 : 1;
  return {
    isFrozen,
    flashShare: Math.max(0, 1 - at / FLASH_SECONDS),
    kickShare: isFrozen ? shudder : Math.max(0, 1 - after / KICK_SECONDS) ** 2,
    isOver: after >= KICK_SECONDS,
  };
}

const RISE_SECONDS = 0.9;
const DROP_SECONDS = 0.45;

/// На яку частку висоти чари тримають тіло через at секунд: плавно підіймають, гойдають і відпускають, а падає воно дедалі швидше.
export function readLift(at: number, seconds: number): { share: number; isOver: boolean } {
  const isOver = at >= seconds;
  if (isOver) return { share: 0, isOver };
  const drop = Math.min(DROP_SECONDS, seconds / 3);
  const rise = Math.min(RISE_SECONDS, seconds / 3);
  const climbed = Math.min(1, at / rise);
  const fallen = Math.max(0, (at - (seconds - drop)) / drop);
  return { share: climbed * climbed * (3 - 2 * climbed) * (1 - fallen ** 2) * (1 - 0.06 * climbed * (1 - Math.cos(at * 2.4))), isOver };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
