import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CLIPS } from "@/components/games/world3d/sound/sound-catalog";
import { buildSpellKey, getAllSpells, type SpellData } from "@/lib/spellsData";
import type { Ruleset } from "@/rules/types";
import type { EffectPresentation, EffectStep, EffectStepKind } from "@/rules/world3d/spells/effect-steps";
import { scheduleEffect } from "@/rules/world3d/spells/effect-timing";
import { chooseSteps } from "@/rules/world3d/spells/find-presentation";
import { findSpatialProfile, type SpellSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import { findWall } from "@/rules/world3d/spells/wall-forms";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const COVERAGE_FILE = `${ROOT}docs/o58-world-3d/spell-coverage.json`;
const ATLAS_FILE = `${ROOT}Holota-VTT-3D.md`;
const EDITIONS = ["RULES_2014", "RULES_2024"] as const satisfies readonly Ruleset[];

export const REVIEW_STATES = ["задум", "реалізовано", "перевірено автоматично", "переглянуто в русі"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];
/// Цей стан і evidence вписує лише людина чи рецензент; скрипт їх переносить без змін.
const SEEN: ReviewState = "переглянуто в русі";

export type CoverageRow = {
  key: string; ruleset: Ruleset; idea: string | null; source: string; trigger: string; shape: string | null;
  recipe: string | null; audio: string[]; low: string | null; reduced: string | null; tests: string | null;
  /// Відбиток постановки без палітри; у переглянутого рядка — той, що бачив рецензент.
  look: string | null;
  review: ReviewState; evidence: string[];
};
export type AtlasRow = { number: string; key: string; editions: readonly Ruleset[]; idea: string };
export type Look = { key: string; shown: EffectPresentation; profile: SpellSpatialProfile | null };

const ATLAS_EDITIONS: Readonly<Record<string, readonly Ruleset[]>> = { "2014": ["RULES_2014"], "2024": ["RULES_2024"], "Обидві": EDITIONS };

export function readAtlas(text: string): AtlasRow[] {
  const chapter = text.split(/^## 22 /m)[1] ?? "";
  return chapter.split("\n").filter((line) => /^\| \d{3} \|/.test(line)).map((line) => {
    const [number, key, , edition, idea] = line.split("|").slice(1, -1).map((cell) => cell.trim());
    return { number, key, editions: ATLAS_EDITIONS[edition] ?? [], idea };
  });
}

const KNOWN_STEPS: Readonly<Record<EffectStepKind, true>> = {
  gather: true, flight: true, beam: true, cloud: true, sparks: true, crystals: true, wash: true, flash: true, vortex: true, facet: true,
  weave: true, seam: true, spirits: true, veil: true, syllables: true, slash: true, circles: true, strands: true, figure: true, surface: true, crack: true, fall: true, tongues: true, growth: true, skin: true, prop: true, plates: true, swarm: true, ribbon: true, react: true,
  thread: true, double: true, liquid: true, sign: true, rift: true, structure: true, body: true, breath: true, fireworks: true, omen: true,
};
/// Саме по собі світло чи збирання сили в долоні не показує, що сталося.
const HINTS: readonly EffectStepKind[] = ["gather", "flash", "sparks", "vortex"];

const countParticles = (steps: readonly EffectStep[]) => steps.reduce((sum, step) => sum + ("amount" in step ? step.amount : step.kind === "gather" ? step.motes : 0), 0);
const fillsZone = ({ steps }: EffectPresentation) => steps.some((step) => step.kind === "strands" || (step.kind === "crystals" && step.meters === undefined && !step.course) || ("meters" in step && step.meters === null));

const CHECKS: readonly ((shown: EffectPresentation, profile: SpellSpatialProfile | null) => string | null)[] = [
  (_, profile) => (profile ? null : "немає просторового профілю"),
  (shown, profile) => (fillsZone(shown) && !profile?.shape ? "заповнює зону, якої немає в правилі" : null),
  ({ steps }) => listMissing("немає кроку", steps.map(({ kind }) => kind), KNOWN_STEPS) ?? (steps.length ? null : "жодного кроку"),
  ({ sounds }) => listMissing("немає звуку", sounds.map(({ name }) => name), CLIPS) ?? (sounds.length ? null : "жодного звуку"),
  (shown) => {
    const { end } = scheduleEffect(shown, [10]);
    return Number.isFinite(end) && end > 0 && shown.steps.every((step) => step.kind === "flight" || step.lasts > 0) ? null : "не має кінця";
  },
  ({ steps, lightShare }) => (lightShare > 0 && (countParticles(steps) === 0 || lightShare < 1) ? null : "немає легкого варіанта"),
  (shown) => (chooseSteps(shown, true, true).some(({ kind }) => !HINTS.includes(kind)) ? null : "зі зменшеним рухом нічого не видно"),
];

function listMissing(reason: string, names: readonly string[], known: object): string | null {
  const missing = [...new Set(names.filter((name) => !Object.hasOwn(known, name)))];
  return missing.length ? `${reason}: ${missing.join(", ")}` : null;
}

export const findProblems = (shown: EffectPresentation, profile: SpellSpatialProfile | null) => CHECKS.flatMap((check) => check(shown, profile) ?? []);

type Trait = string | number | null | readonly Trait[];
const TRAITS: Readonly<Record<string, (look: Look) => Trait>> = {
  "форма": ({ shown, profile }) => [listUnique(shown.steps.map((step) => `${step.kind} ${findStepLook(step)}`)), fillsZone(shown) ? describeShape(profile) : null],
  "виникнення": ({ shown }) => [shown.windupMs, listUnique(shown.steps.map((step) => `${step.kind} ${step.from} ${"place" in step ? step.place : ""}`)), Math.max(0, ...shown.steps.map((step) => ("opensMs" in step ? (step.opensMs ?? 0) : 0)))],
  "траєкторія": ({ shown }) => shown.steps.flatMap((step): Trait[] => {
    if (step.kind === "flight") return [[step.path, step.metersPerSecond, step.gapMs]];
    if (step.kind === "beam") return [[step.path, step.along, step.branches]];
    if (step.kind === "sparks") return [[step.form, step.speed]];
    return step.kind === "vortex" ? [step.turn] : step.kind === "cloud" ? [step.swirl] : [];
  }),
  "згасання": ({ shown }) => {
    const { end, impact } = scheduleEffect(shown, [10]);
    const last = [...shown.steps].filter((step) => step.kind !== "flight").sort((left, right) => right.at + right.lasts - left.at - left.lasts)[0];
    return [end - impact, last?.kind ?? null];
  },
  "звуковий ритм": ({ shown }) => shown.sounds.map(({ name, from, at }) => [name, from, at]),
};
const listUnique = (names: readonly string[]) => [...new Set(names)].sort();
const findStepLook = (step: EffectStep) => ("look" in step ? step.look : "form" in step ? step.form : "head" in step ? step.head : "path" in step ? step.path : "isWhole" in step ? "whole" : "");

/// Числа, ближчі за чверть, око й вухо не розрізнять.
const isAlike = (left: Trait, right: Trait): boolean => {
  if (typeof left === "number" && typeof right === "number") return Math.abs(left - right) <= 0.25 * Math.max(Math.abs(left), Math.abs(right));
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((item, index) => isAlike(item, right[index]));
  return left === right;
};

export const listDifferences = (left: Look, right: Look) => Object.keys(TRAITS).filter((name) => !isAlike(TRAITS[name](left), TRAITS[name](right)));

/// Палітра й вибір барви з неї не роблять постановку власною. Порядок кроків і полів не впливає; зерна в описі немає.
export function hashLook({ palette: _palette, steps, sounds, ...rest }: EffectPresentation): string {
  const write = (item: object) => JSON.stringify(Object.entries(item).filter(([name, value]) => name !== "tint" && value !== undefined).sort(([left], [right]) => (left < right ? -1 : 1)));
  return createHash("sha1").update([write(rest), ...steps.map(write).sort(), ...sounds.map(write).sort()].join("\n")).digest("hex").slice(0, 10);
}

/// twins — однаковий відбиток; alike — один рід, а різниться менш ніж дві риси. Обидва списки — привід подивитись, а не вирок.
export function findRepeats(looks: readonly Look[]): { twins: string[][]; alike: string[] } {
  const groups = Map.groupBy(looks, ({ shown }) => hashLook(shown));
  const twins = [...groups.values()].map((group) => listUnique(group.map(({ key }) => key))).filter((keys) => keys.length > 1);
  const alike = looks.flatMap((left, index) => looks.slice(index + 1).flatMap((right) => {
    if (left.key === right.key || left.shown.recipe !== right.shown.recipe || hashLook(left.shown) === hashLook(right.shown)) return [];
    const differences = listDifferences(left, right);
    return differences.length < 2 ? [`${left.key} / ${right.key}: ${differences.join(", ") || "лише числа"}`] : [];
  }));
  return { twins, alike: listUnique(alike) };
}

function describeShape(profile: SpellSpatialProfile | null): string | null {
  if (!profile) return null;
  const { reach, aims, picks, shape, isAttached } = profile;
  const wall = findWall(profile.ruleset, profile.key);
  const size = wall ? `wall ${wall.forms.map(({ key }) => key).join(" | ")}` : shape && [shape.shape, [shape.sizeFeet, shape.heightFeet, shape.widthFeet].filter(Boolean).join("x"), isAttached ? "attached" : ""].join(" ").trim();
  return [`${reach} ${aims}`, picks === 1 ? "" : `x${picks === Infinity ? "∞" : picks}`, size].filter(Boolean).join(", ");
}

/// Рядок з каталогу й коду, без жодного судження про красу.
export function describeSpell(ruleset: Ruleset, spell: Pick<SpellData, "engName" | "source" | "castingTime">, idea: string | null, shown: EffectPresentation | null, profile: SpellSpatialProfile | null): CoverageRow {
  const row = { key: buildSpellKey(spell), ruleset, idea, source: spell.source, trigger: spell.castingTime.trim(), shape: describeShape(profile) };
  if (!shown) return { ...row, recipe: null, audio: [], low: null, reduced: null, tests: null, look: null, review: "задум", evidence: [] };
  const problems = findProblems(shown, profile);
  return {
    ...row, recipe: shown.recipe, audio: listUnique(shown.sounds.map(({ name }) => name)),
    low: `частинок ${countParticles(shown.steps)} → ${countParticles(chooseSteps(shown, true, false))}`,
    reduced: listUnique(chooseSteps(shown, false, true).map(({ kind }) => kind)).join(" "),
    tests: [`${CHECKS.length - problems.length}/${CHECKS.length}`, ...problems].join("; "),
    look: hashLook(shown), review: problems.length ? "реалізовано" : "перевірено автоматично", evidence: [],
  };
}

export function keepReview(row: CoverageRow, previous: CoverageRow | undefined): CoverageRow {
  if (!previous) return row;
  const kept = { ...row, idea: row.idea ?? previous.idea, evidence: previous.evidence };
  return previous.review === SEEN ? { ...kept, review: SEEN, look: previous.look } : kept;
}

const nameRow = ({ key, ruleset }: Pick<CoverageRow, "key" | "ruleset">) => `${ruleset} ${key}`;

export function buildCoverage(atlas: readonly AtlasRow[], previous: readonly CoverageRow[]) {
  const ideas = new Map(atlas.flatMap(({ key, number, idea, editions }) => editions.map((ruleset) => [nameRow({ key, ruleset }), `${number} · ${idea}`] as const)));
  const before = new Map(previous.map((row) => [nameRow(row), row]));
  const spells = EDITIONS.flatMap((ruleset) => getAllSpells(ruleset).map((spell) => {
    const key = buildSpellKey(spell);
    const name = nameRow({ key, ruleset });
    return keepReview(describeSpell(ruleset, spell, ideas.get(name) ?? null, findSpellPresentation(ruleset, key), findSpatialProfile(ruleset, key)), before.get(name));
  })).sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : left.ruleset < right.ruleset ? -1 : 1));
  const current = new Set(spells.map(nameRow));
  const looks = listLooks(spells);
  const presented = new Set(looks.map(({ key }) => key));
  const repeats = findRepeats(looks);
  const keys = new Set(spells.map(({ key }) => key));
  return {
    summary: {
      rows: spells.length, keys: keys.size, ownKeys: presented.size, withoutOwn: keys.size - presented.size,
      states: Object.fromEntries(REVIEW_STATES.map((state) => [state, spells.filter(({ review }) => review === state).length])),
      twinKeys: repeats.twins.flat().length, alikePairs: repeats.alike.length,
      withoutProfile: spells.filter(({ shape }) => shape === null).map(nameRow),
      withoutIdea: spells.filter(({ idea }) => idea === null).map(nameRow),
      atlasOnly: [...ideas.keys()].filter((name) => !current.has(name)),
      changedAfterReview: spells.filter((row) => row.review === SEEN && row.look !== findCurrentHash(row)).map(nameRow),
    },
    ...repeats, spells,
  };
}
export type Coverage = ReturnType<typeof buildCoverage>;

