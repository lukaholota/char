import type { PersWeaponWithWeapon, PersWithRelations } from "@/lib/actions/pers";
import type { CreatureData } from "@/lib/bestiaryData";
import { applyActiveStates } from "@/lib/logic/active-states";
import {
  calculateDamageImmunities,
  calculateDamageResistances,
  calculateDarkvisionRange,
  calculateFinalAC,
  calculateFinalInitiative,
  calculateFinalMaxHP,
  calculateFinalModifier,
  calculateFinalProficiency,
  calculateFinalSave,
  calculateFinalSkill,
  calculateFinalSpeed,
  calculateFinalStat,
  calculateItemMovementSpeeds,
  calculatePassiveSkill,
  calculateSpellAttack,
  calculateSpellDC,
  calculateWeaponAttackBonus,
  calculateWeaponDamageBonus,
  calculateWeaponDamageDice,
  findWeaponDamageType,
  findWeaponRange,
} from "@/lib/logic/bonus-calculator";
import { formatDiceUkr } from "@/lib/logic/equipment-stats";
import { HIT_DAMAGE_WORDS, describeHitDamage } from "@/lib/logic/magic-item-effect-text";
import { listWeaponMagicItems } from "@/lib/logic/magic-weapon-links";
import { appendMissingProficiencies, calculatePersProficiencies } from "@/lib/logic/pers-proficiencies";
import { findWeaponReachFeet } from "@/rules/roll-range";
import { shortenSpellName } from "@/lib/logic/spell-name";
import { formatModifier } from "@/lib/logic/utils";
import { findPersWeaponName } from "@/lib/logic/weapon-name";
import { SKILL_ORDER_UA_SHEET } from "@/lib/logic/skillOrder";
import { buildMediaImageUrl } from "@/lib/media-url";
import { classTranslations, damageTypeTranslations, raceTranslations, skillTranslations } from "@/lib/refs/translation";
import { getSpellById } from "@/lib/spellsData";
import { parseCreatureSpeeds } from "@/rules/creature-speed";
import { buildCreatureSpellcasting } from "@/rules/creature-spellcasting";
import { CREATURE_TOKEN_SIZE_LABELS, type CreatureTokenSize } from "@/rules/game-map-creatures";
import { ABILITY_KEYS } from "@/rules/feat-grants";
import { findSpellcastingSources } from "@/rules/spell-sources";
import type { AbilityKey } from "@/rules/types";
import { parseExtraDamage } from "@/rules/weapon-profile";
import { collectSpellcastingClasses } from "@/server/db/spell-sources";

