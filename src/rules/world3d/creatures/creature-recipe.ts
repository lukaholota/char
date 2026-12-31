import { DYES, type DyeName } from "./creature-dyes";

export const CREATURE_PARTS = ["head", "tail", "wings"] as const;
export type CreaturePart = (typeof CREATURE_PARTS)[number];
/// Тіло несе скелет і ноги; голову, хвіст і крила можна взяти в іншої моделі.
export type CreatureRecipe = { body: BodyName; dyes: DyeName; scale: number } & Partial<Record<CreaturePart, BodyName>>;
type BodyFacts = { title: string; family: "quadruped" | "multileg" | "serpent" | "ooze" | "biped" | "floater"; gives: readonly CreaturePart[]; takes: readonly CreaturePart[] };

export const BODIES = {
  wolf: { title: "вовк", family: "quadruped", gives: ["head", "tail"], takes: ["head", "tail", "wings"] },
  direwolf: { title: "лютий вовк", family: "quadruped", gives: ["head", "tail"], takes: ["head", "tail", "wings"] },
  griffon: { title: "грифон", family: "quadruped", gives: ["head", "tail", "wings"], takes: ["head", "tail", "wings"] },
  drake: { title: "дракон", family: "quadruped", gives: ["head", "tail", "wings"], takes: ["head", "tail", "wings"] },
  spider: { title: "павук", family: "multileg", gives: [], takes: [] },
  bear: { title: "ведмідь", family: "quadruped", gives: [], takes: [] },
  polarbear: { title: "білий ведмідь", family: "quadruped", gives: [], takes: [] },
  rat: { title: "щур", family: "quadruped", gives: [], takes: [] },
  snake: { title: "змія", family: "serpent", gives: [], takes: [] },
  ooze: { title: "слиз", family: "ooze", gives: [], takes: [] },
  beholder: { title: "бехолдер", family: "floater", gives: [], takes: [] },
  lemure: { title: "лемур", family: "ooze", gives: [], takes: [] },
  dretch: { title: "дретч", family: "biped", gives: [], takes: [] },
  imp: { title: "імп", family: "biped", gives: [], takes: [] },
  quasit: { title: "квазіт", family: "biped", gives: [], takes: [] },
  manes: { title: "мана", family: "biped", gives: [], takes: [] },
  ogre: { title: "огр", family: "biped", gives: [], takes: [] },
  myconid: { title: "міконід", family: "biped", gives: [], takes: [] },
} as const satisfies Record<string, BodyFacts>;
export type BodyName = keyof typeof BODIES;

const SCALES = { least: 0.1, most: 3 } as const;
const PART_TITLES: Record<CreaturePart, string> = { head: "голова", tail: "хвіст", wings: "крила" };

export type RecipeCheck = { isReady: true; recipe: CreatureRecipe } | { isReady: false; reason: string; /** Чиї частини підійдуть натомість; порожньо — лишається готова модель або статична мініатюра. */ instead: BodyName[] };

const isBody = (name: unknown): name is BodyName => typeof name === "string" && Object.hasOwn(BODIES, name);
const refuse = (reason: string, instead: BodyName[] = []): RecipeCheck => ({ isReady: false, reason, instead });
const listBodies = () => Object.keys(BODIES) as BodyName[];

/// Чиї частини сядуть на це тіло.
export const findDonors = (body: BodyName, part: CreaturePart): BodyName[] =>
  listBodies().filter((donor) => donor !== body && BODIES[donor].family === BODIES[body].family && has(BODIES[body].takes, part) && has(BODIES[donor].gives, part));

const has = (parts: readonly CreaturePart[], part: CreaturePart) => parts.includes(part);

export function checkRecipe(input: unknown): RecipeCheck {
  if (!input || typeof input !== "object") return refuse("Рецепт істоти порожній.", listBodies());
  const wanted = input as Record<string, unknown>;
  if (!isBody(wanted.body)) return refuse("Такого тіла немає.", listBodies());
  if (typeof wanted.dyes !== "string" || !Object.hasOwn(DYES, wanted.dyes)) return refuse("Такого забарвлення немає.");
  if (typeof wanted.scale !== "number" || !(wanted.scale >= SCALES.least && wanted.scale <= SCALES.most)) return refuse(`Розмір має бути від ${SCALES.least} до ${SCALES.most}.`);
  const recipe: CreatureRecipe = { body: wanted.body, dyes: wanted.dyes as DyeName, scale: wanted.scale };
  for (const part of CREATURE_PARTS) {
    const donor = wanted[part];
    if (donor === undefined || donor === null || donor === recipe.body) continue;
    const donors = findDonors(recipe.body, part);
    if (!isBody(donor) || !donors.includes(donor)) return refuse(explainMismatch(recipe.body, part, donor), donors);
    recipe[part] = donor;
  }
  return { isReady: true, recipe };
}

function explainMismatch(body: BodyName, part: CreaturePart, donor: unknown): string {
  const [host, title] = [BODIES[body].title, PART_TITLES[part]];
  if (!isBody(donor)) return `Невідомо, звідки взяти частину «${title}».`;
  if (!has(BODIES[body].takes, part)) return `Тіло «${host}» не має місця, куди стане чужа частина «${title}».`;
  if (BODIES[donor].family !== BODIES[body].family) return `«${title}» моделі «${BODIES[donor].title}» тримається на іншому скелеті, ніж тіло «${host}».`;
  return `У моделі «${BODIES[donor].title}» немає знімної частини «${title}».`;
}

/// Істоти з однаковими частинами мають спільну сітку, хоч би як відрізнялися кольором і зростом.
export const buildModelKey = (recipe: CreatureRecipe): string => [recipe.body, ...CREATURE_PARTS.flatMap((part) => (recipe[part] ? [`${part}-${recipe[part]}`] : []))].join("+");
