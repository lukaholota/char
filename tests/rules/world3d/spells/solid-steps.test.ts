import { describe, expect, it } from "vitest";
import type { Ruleset } from "@/rules/types";
import type { EffectStep, EffectStepKind } from "@/rules/world3d/spells/effect-steps";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";

const EDITIONS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
const LIMITS: { [Kind in EffectStepKind]?: Record<string, readonly [number, number]> } = {
  prop: { size: [0.06, 2], count: [1, 16], radius: [0, 2.5], glow: [0, 1], lasts: [900, 8000] },
  plates: { opensMs: [500, 1500], glow: [0, 1], lasts: [1800, 8000] },
  swarm: { amount: [60, 1200], size: [0.04, 0.14], height: [0.8, 3], whirls: [1, 6] },
  ribbon: { count: [1, 6], radius: [0.45, 1.3], width: [0.06, 0.3], turns: [0.2, 1.2] },
  react: { strength: [0.3, 1], lasts: [200, 4000] },
};
const findBreaks = (step: EffectStep) => Object.entries(LIMITS[step.kind] ?? {}).flatMap(([field, [low, high]]) => {
  const value = (step as unknown as Record<string, number>)[field];
  return value < low || value > high ? [`${step.kind}.${field} = ${value}, allowed ${low}–${high}`] : [];
});

describe("solid things in spell data", () => {
  it.each(EDITIONS.flatMap((ruleset) => PRESENTED_SPELLS.map((key) => ({ ruleset, key }))))("$key in $ruleset stays within the safe ranges", ({ ruleset, key }) => {
    const steps = findSpellPresentation(ruleset, key)?.steps ?? [];
    expect(steps.flatMap(findBreaks)).toEqual([]);
    steps.forEach((step) => { if (step.kind === "prop") expect(step.stands === "palm", "a thing lies on the palm only at the hand").toBe(step.place === "hand"); });
  });
});