const SAVE_LABELS: Record<AbilityKey, string> = { STR: "Сил", DEX: "Спр", CON: "Ста", INT: "Інт", WIS: "Муд", CHA: "Хар" };
const MOVEMENT_LABELS = { FLY: "політ", CLIMB: "лазіння", SWIM: "плавання" } as const;
const MARKUP = /[<>*_{}[\]`\\]/gu;

/// Статблок важливого НІПа: усі числа вже з бонусами спорядження, рис і станів листа.
export function buildPersCreature(rawPers: PersWithRelations): CreatureData {
  const pers = applyActiveStates(rawPers);
  const speed = describeSpeed(pers);
  return {
    creatureId: 0,
    name: pers.name,
    nameEng: "",
    size: CREATURE_TOKEN_SIZE_LABELS[(pers.race.size[0] ?? "MEDIUM").toLowerCase() as CreatureTokenSize],
    type: pers.raceCustom || raceTranslations[pers.race.name],
    alignment: pers.alignment,
    source: describeClasses(pers),
    ruleset: pers.ruleset,
    ac: String(calculateFinalAC(pers)),
    hp: String(calculateFinalMaxHP(pers)),
    speed,
    ...parseCreatureSpeeds(speed),
    strength: describeAbility(pers, "STR"),
    dexterity: describeAbility(pers, "DEX"),
    constitution: describeAbility(pers, "CON"),
    intelligence: describeAbility(pers, "INT"),
    wisdom: describeAbility(pers, "WIS"),
    charisma: describeAbility(pers, "CHA"),
    initiative: formatModifier(calculateFinalInitiative(pers)),
    savingThrows: ABILITY_KEYS.map((ability) => `${SAVE_LABELS[ability]} ${formatModifier(calculateFinalSave(pers, ability))}`).join(", "),
    skills: describeSkills(pers),
    senses: describeSenses(pers),
    languages: appendMissingProficiencies({ proficiencies: "", languages: pers.customLanguagesKnown }, calculatePersProficiencies(pers)).languages.split("\n").filter(Boolean).join(", "),
    damageResistance: describeDamageTypes(calculateDamageResistances(pers)),
    damageImmunity: describeDamageTypes(calculateDamageImmunities(pers)),
    conditionImmunity: "",
    challenge: "",
    xp: "",
    proficiencyBonus: formatModifier(calculateFinalProficiency(pers)),
    specialAbilities: "",
    actions: pers.weapons.map((weapon) => describeWeaponAttack(pers, weapon)).join(""),
    reactions: "",
    legendaryActions: "",
    description: "",
    lairActions: "",
    lairInfo: "",
    regionEffects: "",
    ...(pers.portraitKey ? { imageUrl: buildMediaImageUrl(pers.portraitKey, "full") } : {}),
    ...buildPersSpellcasting(pers),
  };
}

function describeClasses(pers: PersWithRelations): string {
  const others = pers.multiclasses.map((entry) => ({ name: entry.class.name, level: entry.classLevel }));
  const ownLevel = pers.level - others.reduce((sum, entry) => sum + entry.level, 0);
  return [`${pers.classCustom || classTranslations[pers.class.name]} ${ownLevel}`, ...others.map((entry) => `${classTranslations[entry.name]} ${entry.level}`)].join(" / ");
}

function describeAbility(pers: PersWithRelations, ability: AbilityKey): string {
  return `${calculateFinalStat(pers, ability)} (${formatModifier(calculateFinalModifier(pers, ability))})`;
}

function describeSpeed(pers: PersWithRelations): string {
  const walk = calculateFinalSpeed(pers);
  const own = { FLY: pers.race.flightSpeed, CLIMB: pers.race.climbSpeed, SWIM: pers.race.swimSpeed };
  const items = calculateItemMovementSpeeds(pers);
  const modes = (["FLY", "CLIMB", "SWIM"] as const).flatMap((mode) => {
    const feet = Math.max(own[mode], items[mode] ?? 0);
    return feet ? [`${MOVEMENT_LABELS[mode]} ${feet} фт.`] : [];
  });
  return [`${walk} фт.`, ...modes].join(", ");
}

function describeSkills(pers: PersWithRelations): string {
  return SKILL_ORDER_UA_SHEET.map((skill) => ({ skill, ...calculateFinalSkill(pers, skill) }))
    .filter(({ proficiency }) => proficiency !== "NONE")
    .map(({ skill, total }) => `${skillTranslations[skill]} ${formatModifier(total)}`)
    .join(", ");
}

function describeSenses(pers: PersWithRelations): string {
  const darkvision = calculateDarkvisionRange(pers);
  return [darkvision ? `Темнозір ${darkvision} фт.` : "", `Пасивна уважність ${calculatePassiveSkill(pers, "PERCEPTION")}`].filter(Boolean).join(", ");
}

function describeDamageTypes(damageTypes: readonly string[]): string {
  return damageTypes.map((damageType) => damageTypeTranslations[damageType] ?? damageType).join(", ");
}

/// Формулювання — як у бестіарії: за ним журнал і мапа знаходять бонус влучання, кубики й тип шкоди.
function describeWeaponAttack(pers: PersWithRelations, weapon: PersWeaponWithWeapon): string {
  const name = findPersWeaponName(pers, weapon).replace(MARKUP, "");
  const range = findWeaponRange(pers, weapon);
  const reach = findWeaponReachFeet(weapon.weapon.properties);
  const distance = range ? `дистанція ${range.normal}${range.long ? `/${range.long}` : ""} фт.` : "";
  const places = [weapon.weapon.isRanged ? "" : `досяжність ${reach} фт.`, distance].filter(Boolean).join(" або ");
  return `<p><b>${name}.</b> Кидок ${weapon.weapon.isRanged ? "дальньої" : "ближньої"} атаки зброєю: ${formatModifier(calculateWeaponAttackBonus(pers, weapon))}, ${places} Влучання: ${describeWeaponDamage(pers, weapon)}.</p>`;
}

function describeWeaponDamage(pers: PersWithRelations, weapon: PersWeaponWithWeapon): string {
  const dice = calculateWeaponDamageDice(pers, weapon).trim();
  const bonus = calculateWeaponDamageBonus(pers, weapon);
  const damageType = findWeaponDamageType(pers, weapon);
  const isRolled = /[dк]/iu.test(dice);
  const amount = isRolled ? `${formatDiceUkr(dice)}${bonus ? formatModifier(bonus) : ""}` : String(Math.max(0, Number(dice || 0) + bonus));
  const itemHits = listWeaponMagicItems(pers, weapon).filter((item) => item.isActive).flatMap((item) => item.hits);
  const extras = [...parseExtraDamage(weapon.extraDamage).map((extra) => ({ ...extra, condition: null })), ...itemHits].map((hit) => describeHitDamage(hit).replace(MARKUP, ""));
  return [`${amount} ${damageType ? HIT_DAMAGE_WORDS[damageType] : "шкоди"}`, ...extras].join(", ");
}

function buildPersSpellcasting(pers: PersWithRelations): Pick<CreatureData, "spellcasting"> {
  const spells = pers.persSpells.flatMap(({ spellId }) => getSpellById(spellId, pers.ruleset) ?? []);
  if (!spells.length) return {};
  const [source] = findSpellcastingSources({ ruleset: pers.ruleset, characterClasses: collectSpellcastingClasses(pers), raceTraits: [], raceChoiceOptions: [], featOptions: [] });
  const ability = source?.ability ?? "CHA";
  const caster = {
    mentalScores: [calculateFinalStat(pers, ability)],
    proficiencyBonus: calculateFinalProficiency(pers),
    attackBonus: calculateSpellAttack(pers, ability),
    saveDc: calculateSpellDC(pers, ability),
    casterLevel: pers.level,
  };
  return { spellcasting: buildCreatureSpellcasting(spells.map((spell) => ({ ...spell, name: shortenSpellName(spell.name) })), pers.ruleset, caster) };
}
