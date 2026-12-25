import type { Ruleset } from "@/rules/types";
import type { AreaShape } from "@/rules/game-areas";
import type { VolumeShape } from "../volumes";
import { COMMON, type FactBatch, type SpatialFacts } from "./spatial-facts/fact-batch";
import { FACTS_2024 } from "./spatial-facts/facts-2024";
import { PLACE_FACTS } from "./spatial-facts/place-facts";
import { SELF_FACTS } from "./spatial-facts/self-facts";
import { TARGET_FACTS } from "./spatial-facts/target-facts";
import { ZONE_FACTS } from "./spatial-facts/zone-facts";

/// Де заклинання народжується, куди дістає й що його спиняє. Правила влучання лишаються у `volumes.ts`.
export type SpellSpatialProfile = SpatialFacts & { key: string; ruleset: Ruleset };

const SHARED = indexFacts([...SELF_FACTS, ...TARGET_FACTS, ...PLACE_FACTS, ...ZONE_FACTS]);
const CHANGED: Partial<Record<Ruleset, ReturnType<typeof indexFacts>>> = { RULES_2024: indexFacts(FACTS_2024) };

export const PROFILED_SPELLS: readonly string[] = [...SHARED.keys()];

export function findSpatialProfile(ruleset: Ruleset, key: string): SpellSpatialProfile | null {
  const shared = SHARED.get(key);
  return shared ? { ...COMMON, ...shared, ...CHANGED[ruleset]?.get(key), key, ruleset } : null;
}

/// На скільки футів росте розмір за кожен рівень комірки понад рівень закляття. Решта зон обох редакцій вищою коміркою не ширшає.
const GROWTH: Readonly<Record<string, { level: number; feet: number }>> = { "fog-cloud": { level: 1, feet: 20 } };
const TOP_SLOT = 9;

export function findGrownSize(spell: string, sizeFeet: number, slotLevel: number): number {
  const growth = Object.hasOwn(GROWTH, spell) ? GROWTH[spell] : null;
  return growth ? sizeFeet + growth.feet * Math.max(0, Math.min(TOP_SLOT, slotLevel) - growth.level) : sizeFeet;
}

/// Найнижча комірка, що дає такий розмір: 0 — вистачить будь-якої, null — такого розміру не буває.
export function findSlotForSize(spell: string, sizeFeet: number, asked: number): number | null {
  if (asked === sizeFeet) return 0;
  return Array.from({ length: TOP_SLOT }, (_, index) => index + 1).find((level) => findGrownSize(spell, sizeFeet, level) === asked) ?? null;
}

export const isSizeAllowed = (spell: string, sizeFeet: number, asked: number): boolean => findSlotForSize(spell, sizeFeet, asked) !== null;

const CASTER_SHAPES: readonly VolumeShape[] = ["cone", "line"];

/// Зона, з якої видно місце заклинача: для прихованого її не можна показувати.
export function isVolumeFromCaster(ruleset: Ruleset, spell: string | null, shape: VolumeShape): boolean {
  return CASTER_SHAPES.includes(shape) || (spell !== null && findSpatialProfile(ruleset, spell)?.center === "caster");
}

type CastShape = NonNullable<SpatialFacts["shape"]> & { isFromCaster: boolean };
const AREA_SHAPES: Record<AreaShape, readonly VolumeShape[]> = { circle: ["sphere", "cylinder"], cone: ["cone"], line: ["line"], square: ["cube"] };

/// Пласка область з каталогу стає обʼємом: стовп бере свою висоту, лінія — ширину. Незнайоме закляття — куля чи куб того ж розміру.
export function findCastShape(ruleset: Ruleset, spell: string | null, { shape, sizeFeet }: { shape: AreaShape; sizeFeet: number }): CastShape {
  const known = spell === null ? null : (findSpatialProfile(ruleset, spell)?.shape ?? null);
  const found = known && isSizeAllowed(spell ?? "", known.sizeFeet, sizeFeet) && AREA_SHAPES[shape].includes(known.shape) ? { ...known, sizeFeet } : { shape: AREA_SHAPES[shape][0], sizeFeet };
  return { ...found, isFromCaster: isVolumeFromCaster(ruleset, spell, found.shape) };
}

function indexFacts(batches: readonly FactBatch[]): Map<string, Partial<SpatialFacts>> {
  return new Map(batches.flatMap(({ keys, ...facts }) => keys.trim().split(/\s+/).map((key) => [key, facts] as const)));
}
