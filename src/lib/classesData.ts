/**
 * Static class data for the catalogs.
 *
 * Reads `src/lib/generated/classes.json`, built from the same `class` / `subclass` tables the
 * character creator queries — no second source of truth (KR15.6).
 */

import type { Ruleset, Skills } from "@prisma/client";

import classesJson from "@/lib/generated/classes.json";
import { getClassImagePath, getSubclassImagePath } from "@/lib/assets/image-manifest";
import { toEntitySlug } from "@/lib/slug-utils";
import { findClassSource, findSubclassSource } from "@/lib/refs/subclass-source";

export type ClassFeature = {
  level: number;
  name: string;
  engName: string;
  description: string;
};

export type SubclassData = {
  subclassId: number;
  key: string;
  slug: string;
  name: string;
  engName: string;
  description: string | null;
  source?: string | null;
  legacy?: boolean;
  imageSrc?: string | null;
  features: ClassFeature[];
};

export type ClassData = {
  classId: number;
  key: string;
  slug: string;
  name: string;
  engName: string;
  description: string | null;
  hitDie: number;
  savingThrows: string[];
  armorProficiencies: string[];
  toolProficiencies: string[];
  skillChoices: { options: Skills[]; count: number };
  spellcasting: string | null;
  castingStat: string | null;
  subclassLevel: number;
  abilityScoreUpLevels: number[];
  features: ClassFeature[];
  subclasses: SubclassData[];
  imageSrc: string | null;
  source: string;
  ruleset: Ruleset;
};

type RawSubclass = Omit<SubclassData, "slug" | "imageSrc">;
type RawClass = Omit<ClassData, "slug" | "imageSrc" | "subclasses" | "source"> & { subclasses: RawSubclass[] };

const ALL_CLASSES: ClassData[] = (classesJson as RawClass[]).map((characterClass) => ({
  ...characterClass,
  slug: toEntitySlug(characterClass.engName),
  imageSrc: getClassImagePath(characterClass.key),
  source: findClassSource(characterClass.key, characterClass.ruleset),
  subclasses: characterClass.subclasses.map((subclass) => ({
    ...subclass,
    source: subclass.source ?? findSubclassSource(characterClass.key, subclass.key, characterClass.ruleset),
    slug: toEntitySlug(subclass.engName),
    imageSrc: getSubclassImagePath(subclass.key),
  })),
}));

export function getAllClasses(ruleset: Ruleset): ClassData[] {
  return ALL_CLASSES.filter((characterClass) => characterClass.ruleset === ruleset);
}

export function findClassBySlugOrId(slugOrId: string, ruleset: Ruleset): ClassData | null {
  return getAllClasses(ruleset).find((characterClass) => characterClass.slug === slugOrId || String(characterClass.classId) === slugOrId) ?? null;
}
