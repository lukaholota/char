import { toEntitySlug } from "@/lib/slug-utils";
import type { Ruleset } from "@/rules/types";
import { findSpatialProfile } from "../spells/spatial-profile";

export const MOST_CAST_PICKS = 12;

/// Скільки істот обирати для закляття без кидка; 0 — не питати: воно на себе, на місце чи зоною.
// shortcut: лічимо цілі найменшої комірки; більше за вищу комірку — коли факти знатимуть приріст.
export function countCastPicks(ruleset: Ruleset, spell: string): number {
  const profile = findSpatialProfile(ruleset, toEntitySlug(spell));
  return profile?.aims === "creature" && !profile.shape ? Math.min(profile.picks, MOST_CAST_PICKS) : 0;
}

/// Закляття з зоною, якій треба обрати місце чи напрямок; аура довкола заклинача місця не питає.
export function isCastPlaced(ruleset: Ruleset, spell: string): boolean {
  const profile = findSpatialProfile(ruleset, toEntitySlug(spell));
  return Boolean(profile?.shape) && profile?.aims !== "nothing";
}