function findCurrentHash({ ruleset, key }: CoverageRow): string | null {
  const shown = findSpellPresentation(ruleset, key);
  return shown && hashLook(shown);
}

function listLooks(rows: readonly CoverageRow[]): Look[] {
  const looks = rows.flatMap(({ key, ruleset }) => {
    const shown = findSpellPresentation(ruleset, key);
    return shown ? [{ key, shown, profile: findSpatialProfile(ruleset, key) }] : [];
  });
  return [...new Map(looks.map((look) => [`${look.key} ${hashLook(look.shown)}`, look])).values()];
}

export const readCoverage = (): Coverage | null => (existsSync(COVERAGE_FILE) ? JSON.parse(readFileSync(COVERAGE_FILE, "utf8")) : null);

const writeLines = (items: readonly unknown[]) => (items.length ? `[\n${items.map((item) => `    ${JSON.stringify(item)}`).join(",\n")}\n  ]` : "[]");
const writeCoverage = ({ summary, twins, alike, spells }: Coverage) =>
  `{\n  "summary": ${JSON.stringify(summary, null, 2).replaceAll("\n", "\n  ")},\n  "twins": ${writeLines(twins)},\n  "alike": ${writeLines(alike)},\n  "spells": ${writeLines(spells)}\n}\n`;

/// bunx tsx scripts/world3d/spell-coverage.ts [файл специфікації]. Без нього задуми лишаються ті, що вже у звіті.
function reportCoverage(atlasFile = ATLAS_FILE) {
  const atlas = existsSync(atlasFile) ? readAtlas(readFileSync(atlasFile, "utf8")) : [];
  const coverage = buildCoverage(atlas, readCoverage()?.spells ?? []);
  writeFileSync(COVERAGE_FILE, writeCoverage(coverage));
  console.log(JSON.stringify({ atlas: atlas.length, ...coverage.summary, twins: coverage.twins, alike: coverage.alike }, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) reportCoverage(process.argv[2]);
