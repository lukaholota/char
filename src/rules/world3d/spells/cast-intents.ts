import type { Ruleset } from "@/rules/types";
import { findSpellSchool } from "./spell-schools";

/// Що робить чаклування на вигляд: здалеку захист, переміщення й світло впізнають за формою, а не за кольором школи.
export type CastIntent = "ward" | "step" | "light" | "other";
const listKeys = (keys: string) => new Set(keys.trim().split(/\s+/));

const STEPS = listKeys(`
  arcane-gate ashardalons-stride astral-projection blink dimension-door etherealness expeditious-retreat far-step feather-fall fly freedom-of-movement gaseous-form haste jump
  kinetic-jaunt levitate longstrider misty-step passwall plane-shift scatter spider-climb steel-wind-strike teleport teleportation-circle thunder-step transport-via-plants
  tree-stride vortex-warp water-walk wind-walk word-of-recall zephyr-strike
`);
const LIGHTS = listKeys("continual-flame crown-of-stars dancing-lights daylight divine-favor holy-weapon light produce-flame");
const WARDS = listKeys("barkskin fire-shield investiture-of-stone leomunds-tiny-hut otilukes-resilient-sphere stoneskin");
/// Школа «Захист», але щита навколо тіла не дає: вигнання, пастка, зняття чарів.
const BARE_ABJURATIONS = listKeys(`
  alarm arcane-lock banishing-smite banishment ceremony counterspell dispel-evil-and-good dispel-magic druid-grove forbiddance glyph-of-warding greater-restoration
  guards-and-wards imprisonment lesser-restoration planar-binding remove-curse snare symbol
`);
export const LISTED_CAST_KEYS = [STEPS, LIGHTS, WARDS, BARE_ABJURATIONS].flatMap((keys) => [...keys]);

export function findCastIntent(ruleset: Ruleset, key: string): CastIntent {
  if (STEPS.has(key)) return "step";
  if (LIGHTS.has(key)) return "light";
  if (WARDS.has(key)) return "ward";
  return findSpellSchool(ruleset, key) === "abjuration" && !BARE_ABJURATIONS.has(key) ? "ward" : "other";
}
