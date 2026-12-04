import { z } from "zod";
import type { CreatureData } from "@/lib/bestiaryData";
import { calculateAbilityModifier } from "@/rules/abilities";
import { findChallengeProficiencyBonus, findChallengeXp, isChallengeRating } from "@/rules/challenge-rating";
import { parseCreatureSpeeds } from "@/rules/creature-speed";
import { parseAbilityScore } from "@/rules/wildshape";
import { readCreatureFormValues, type HomebrewCreatureFormValues } from "./homebrew-form-values";
import { ABILITY_FIELDS, CREATURE_PROSE_FIELDS, readCreatureInputFromStatBlock } from "./homebrew-input";
import { formatModifier } from "./utils";

const text = (max: number) => z.string().trim().max(max);
const filled = (max: number) => text(max).min(1);
const abilityScore = z.string().trim().regex(/^\d{1,3}$/u).transform(Number);
const DETAIL_FIELDS = ["savingThrows", "skills", "damageVulnerability", "damageResistance", "damageImmunity", "conditionImmunity", "senses", "languages"] as const;

const creatureEditSchema = z
  .object({
    name: filled(120),
    size: filled(128),
    type: filled(128),
    alignment: text(128),
    ac: filled(300),
    hp: filled(300),
    speed: filled(300),
    challenge: text(16),
    ...buildFields(ABILITY_FIELDS, abilityScore),
    ...buildFields(DETAIL_FIELDS, text(1_000)),
    ...buildFields(CREATURE_PROSE_FIELDS, text(20_000)),
  })
  .partial();

export type CreatureEdit = z.infer<typeof creatureEditSchema>;

export function parseCreatureEdit(raw: unknown): CreatureEdit | null {
  return creatureEditSchema.safeParse(raw).data ?? null;
}

/// Поля, яких майстер не чіпав, лишаються точно такими, як у бестіарії.
export function applyCreatureEdit(creature: CreatureData, edit: CreatureEdit): CreatureData {
  const abilities = ABILITY_FIELDS.flatMap((field) => (edit[field] === undefined ? [] : [[field, `${edit[field]} (${formatModifier(calculateAbilityModifier(edit[field]))})`]]));
  const challenge = edit.challenge !== undefined && isChallengeRating(edit.challenge) ? { xp: `${findChallengeXp(edit.challenge)} XP`, proficiencyBonus: formatModifier(findChallengeProficiencyBonus(edit.challenge)) } : {};
  return { ...creature, ...edit, ...Object.fromEntries(abilities), ...challenge, ...(edit.speed === undefined ? {} : parseCreatureSpeeds(edit.speed)), ...shiftInitiative(creature, edit.dexterity) };
}

/// Картки 2024 мають готову ініціативу «+3 (13)», часом із бонусом майстерності: зсуваємо її разом зі спритністю.
function shiftInitiative(creature: CreatureData, dexterity: number | undefined) {
  const initiative = Number.parseInt(creature.initiative ?? "", 10);
  const before = parseAbilityScore(creature.dexterity);
  if (dexterity === undefined || before === null || Number.isNaN(initiative)) return {};
  const bonus = initiative + calculateAbilityModifier(dexterity) - calculateAbilityModifier(before);
  return { initiative: `${formatModifier(bonus)} (${10 + bonus})` };
}

export function readCreatureEditValues(creature: CreatureData): HomebrewCreatureFormValues {
  const values = readCreatureFormValues(readCreatureInputFromStatBlock(creature));
  return { ...values, ...Object.fromEntries(CREATURE_PROSE_FIELDS.map((field) => [field, convertProseToMarkdown(values[field])])) };
}

export function findChangedValues(before: HomebrewCreatureFormValues, after: HomebrewCreatureFormValues) {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) => key !== "spells" && value !== before[key as keyof HomebrewCreatureFormValues]));
}

/// Бестіарій зберігає текст у HTML (p, b, i, a, зрідка списки), а редактор працює з Markdown. Посилання він приймає як є.
function convertProseToMarkdown(prose: string): string {
  return prose
    .replace(/<(b|i)>(\s*)([\s\S]*?)(\s*)<\/\1>(?=(\p{L}?))/gu, (_match, tag: string, before: string, inner: string, after: string, next: string) => {
      const mark = tag === "b" ? "**" : "*";
      return `${before}${mark}${inner}${mark}${after || (next ? " " : "")}`;
    })
    .replace(/<li>/gu, "\n- ")
    .replace(/<\/p>|<\/ul>/gu, "\n\n")
    .replace(/<\/?(?:p|ul|li)(?:\s[^>]*)?>/gu, "")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function buildFields<Name extends string, Field>(names: readonly Name[], field: Field) {
  return Object.fromEntries(names.map((name) => [name, field])) as Record<Name, Field>;
}
