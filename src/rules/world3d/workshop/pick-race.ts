import { buildQueryMatcher, buildSearchableText, matchesQuery } from "@/lib/search/searchQuery";
import type { HeroRecipe } from "../appearance";
import { readOrigin, type HeroOrigin } from "../heroes/lineages";
import { findSpecies, type SheetLook } from "../heroes/recipe-from-sheet";

export const LOOK_EDITIONS = ["RULES_2014", "RULES_2024"] as const;
export type LookEdition = (typeof LOOK_EDITIONS)[number];
export type LookLineage = { code: string; name: string; group: string; terms: string };
/// Раса зі створення персонажа. canSkipLineage — креатор дозволяє лишити її без варіанта.
export type LookRace = { code: string; name: string; picture: string | null; isCore: boolean; canSkipLineage: boolean; terms: string; lineages: readonly LookLineage[] };
export type LookRaces = Readonly<Record<LookEdition, readonly LookRace[]>>;
export type RaceHit = { race: LookRace; lineage: LookLineage | null };

export const findEdition = (races: LookRaces, code: string): LookEdition | null => LOOK_EDITIONS.find((edition) => races[edition].some((race) => race.code === code)) ?? null;

/// Що позначити вибраним. Збережений раніше вигляд походження не памʼятає: беремо аркуш, а якщо тіло інше — першу расу з таким тілом.
export function findPickedOrigin({ body, origin }: Pick<HeroRecipe, "body" | "origin">, sheet: Pick<SheetLook, "race" | "lineage">, races: LookRaces): HeroOrigin | null {
  const home = findEdition(races, sheet.race) ?? "RULES_2014";
  const listed = LOOK_EDITIONS.toSorted((edition) => (edition === home ? -1 : 1)).flatMap((edition) => races[edition].toSorted((a, b) => Number(b.isCore) - Number(a.isCore)));
  const known = [...(origin ? [origin] : []), { race: sheet.race, lineage: sheet.lineage ?? null }, { race: sheet.race, lineage: null }].filter(({ race }) => findEdition(races, race));
  const plain = listed.map(({ code }) => ({ race: code, lineage: null }));
  const branched = listed.flatMap(({ code, lineages }) => lineages.map((lineage) => ({ race: code, lineage: lineage.code })));
  return [...known, ...plain, ...branched].find(({ race, lineage }) => findSpecies(race, lineage) === body.species) ?? null;
}

/// Підраса — окремий рядок відповіді: «дроу» веде прямо на дроу, а не на ельфа.
export function searchRaces(races: readonly LookRace[], query: string): RaceHit[] {
  const matcher = buildQueryMatcher(query);
  if (!matcher) return [];
  const collect = (isMatch: (...terms: string[]) => boolean) => races.flatMap((race): RaceHit[] => {
    const isRaceMatch = isMatch(race.terms);
    const lineages = race.lineages.filter((lineage) => isMatch(lineage.terms) || (!isRaceMatch && isMatch(race.terms, lineage.terms)));
    return [...(isRaceMatch ? [{ race, lineage: null }] : []), ...lineages.map((lineage) => ({ race, lineage }))];
  });
  // Нечіткий пошук зближує «дроу» з «дракон», тож він лише запасний.
  const exact = collect((...terms) => matcher.phrases.some((phrase) => buildSearchableText(terms).lower.includes(phrase)));
  return exact.length > 0 ? exact : collect((...terms) => matchesQuery(matcher, buildSearchableText(terms)));
}

/// Знак дракона чи родовід, що дає лише вміння, тіла не міняє — про це треба сказати, а не мовчати.
export function changesLook({ race, lineage }: HeroOrigin): boolean {
  const species = findSpecies(race, lineage), plain = findSpecies(race);
  return !species || !plain || readOrigin(species, { race, lineage }) !== readOrigin(plain, { race });
}

/// «Дракононароджений (металічний)» має те саме тіло, що й «Дракононароджений»: на полиці це одна картка.
const isTwin = (race: LookRace, core: LookRace) => core.isCore && race.name.startsWith(`${core.name} (`) && findSpecies(race.code) === findSpecies(core.code);
export const dropTwins = (races: readonly LookRace[]) => races.filter((race) => !races.some((core) => isTwin(race, core)));
export const listFamily = (races: readonly LookRace[], head: LookRace) => [head, ...races.filter((race) => isTwin(race, head))];

export type LineageChoice = LookLineage & { color?: string };
export type LineageGroup = { race: LookRace; group: string; lineages: LineageChoice[]; canSkip: boolean };

/// Одразу видно лише те, що дає новий вигляд, і вибір з аркуша; решта лишається під «Детальніше».
export function splitLineages(family: readonly LookRace[], kept: HeroOrigin) {
  const seen = new Set<string>(), shown: LineageGroup[] = [], folded: LineageGroup[] = [];
  for (const race of family) {
    for (const [index, group] of [...new Set(race.lineages.map((lineage) => lineage.group))].entries()) {
      const main: LineageChoice[] = [], rest: LineageChoice[] = [];
      for (const lineage of race.lineages.filter((each) => each.group === group)) {
        const { look, color } = describeLineage({ race: race.code, lineage: lineage.code });
        const isKept = kept.race === race.code && kept.lineage === lineage.code;
        (isKept || (look && !seen.has(look)) ? main : rest).push({ ...lineage, color });
        if (look) seen.add(look);
      }
      const canSkip = race.canSkipLineage && index === 0;
      if (main.length) shown.push({ race, group, lineages: main, canSkip });
      if (rest.length) folded.push({ race, group, lineages: rest, canSkip: canSkip && !main.length });
    }
  }
  return { shown, folded };
}

function describeLineage(origin: HeroOrigin): { look?: string; color?: string } {
  const species = findSpecies(origin.race, origin.lineage);
  if (!species || !changesLook(origin)) return {};
  const { skins, eyes } = readOrigin(species, origin);
  return { look: JSON.stringify([species, skins, eyes]), color: skins[0] };
}
