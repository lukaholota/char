import type { Ruleset } from "@prisma/client";
import { LEGACY_SUBCLASSES_2024 } from "@/rules/legacy-subclasses-2024";

/// Таблиці `class` і `subclass` не мають стовпця з джерелом. Класи — з Книги Гравця своєї редакції,
/// крім Винахідника (Казан Таші 2014; Горнило Винахідника 2024), Кривавого мисливця й Аптекаря.
export function findClassSource(classKey: string, ruleset: Ruleset): string {
  if (classKey.startsWith("BLOOD_HUNTER")) return "BLOOD_HUNTER";
  if (classKey.startsWith("APOTHECARY")) return "SCGTD";
  const isArtificer = classKey.startsWith("ARTIFICER");
  if (ruleset === "RULES_2024") return isArtificer ? "EFA" : "PHB_2024";
  return isArtificer ? "TCOE" : "PHB";
}

/// Підкласи не з книги свого класу й поза реєстром старих підкласів O43.
const BOOK_SUBCLASSES_2014: Readonly<Record<string, string>> = {
  PATH_OF_THE_ZEALOT: "XGTE",
  COLLEGE_OF_GLAMOUR: "XGTE",
  COLLEGE_OF_SPIRITS: "VRGTR",
  ARCANA_DOMAIN: "SCAG",
  GRAVE_DOMAIN: "XGTE",
  CIRCLE_OF_STARS: "TCOE",
  BANNERET: "SCAG",
  ARCANE_ARCHER: "XGTE",
  PSI_WARRIOR: "TCOE",
  WAY_OF_MERCY: "TCOE",
  OATH_OF_GLORY: "TCOE",
  GLOOM_STALKER_CONCLAVE: "XGTE",
  FEY_WANDERER: "TCOE",
  SOULKNIFE: "TCOE",
  PHANTOM: "TCOE",
  ABERRANT_MIND: "TCOE",
  SHADOW_MAGIC: "XGTE",
  CLOCKWORK_SOUL: "TCOE",
  CELESTIAL: "XGTE",
  UNDEAD: "VRGTR",
  SCHOOL_OF_BLADESINGING: "TCOE",
};

const BOOK_SUBCLASSES_2024: Readonly<Record<string, string>> = {
  COLLEGE_OF_SPIRITS: "RHW",
  COLLEGE_OF_THE_MOON: "FRHoF",
  KNOWLEDGE_DOMAIN: "FRHoF",
  ARCANA_DOMAIN: "AU",
  GRAVE_DOMAIN: "RHW",
  BANNERET: "FRHoF",
  ARCANE_ARCHER: "AU",
  WARRIOR_OF_THE_MYSTIC_ARTS: "AU",
  OATH_OF_THE_NOBLE_GENIES: "FRHoF",
  WINTER_WALKER: "FRHoF",
  HOLLOW_WARDEN: "RHW",
  SCION_OF_THE_THREE: "FRHoF",
  PHANTOM: "RHW",
  SHADOW_SORCERY: "RHW",
  SPELLFIRE_SORCERY: "FRHoF",
  UNDEAD_PATRON: "RHW",
  VESTIGE_PATRON: "AU",
  ENCHANTER: "AU",
  NECROMANCER: "AU",
  CONJURER: "AU",
  BLADESINGER: "FRHoF",
  TRANSMUTER: "AU",
  REANIMATOR: "RHW",
};

export function findSubclassSource(classKey: string, subclassKey: string, ruleset: Ruleset): string {
  const books = ruleset === "RULES_2024" ? BOOK_SUBCLASSES_2024 : BOOK_SUBCLASSES_2014;
  return books[subclassKey] ?? findLegacySource(classKey, subclassKey) ?? findClassSource(classKey, ruleset);
}

function findLegacySource(classKey: string, subclassKey: string): string | null {
  const entry = LEGACY_SUBCLASSES_2024.find(
    (legacy) => legacy.subclass === subclassKey && (legacy.class2014 === classKey || legacy.class2024 === classKey),
  );
  return entry?.source ?? null;
}
