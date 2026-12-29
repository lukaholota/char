import { getRaceImagePath } from "@/lib/assets/image-manifest";
import { raceTranslations, raceTranslationsEng, subraceTranslations, subraceTranslationsEng, variantTranslations, variantTranslationsEng } from "@/lib/refs/translation";
import { findAliasVariants } from "@/lib/search/searchAliases";
import { toEntitySlug } from "@/lib/slug-utils";
import { readLineageCode } from "@/rules/world3d/heroes/lineages";
import type { LookEdition, LookLineage, LookRace, LookRaces } from "@/rules/world3d/workshop/pick-race";
import { findCharacterCreatorOptions } from "./creator-content";

type CreatorRace = ReturnType<typeof findCharacterCreatorOptions>["races"][number];
type Names = Readonly<Record<string, string>>;

let built: LookRaces | null = null;
/// Раси майстерні беремо зі створення персонажа: другого списку, який міг би відстати, немає.
export const findLookRaces = (): LookRaces => (built ??= { RULES_2014: listRaces("RULES_2014"), RULES_2024: listRaces("RULES_2024") });

const listRaces = (edition: LookEdition) => findCharacterCreatorOptions(edition).races.toSorted((a, b) => a.sortOrder - b.sortOrder || a.raceId - b.raceId).map((race) => buildRace(race, edition));

function buildRace(race: CreatorRace, edition: LookEdition): LookRace {
  const { name, terms } = nameEntry(race.name, raceTranslations, raceTranslationsEng, edition);
  return {
    code: race.name, name, terms, picture: getRaceImagePath(race.name), isCore: edition === "RULES_2024" || race.name.endsWith("2014"),
    canSkipLineage: race.subraces.length === 0 && race.raceVariants.length > 0, lineages: listLineages(race, edition),
  };
}

function listLineages(race: CreatorRace, edition: LookEdition): LookLineage[] {
  const options = race.raceChoiceOptions.flatMap((option) => {
    const code = readLineageCode(option);
    return code ? [{ code, name: option.optionName, group: option.choiceGroupName, terms: joinTerms(option.optionName, option.optionNameEng, edition) }] : [];
  });
  return [
    ...race.subraces.map((subrace) => ({ code: subrace.name, group: "Підраса", ...nameEntry(subrace.name, subraceTranslations, subraceTranslationsEng, edition) })),
    ...race.raceVariants.map((variant) => ({ code: variant.name, group: "Варіант раси", ...nameEntry(variant.name, variantTranslations, variantTranslationsEng, edition) })),
    ...options,
  ];
}

function nameEntry(code: string, names: Names, english: Names, edition: LookEdition) {
  const name = names[code] ?? code;
  return { name, terms: joinTerms(name, english[code] ?? null, edition) };
}

const joinTerms = (name: string, english: string | null, edition: LookEdition) => [name, english, ...findAliasVariants(edition, ["race", "species"], [toEntitySlug(english ?? ""), name])].filter(Boolean).join(" ");
