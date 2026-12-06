import { readFileSync } from "fs";
import { join } from "path";
import { CreatureTranslation, buildCreatureRecord } from "../aidedd/build-creature-record";
import { GeneratedCreature } from "../generate-creatures";
import { readSourceStatblock } from "./creature-statblock";
import { RulesEdition, readCreaturesFrom } from "./schema";

const APOTHECARY_CARRIER_PATH = join(process.cwd(), "data/apothecary/apothecary.json");
const SUMMON_PROFICIENCY_BONUS = "Дорівнює вашому Бонусу Майстерності";

type CarrierCreatureTranslation = CreatureTranslation & { nameEng: string; creatureId: number };

type CarrierCreature = { engName: string; statblock5etools: Record<string, unknown> };

/// Істоти SCGtD живуть у носії класу, а не в корпусі 5etools: той заблокований `source-lock.json`.
export function buildCarrierCreatures(edition: RulesEdition): GeneratedCreature[] {
  const statblocks = readCarrierStatblocks();
  return readCarrierTranslations(edition).map((translation) => {
    const statblock = statblocks.find((creature) => creature.nameEng === translation.nameEng);
    if (!statblock) throw new Error(`${translation.nameEng}: статблока немає в носії Аптекаря`);
    const parsed = readSourceStatblock({ ...statblock, edition }, translation.slug);
    return {
      ...buildCreatureRecord(parsed, translation, translation.creatureId),
      proficiencyBonus: SUMMON_PROFICIENCY_BONUS,
    };
  });
}

function readCarrierStatblocks() {
  const carrier = JSON.parse(readFileSync(APOTHECARY_CARRIER_PATH, "utf-8")) as { creatures: CarrierCreature[] };
  const monsters = carrier.creatures.map((creature) => ({ ...creature.statblock5etools, source: "SCGtD" }));
  return readCreaturesFrom({ monster: monsters }, APOTHECARY_CARRIER_PATH);
}

function readCarrierTranslations(edition: RulesEdition): CarrierCreatureTranslation[] {
  const path = join(process.cwd(), `data/apothecary/creatures-uk-${edition === "RULES_2024" ? "2024" : "2014"}.json`);
  return JSON.parse(readFileSync(path, "utf-8")) as CarrierCreatureTranslation[];
}
