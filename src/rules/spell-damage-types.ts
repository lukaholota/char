import { isDamageTypeKey } from "./damage-parts";
import type { DamageTypeKey } from "./types";

/// Тип шкоди, яку закляття завдає без загального ряткидка: атака, кара, зона «пізніше». Ряткидок зі шкодою несе свій тип сам (`findSpellSaveDamage`).
const SPELLS_BY_DAMAGE: Partial<Record<DamageTypeKey, readonly string[]>> = {
  ACID: ["Acid Burn", "Acid Rain", "Acrid Orb", "Caustic Grip", "Corrosive Blast", "Fetid Blade", "Melf's Acid Arrow", "Primal Savagery", "Tasha's Caustic Brew"],
  BLUDGEONING: ["Bones of the Earth", "Control Water", "Dust Devil", "Earthquake", "Evard's Black Tentacles", "Grasping Vine", "Maelstrom", "Magic Stone", "Maximilian's Earthen Grasp", "Transmute Rock"],
  COLD: ["Investiture of Ice", "Ray of Frost"],
  FIRE: ["Ashardalon's Stride", "Fire Bolt", "Flame Arrows", "Flame Blade", "Flaming Sphere", "Green-Flame Blade", "Heat Metal", "Investiture of Flame", "Melf's Minute Meteors", "Produce Flame", "Scorching Ray", "Searing Smite"],
  FORCE: ["Banishing Smite", "Bigby's Hand", "Blade of Disaster", "Comet Shards", "Conjure Woodland Beings", "Dark Star", "Eldritch Blast", "Guardian of Nature", "Jim's Magic Missile", "Magic Missile", "Mordenkainen's Sword", "Octarine Sword", "Ravenous Void", "Spiritual Weapon", "Steel Wind Strike", "Tenser's Transformation", "Zephyr Strike"],
  LIGHTNING: ["Lightning Arrow", "Ride the Rifts", "Shocking Grasp", "Storm of Contamination", "Witch Bolt"],
  NECROTIC: ["Bacterial Barrage", "Bestow Curse", "Blood Worm", "Chill Touch", "Conjure the Deep Haze", "Contaminated Hands", "Enervation", "Grasping Ghost", "Hex", "Infect", "Inflict Wounds", "Ocular Necrosis", "Pandemic", "Pestilence", "Ray of Contamination", "Septic Shock", "Shadow of Moil", "Symbol", "Vampiric Touch", "Vile Necrosis", "Warp Bolt"],
  PIERCING: ["Cordon of Arrows", "Ensnaring Strike", "Hail of Thorns", "Ice Knife", "Mordenkainen's Faithful Hound", "Spike Growth", "Thorn Whip"],
  POISON: ["Biohazard", "Cloudkill", "Corrupting Spores", "Envenom", "Poison Needle", "Poison Spray", "Poison Wave", "Ray of Sickness", "Toxic Barrage", "Toxic Shield", "Tranquilizing Toxin"],
  PSYCHIC: ["Banish to the Space Between Worlds", "Conjure Fey", "Delerium Blast", "Dream", "Feeblemind", "Geas", "Maddening Darkness", "Mental Prison", "Nerve Gas", "Phantasmal Force", "Phantasmal Killer", "Power Word Kill", "Shadow Blade", "Staggering Smite", "Weave the Elder Sign", "Weird", "Yolande's Regal Presence"],
  RADIANT: ["Blinding Smite", "Branding Smite", "Conjure Celestial", "Crown of Stars", "Crusader's Mantle", "Divine Favor", "Divine Smite", "Fount of Moonlight", "Guiding Bolt", "Holy Weapon", "Last Rites", "Moonbeam", "Shining Smite", "Sickening Radiance", "Starry Wisp"],
  SLASHING: ["Blade Barrier", "Cloud of Daggers", "Conjure Animals"],
  THUNDER: ["Booming Blade", "Thunderous Smite"],
};
const DAMAGE_BY_SPELL = new Map(Object.entries(SPELLS_BY_DAMAGE).flatMap(([damageType, spells]) => spells.map((spell) => [spell, damageType as DamageTypeKey] as const)));

const CHANGED_IN_2024: Readonly<Record<string, DamageTypeKey>> = { "Hunter's Mark": "FORCE", "Mordenkainen's Faithful Hound": "FORCE", "Wrathful Smite": "NECROTIC" };
const ONLY_IN_2014: Readonly<Record<string, DamageTypeKey>> = { "Wrathful Smite": "PSYCHIC" };

/// Кидок з іншим типом, ніж решта закляття.
const DAMAGE_BY_LABEL: Readonly<Record<string, Readonly<Record<string, DamageTypeKey>>>> = {
  "Bigby's Hand": { "Стискання": "BLUDGEONING" },
  "Delerium Meteor Swarm": { "Променева": "RADIANT", "Некротична": "NECROTIC", "Громова": "THUNDER", "Психічна": "PSYCHIC", "Силова": "FORCE" },
  "Hunger of Hadar": { "Холод": "COLD", "Кислота": "ACID" },
  "Ice Knife": { "Вибух": "COLD" },
  "Miasma": { "Шкода": "ACID", "Кінець ходу поруч": "POISON" },
  "Octarine Sword": { "Провал ряткидка": "NECROTIC" },
  "Storm Sphere": { "Сфера": "BLUDGEONING", "Блискавка": "LIGHTNING" },
  "True Strike": { "Променева": "RADIANT" },
  "Wrath of Nature": { "Дерева": "SLASHING", "Каміння": "BLUDGEONING" },
};

const HARMLESS_LABEL = /лікування|хіт|вам$/i;

/// 2024: стихія духа визначає його шкоду.
const DAMAGE_BY_ELEMENT: Readonly<Record<string, DamageTypeKey>> = { air: "LIGHTNING", earth: "THUNDER", fire: "FIRE", water: "COLD" };

export function findChosenDamageType({ engName, ruleset }: { engName?: string | null; ruleset?: string | null }, choice: string | undefined): DamageTypeKey | null {
  if (engName === "Conjure Elemental") return ruleset === "RULES_2024" ? DAMAGE_BY_ELEMENT[choice ?? ""] ?? null : null;
  return isDamageTypeKey(choice) ? choice : null;
}

/// null — тип не обрано в меню чаклування, дає зброя або він не один: тоді його називає майстер у картці шкоди.
export function findSpellDamageType(spell: { engName?: string | null; ruleset?: string | null; choice?: string }, rollLabel: string): DamageTypeKey | null {
  const { engName, ruleset } = spell;
  if (!engName || HARMLESS_LABEL.test(rollLabel)) return null;
  const changed = ruleset === "RULES_2024" ? CHANGED_IN_2024 : ONLY_IN_2014;
  return DAMAGE_BY_LABEL[engName]?.[rollLabel] ?? changed[engName] ?? DAMAGE_BY_SPELL.get(engName) ?? findChosenDamageType(spell, spell.choice);
}
