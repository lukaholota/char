import { readFileSync, readdirSync } from "node:fs";
import type { Ruleset } from "@prisma/client";
import { findCharacterCreationOptions } from "@/lib/content/creator-content";
import { findExecutableLevels } from "@/lib/optimization/build-executable-levels";
import { readyPresetSchema, type ReadyPreset } from "@/lib/optimization/ready-preset";
import { buildReadyPresetLevels } from "@/lib/optimization/ready-preset-levels.server";
import { buildRecipeSchema } from "@/lib/optimization/schema";
import type { BuildRecipe } from "@/lib/optimization/types";
import { pickCustomizedLevel } from "./customize";

const READY_BUILDS_DIRECTORY = "data/rpgbot/ready-builds";
const BUILDS_DIRECTORY = "data/rpgbot/builds";

export type StoredPreset = { slug: string; preset: ReadyPreset; recipe: BuildRecipe };
export type PresetSweepCase = { slug: string; ruleset: Ruleset; targetLevel: number; customizedTrial?: number };

const storedPresets = new Map<string, StoredPreset>();
const levelsByPreset = new WeakMap<StoredPreset, number[]>();

export function listPresetSweepCases(ruleset: Ruleset): PresetSweepCase[] {
  return listStoredPresets(ruleset).flatMap((stored) => listPresetLevels(stored).map((targetLevel) => ({ slug: stored.slug, ruleset, targetLevel })));
}

export function listCustomizedSweepCases(ruleset: Ruleset, trials: number): PresetSweepCase[] {
  return listStoredPresets(ruleset).flatMap((stored) => Array.from({ length: trials }, (_unused, customizedTrial) => ({
    slug: stored.slug, ruleset, customizedTrial, targetLevel: pickCustomizedLevel(stored.slug, customizedTrial, listPresetLevels(stored)),
  })));
}

export function listStoredPresets(ruleset: Ruleset): StoredPreset[] {
  return listPresetSlugs().map(readStoredPreset).filter(({ recipe }) => recipe.ruleset === ruleset);
}

export function readStoredPreset(slug: string): StoredPreset {
  const existing = storedPresets.get(slug);
  if (existing) return existing;
  const preset = readyPresetSchema.parse(JSON.parse(readFileSync(`${READY_BUILDS_DIRECTORY}/${slug}.json`, "utf8")));
  const recipe = buildRecipeSchema.parse(JSON.parse(readFileSync(`${BUILDS_DIRECTORY}/${preset.buildId}.json`, "utf8")));
  const stored = { slug, preset, recipe };
  storedPresets.set(slug, stored);
  return stored;
}

export function listPresetLevels(stored: StoredPreset): number[] {
  let levels = levelsByPreset.get(stored);
  if (!levels) {
    const { recipe, preset } = stored;
    const readyLevels = buildReadyPresetLevels(recipe, findCharacterCreationOptions(recipe.ruleset), preset.subraceKey);
    levels = [1, ...(readyLevels?.targetLevels ?? [])];
    levelsByPreset.set(stored, levels);
  }
  return [...levels];
}

export function listLevelsOutsideExecutable(stored: StoredPreset): number[] {
  const executable = findExecutableLevels(stored.recipe);
  return listPresetLevels(stored).filter((level) => !executable.includes(level));
}

export function listSupportedLevelsNotOffered(stored: StoredPreset): number[] {
  const offered = listPresetLevels(stored);
  return stored.recipe.supportedLevels.filter((level) => !offered.includes(level));
}

function listPresetSlugs(): string[] {
  return readdirSync(READY_BUILDS_DIRECTORY).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort();
}
