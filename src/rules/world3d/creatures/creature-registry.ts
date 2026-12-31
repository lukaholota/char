import { findActorBody } from "../actor-body";
import type { DyeName } from "./creature-dyes";
import type { BodyName, CreatureRecipe } from "./creature-recipe";

type Beast = { size: string; body: BodyName; dyes: DyeName; scale: number };
const beast = (size: string, body: BodyName, dyes: DyeName, scale: number): Beast => ({ size, body, dyes, scale });

/// Істоти бестіарію обох редакцій, яких модель справді зображає. Схожа, але інша істота сюди не потрапляє: їй лишається фігурка з портретом.
const CHROMATIC_AND_METALLIC = ["red", "black", "blue", "green", "white", "brass", "bronze", "copper", "gold", "silver"] as const;
/// Старші дракони — та сама модель, більша: рогів і гребеня з віком вона не нарощує.
const GROWN_DRAGONS = Object.fromEntries(CHROMATIC_AND_METALLIC.flatMap((colour) => [
  [`young-${colour}-dragon`, beast("LARGE", "drake", `${colour}Scale`, 1.1)],
  [`adult-${colour}-dragon`, beast("HUGE", "drake", `${colour}Scale`, 1.75)],
  [`ancient-${colour}-dragon`, beast("GARGANTUAN", "drake", `${colour}Scale`, 2.5)],
]));

const BEASTS: Record<string, Beast> = {
  ...GROWN_DRAGONS,
  "young-red-dragon-2024": beast("LARGE", "drake", "redScale", 1.1),
  beholder: beast("LARGE", "beholder", "beholder", 1),
  "beholder-zombie": beast("LARGE", "beholder", "rottingBeholder", 1),
  dretch: beast("SMALL", "dretch", "dretch", 1),
  manes: beast("SMALL", "manes", "manes", 0.95),
  lemure: beast("MEDIUM", "lemure", "lemure", 1),
  imp: beast("TINY", "imp", "imp", 1),
  quasit: beast("TINY", "quasit", "quasit", 1),
  "half-ogre": beast("LARGE", "ogre", "ogre", 0.82),
  "ogre-zombie": beast("LARGE", "ogre", "rottingOgre", 1),
  wolf: beast("MEDIUM", "wolf", "timber", 0.72),
  "dire-wolf": beast("LARGE", "direwolf", "dire", 1),
  "winter-wolf": beast("LARGE", "direwolf", "frost", 1.06),
  worg: beast("LARGE", "direwolf", "worg", 1.02),
  "dire-worg": beast("HUGE", "direwolf", "worg", 1.6),
  "black-bear": beast("MEDIUM", "bear", "blackBear", 0.68),
  "brown-bear": beast("LARGE", "bear", "brownBear", 1),
  "polar-bear": beast("LARGE", "polarbear", "polarBear", 1.08),
  griffon: beast("LARGE", "griffon", "griffon", 1),
  rat: beast("TINY", "rat", "rat", 0.32),
  "giant-rat": beast("SMALL", "rat", "rat", 1.05),
  spider: beast("TINY", "spider", "hunter", 0.16),
  "giant-wolf-spider": beast("MEDIUM", "spider", "hunter", 0.6),
  "giant-spider": beast("LARGE", "spider", "brood", 1),
  "phase-spider": beast("LARGE", "spider", "phase", 1),
  "constrictor-snake": beast("LARGE", "snake", "python", 1),
  "giant-constrictor-snake": beast("HUGE", "snake", "python", 1.7),
  "poisonous-snake": beast("TINY", "snake", "viper", 0.28),
  "venomous-snake": beast("TINY", "snake", "viper", 0.28),
  "giant-poisonous-snake": beast("MEDIUM", "snake", "viper", 0.7),
  "giant-venomous-snake": beast("MEDIUM", "snake", "viper", 0.7),
  "gray-ooze": beast("MEDIUM", "ooze", "greySlime", 0.66),
  "psychic-gray-ooze": beast("MEDIUM", "ooze", "greySlime", 0.66),
  "ochre-jelly": beast("LARGE", "ooze", "ochreJelly", 1),
  "black-pudding": beast("LARGE", "ooze", "blackPudding", 1.05),
  ogre: beast("LARGE", "ogre", "ogre", 1),
  "myconid-sprout": beast("SMALL", "myconid", "ochreCap", 0.55),
  "myconid-adult": beast("MEDIUM", "myconid", "redCap", 1),
  "myconid-sovereign": beast("LARGE", "myconid", "violetCap", 1.45),
  "red-dragon-wyrmling": beast("MEDIUM", "drake", "redScale", 0.72),
  "black-dragon-wyrmling": beast("MEDIUM", "drake", "blackScale", 0.72),
  "blue-dragon-wyrmling": beast("MEDIUM", "drake", "blueScale", 0.72),
  "green-dragon-wyrmling": beast("MEDIUM", "drake", "greenScale", 0.72),
  "white-dragon-wyrmling": beast("MEDIUM", "drake", "whiteScale", 0.72),
  "brass-dragon-wyrmling": beast("MEDIUM", "drake", "brassScale", 0.72),
  "bronze-dragon-wyrmling": beast("MEDIUM", "drake", "bronzeScale", 0.72),
  "copper-dragon-wyrmling": beast("MEDIUM", "drake", "copperScale", 0.72),
  "gold-dragon-wyrmling": beast("MEDIUM", "drake", "goldScale", 0.72),
  "silver-dragon-wyrmling": beast("MEDIUM", "drake", "silverScale", 0.72),
};

export const listCreatureKeys = () => Object.keys(BEASTS);

/// Рецепт моделі для істоти бестіарію; null — моделі немає. Якщо на столі істота іншого розміру, ніж у книзі, модель росте разом із нею.
export function findCreatureModel(creatureKey: string | null | undefined, size?: string | null): CreatureRecipe | null {
  if (!creatureKey || !Object.hasOwn(BEASTS, creatureKey)) return null;
  const { size: bookSize, body, dyes, scale } = BEASTS[creatureKey];
  const growth = findActorBody(size ?? bookSize).height / findActorBody(bookSize).height;
  return { body, dyes, scale: Math.round(Math.min(3, scale * growth) * 1000) / 1000 };
}
