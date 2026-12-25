import { isMagicItemActive } from "@/lib/logic/magic-item-activation";
import { parsePersHouseRules } from "@/rules/house-rules";
import { findItemDarkvisionRange, findMagicItemEffects } from "@/rules/magic-item-effects";
import { findOwnDarkvisionRange } from "@/rules/senses-and-resistances";

const SPECIES_FEATURE_SELECT = { select: { feature: { select: { darkvisionRange: true } } } };
/// shortcut: темний зір беремо з рис виду, власних фіч героя й активних предметів — у сіді він більше ніде не задається; якщо зʼявиться в класах, рахувати через calculateDarkvisionRange.
export const DARKVISION_SELECT = {
  race: { select: { traits: SPECIES_FEATURE_SELECT } },
  subrace: { select: { traits: SPECIES_FEATURE_SELECT } },
  raceVariants: { select: { traits: SPECIES_FEATURE_SELECT } },
  raceChoiceOptions: { select: { traits: SPECIES_FEATURE_SELECT } },
  features: SPECIES_FEATURE_SELECT,
  magicItems: { where: { isEquipped: true }, select: { isEquipped: true, isAttuned: true, magicItem: { select: { name: true, engName: true, ruleset: true, requiresAttunement: true } } } },
  houseRules: true,
} as const;

type FeatureLinks = { traits: Array<{ feature: { darkvisionRange: number | null } }> };
type DarkvisionItemLink = { isEquipped: boolean; isAttuned: boolean; magicItem: { name: string; engName: string | null; ruleset: string | null; requiresAttunement: boolean } };
type DarkvisionPers = { race: FeatureLinks; subrace: FeatureLinks | null; raceVariants: FeatureLinks[]; raceChoiceOptions: FeatureLinks[]; features: Array<{ feature: { darkvisionRange: number | null } }>; magicItems: DarkvisionItemLink[]; houseRules: unknown };

export function findHeroDarkvisionRange(pers: DarkvisionPers): number | null {
  const links = [pers.race, ...(pers.subrace ? [pers.subrace] : []), ...pers.raceVariants, ...pers.raceChoiceOptions].flatMap((owner) => owner.traits);
  const ownRange = findOwnDarkvisionRange([...links, ...pers.features].map((link) => link.feature), parsePersHouseRules(pers.houseRules).darkvisionRange);
  const items = pers.magicItems.filter(isMagicItemActive).map((link) => ({ name: link.magicItem.name, effects: findMagicItemEffects(link.magicItem) }));
  return findItemDarkvisionRange(items, ownRange);
}
