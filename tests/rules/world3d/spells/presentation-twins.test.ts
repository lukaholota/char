import { describe, expect, it } from "vitest";
import spells2014 from "@/lib/generated/spells.json";
import spells2024 from "../../../../data/2024/normalized/spells.json";
import { buildSpellSlug } from "@/lib/spell-link";
import type { Ruleset } from "@/rules/types";
import type { EffectPresentation, EffectStep } from "@/rules/world3d/spells/effect-steps";
import { chooseSteps } from "@/rules/world3d/spells/find-presentation";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";

const readKeys = (data: unknown) => (Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray)!).map((spell: { engName: string }) => buildSpellSlug(spell.engName));
const CATALOGS: Record<Ruleset, string[]> = { RULES_2014: readKeys(spells2014), RULES_2024: readKeys(spells2024) };
const EDITIONS = Object.keys(CATALOGS) as Ruleset[];
const listShown = (ruleset: Ruleset) => [...new Set(CATALOGS[ruleset])].flatMap((key) => {
  const shown = findSpellPresentation(ruleset, key);
  return shown ? [{ key, shown }] : [];
});

/// Одні чари під різними назвами: тут спільний вигляд навмисний.
const KIN = [
  ["burning-hands", "dragons-breath", "aganazzars-scorcher"],
  ["fire-bolt", "scorching-ray"],
  ["cure-wounds", "healing-word", "mass-healing-word", "mass-cure-wounds"],
];
const isKin = (left: string, right: string) => KIN.some((kin) => kin.includes(left) && kin.includes(right));

type Traits = { shape: Set<string>; motion: Set<string>; ground: Set<string>; sound: Set<string>; body: string };
const collect = (steps: readonly EffectStep[], name: (step: EffectStep) => string | null) => new Set(steps.flatMap((step) => name(step) ?? []));

const isRune = (step: EffectStep) => step.kind === "circles" && step.isRune === true;

/// Руна спільна для всіх чарів, тож відмінністю не є: рахується лише те, що видно без неї.
function readTraits({ steps: all, sounds, palette }: EffectPresentation): Traits {
  const steps = all.filter((step) => !isRune(step));
  return {
    shape: collect(steps, (step) => {
      if (step.kind === "cloud") return `cloud ${step.form ?? step.look} ${step.place}`;
      if (step.kind === "circles" || step.kind === "slash" || step.kind === "strands" || step.kind === "figure") return `${step.kind} ${step.form}`;
      if (step.kind === "surface") return `surface ${step.look} ${step.form}`;
      if (step.kind === "sparks") return step.chip ? `chip ${step.chip}` : null;
      if (step.kind === "growth") return `growth ${step.form}`;
      if (step.kind === "skin") return `skin ${step.pattern} ${step.on}`;
      if (step.kind === "tongues") return step.row ? `fire ${step.row.shape}` : `tongues ${step.burns}`;
      if (step.kind === "prop" || step.kind === "swarm") return `${step.kind} ${step.form}`;
      if (step.kind === "plates") return `plates ${step.set}`;
      if (step.kind === "ribbon") return `ribbon ${step.course}`;
      if (step.kind === "thread") return `thread ${step.way} ${step.motion}`;
      if (step.kind === "double") return `double ${step.look} ${step.motion}`;
      if (step.kind === "liquid") return `liquid ${step.form}`;
      if (step.kind === "sign") return `sign ${step.form} ${step.matter}`;
      if (step.kind === "rift") return `rift ${step.shape} ${step.inside}`;
      if (step.kind === "structure" || step.kind === "body") return `${step.kind} ${step.form} ${step.matter}`;
      return ["crystals", "facet", "weave", "seam", "spirits", "veil", "syllables", "crack", "fall"].includes(step.kind) ? step.kind : null;
    }),
    motion: collect(steps, (step) => {
      if (step.kind === "sparks") return `sparks ${step.form}`;
      if (step.kind === "flight") return `flight ${step.path} ${step.head}`;
      return step.kind === "beam" ? `beam ${step.path}` : step.kind === "vortex" ? step.kind : null;
    }),
    ground: collect(steps, (step) => (step.kind === "wash" ? step.look : null)),
    sound: new Set(sounds.filter(({ when }) => when !== "miss").map(({ name }) => name)),
    body: palette.body,
  };
}

const isApart = (left: Set<string>, right: Set<string>) => {
  const all = new Set([...left, ...right]);
  return all.size > 0 && [...all].filter((one) => left.has(one) && right.has(one)).length / all.size <= 0.5;
};
const readColor = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const isOtherColor = (left: string, right: string) => Math.hypot(...readColor(left).map((value, index) => value - readColor(right)[index])) > 60;
const listDifferences = (left: Traits, right: Traits) => [
  isApart(left.shape, right.shape) && "форма", isApart(left.motion, right.motion) && "рух", isApart(left.ground, right.ground) && "слід",
  isApart(left.sound, right.sound) && "звук", isOtherColor(left.body, right.body) && "колір",
].filter((trait) => trait !== false);

describe.each(EDITIONS)("вартовий показів %s", (ruleset) => {
  const shown = listShown(ruleset);

  it("жодні два заклинання не схожі, як двійники: різняться щонайменше дві ознаки", () => {
    const traits = shown.map((one) => ({ key: one.key, traits: readTraits(one.shown) }));
    const twins = traits.flatMap((left, index) => traits.slice(index + 1).flatMap((right) => {
      const differences = listDifferences(left.traits, right.traits);
      return differences.length < 2 && !isKin(left.key, right.key) ? [`${left.key} = ${right.key} (${differences.join() || "усе"})`] : [];
    }));
    expect(twins).toEqual([]);
  });

  it("без руни заклинання все одно видно: лишається речовина, світло, слід чи рух", () => {
    expect(shown.filter(({ shown: { steps } }) => steps.every((step) => isRune(step) || step.kind === "flash")).map(({ key }) => key)).toEqual([]);
  });

  it("кожне чутно: є звук, який не чекає на промах", () => {
    expect(shown.filter(({ shown: { sounds } }) => !sounds.some(({ when, gain }) => when !== "miss" && gain > 0)).map(({ key }) => key)).toEqual([]);
  });

  it("кожне має дешевший вигляд для слабкого пристрою", () => {
    const countParts = (one: EffectPresentation, isLight: boolean) => chooseSteps(one, isLight, false).reduce((sum, step) => sum + ("amount" in step ? step.amount : 0) + ("motes" in step ? step.motes : 0), 0);
    expect(shown.filter(({ shown: one }) => countParts(one, false) > 0 && countParts(one, true) > countParts(one, false) * 0.8).map(({ key }) => key)).toEqual([]);
    expect(shown.filter(({ shown: one }) => !(one.lightShare > 0 && one.lightShare < 1)).map(({ key }) => key)).toEqual([]);
  });

  it("жодне не важче за еталони: частинки, хмари й сліди мають спільні сховища", () => {
    const count = ({ steps }: EffectPresentation, kind: EffectStep["kind"]) => steps.filter((step) => step.kind === kind).length;
    const sparks = ({ steps }: EffectPresentation) => steps.reduce((sum, step) => sum + (step.kind === "sparks" ? step.amount : 0), 0);
    const heavy = shown.flatMap(({ key, shown: one }) => [sparks(one) > 300 && `${key}: іскри ${sparks(one)}`, count(one, "cloud") > 2 && `${key}: хмари`, count(one, "wash") > 3 && `${key}: сліди`].filter((word) => word !== false));
    expect(heavy).toEqual([]);
  });
});
