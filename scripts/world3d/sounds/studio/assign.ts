/// bun scripts/world3d/sounds/studio/assign.ts  -> .shots/sound-proto/batch/map.json: which sound family every presented spell uses
import { strict as assert } from "node:assert";
import { mkdirSync, writeFileSync } from "node:fs";

import spellCatalog from "@/lib/generated/spells.json";
import { buildSpellKey } from "@/lib/spellsData";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import catalog from "./catalog.json";

const NAME_FAMILIES: [string, RegExp][] = [
  ["water", /water|tsunami|maelstrom|tidal/],
  ["wind", /(^|-)wind(-|$)|winds|gust|whirlwind|dust-devil/],
  ["poison", /poison|cloudkill|stinking|mephitic|nerve-gas|plague|miasma|pandemic|biohazard|toxic|contagion/],
  ["earth", /(^|-)(stone|earth|earthen|earthquake|sand|mud|rock)(-|$)|mold-earth|move-earth|passwall/],
  ["nature", /entangle|(^|-)vine|thorn|plant|grove|(^|-)web(-|$)|spike-growth|goodberry|barkskin|shillelagh/],
];
const SOUND_FAMILIES: [string, RegExp][] = [
  ["fire", /^fire-/], ["frost", /^(frost-|ice-(?!settle))/], ["lightning", /^(lightning-|spark-(?!gather))/], ["thunder", /^thunder-/], ["acid", /^acid-/],
  ["necrotic", /^necrotic-/], ["psychic", /^psychic-/], ["healing", /^heal-/], ["radiant", /^radiant-/], ["force", /^(force-|eldritch-|missile-)/],
  ["arrow", /^arrow-/], ["blade", /^(blade-|pierce-|blunt-|wound-)/], ["spirits", /^spirits-/], ["ward", /^shield-/],
];
const SCHOOL_FAMILIES: Record<string, string> = {
  "Огородження": "ward", "Виклик": "summon", "Причарування": "mind", "Ілюзія": "illusion", "Некромантія": "necrotic",
};

const MISFILED: Record<string, string> = {
  infestation: "poison", "silvery-barbs": "mind", aid: "blessing", darkvision: "blessing", "dancing-lights": "radiant", daylight: "radiant",
  sending: "arcane", identify: "arcane", tongues: "mind", "giant-insect": "summon", "tiny-servant": "summon", fabricate: "arcane",
  "tensers-transformation": "blessing", "hold-monster": "curse", "motivational-speech": "blessing", "greater-invisibility": "illusion",
  "mirror-image": "illusion", "air-bubble": "water", "antimagic-field": "ward", "dominate-beast": "mind", "steel-wind-strike": "blade",
  heroism: "blessing", stoneskin: "earth", "storm-sphere": "lightning", "animal-friendship": "mind", catnap: "mind", enthrall: "mind", "fast-friends": "mind", sleep: "mind", friends: "mind",
};

const catalogued = new Map(spellCatalog.map((spell) => [buildSpellKey(spell), spell]));
const signatures = catalog.signatures as Record<string, { family: string }>;

function findFamily(key: string, recipe: string, sounds: string[], school: string | undefined) {
  const byName = NAME_FAMILIES.find(([, pattern]) => pattern.test(key));
  if (signatures[key]) return signatures[key].family;
  if (MISFILED[key]) return MISFILED[key];
  if (byName) return byName[0];
  const bySound = SOUND_FAMILIES.find(([, pattern]) => sounds.some((sound) => pattern.test(sound)));
  if (bySound) return bySound[0];
  if (recipe === "step") return "teleport";
  if (recipe === "summon") return "summon";
  if (sounds.some((sound) => sound.startsWith("mock-"))) return "mind";
  if (school && SCHOOL_FAMILIES[school]) return SCHOOL_FAMILIES[school];
  if (sounds.includes("veil-fall") || sounds.includes("mist-in")) return "illusion";
  if (recipe === "curse") return "curse";
  if (recipe === "boon" || recipe === "aura") return "blessing";
  return "arcane";
}

const spells = PRESENTED_SPELLS.map((key) => {
  const { recipe, sounds } = findSpellPresentation("RULES_2014", key)!;
  const known = catalogued.get(key);
  const family = findFamily(key, recipe, sounds.map((sound) => sound.name), known?.school);
  return { key, title: known?.name ?? key.replaceAll("-", " "), family, size: (known?.level ?? 1) >= 3 ? "big" : "small", lingers: ["zone", "aura", "pillar"].includes(recipe) };
});

assert.deepEqual(spells.filter((spell) => !(spell.family in catalog.families)), [], "every spell has a family with recipes");
assert.deepEqual(Object.keys(MISFILED).filter((key) => !PRESENTED_SPELLS.includes(key)), [], "every correction names a spell the game shows");
assert.deepEqual(Object.keys(signatures).filter((key) => !PRESENTED_SPELLS.includes(key)), [], "every own sound belongs to a spell the game shows");
mkdirSync(".shots/sound-proto/batch", { recursive: true });
writeFileSync(".shots/sound-proto/batch/map.json", JSON.stringify(spells));
const counts = Object.entries(Object.groupBy(spells, (spell) => spell.family)).map(([family, list]) => `${family} ${list!.length}`);
console.log(spells.length, "spells:", counts.join(", "));
console.log("without a catalogue name:", spells.filter((spell) => !catalogued.has(spell.key)).length);
