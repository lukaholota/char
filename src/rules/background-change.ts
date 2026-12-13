import { findBackgroundAsiStep, raiseScoresByBackgroundAsi, sumBackgroundAsiBonuses } from "./background-asi";
import { findHitPointsAfterRemoval, removeAbilityIncreases } from "./feat-removal";
import { findFeatHitPointIncrease } from "./feat-grants";
import { listFixedSkillProficiencies, normalizeSkillProficiencies } from "./proficiency";
import type { RulesetId } from "./strategies/types";
import type { AbilityKey, AbilityScores, BackgroundASIChoice } from "./types";

type OwnedSkill = { name: string; proficiencyType: string };
type FeatGrantingBackground = { originFeatId: number | null; gainsFeats: readonly { featId: number }[] };
type HitPoints = { maxHp: number; currentHp: number };

export type BackgroundAsiChange = { previous: BackgroundASIChoice | null; next: BackgroundASIChoice | null };

export function countBackgroundSkills(skillProficiencies: unknown, allSkills: readonly string[]): number {
  const fixed = listFixedSkillProficiencies(skillProficiencies, allSkills);
  const normalized = normalizeSkillProficiencies(skillProficiencies, allSkills);
  return fixed.length + (normalized?.type === "choice" ? normalized.choiceCount : 0);
}

export function findDefaultSkillsToRemove(previousSkills: unknown, ownedSkills: readonly OwnedSkill[], allSkills: readonly string[]): string[] {
  const proficient = new Set(ownedSkills.filter((skill) => skill.proficiencyType === "PROFICIENT").map((skill) => skill.name));
  return listFixedSkillProficiencies(previousSkills, allSkills).filter((skill) => proficient.has(skill));
}

export function listSkillsOpenToAdd(ownedSkills: readonly OwnedSkill[], removedSkills: readonly string[], allSkills: readonly string[]): string[] {
  const kept = new Set(
    ownedSkills
      .filter((skill) => skill.proficiencyType === "PROFICIENT" || skill.proficiencyType === "EXPERTISE")
      .map((skill) => skill.name)
      .filter((skill) => !removedSkills.includes(skill)),
  );
  return allSkills.filter((skill) => !kept.has(skill));
}

export function findAddedSkillProblem(addedSkills: readonly string[], openSkills: readonly string[], skillCount: number): string | null {
  if (new Set(addedSkills).size !== addedSkills.length) return "Одну навичку обрано двічі";
  if (addedSkills.some((skill) => !openSkills.includes(skill))) return "Персонаж уже володіє однією з обраних навичок";
  return addedSkills.length > skillCount ? `Можна додати навичок: ${skillCount}, а обрано ${addedSkills.length}` : null;
}

export function listBackgroundFeatIds(background: FeatGrantingBackground | null): number[] {
  if (!background) return [];
  return [...(background.originFeatId ? [background.originFeatId] : []), ...background.gainsFeats.map((feat) => feat.featId)];
}

/** Спільна риса обох передісторій лишається, хіба що її вибори залежать від передісторії — тоді її беруть заново. */
export function findBackgroundFeatsToRemove(
  previousFeatIds: readonly number[],
  nextFeatIds: readonly number[],
  ownedFeatIds: readonly number[],
  isChosenAnew: (featId: number) => boolean,
): number[] {
  return previousFeatIds.filter((featId) => ownedFeatIds.includes(featId) && (!nextFeatIds.includes(featId) || isChosenAnew(featId)));
}

export function changeScoresByBackground(scores: AbilityScores, change: BackgroundAsiChange): AbilityScores {
  const bonuses = Object.entries(sumBackgroundAsiBonuses(change.previous)) as [AbilityKey, number][];
  const withoutPrevious = removeAbilityIncreases(scores, bonuses.map(([ability, amount]) => ({ ability, amount })));
  return raiseScoresByBackgroundAsi(withoutPrevious, sumBackgroundAsiBonuses(change.next));
}

export function changeHitPointsByConstitution(level: number, hitPoints: HitPoints, before: AbilityScores, after: AbilityScores): HitPoints {
  if (after.CON <= before.CON) return findHitPointsAfterRemoval({ level, scores: before, ...hitPoints, isTough: false }, after);
  const gain = findFeatHitPointIncrease({ level, conBefore: before.CON, conAfter: after.CON, takesTough: false });
  return { maxHp: hitPoints.maxHp + gain, currentHp: hitPoints.currentHp + gain };
}

/** Однаковий рядок міг прийти й від класу, тож зникає лише один. */
export function replaceTextLine(text: string, previousLine: string | null, nextLine: string | null): string {
  const lines = text.split("\n").filter((line) => line.trim());
  const previousIndex = previousLine ? lines.indexOf(previousLine) : -1;
  if (previousIndex >= 0) lines.splice(previousIndex, 1, ...(nextLine ? [nextLine] : []));
  else if (nextLine) lines.push(nextLine);
  return lines.join("\n");
}
