import { describe, expect, it } from "vitest";
import type { EffectPresentation } from "@/rules/world3d/spells/effect-steps";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import { buildCoverage, describeSpell, findProblems, findRepeats, hashLook, keepReview, listDifferences, readAtlas, readCoverage, REVIEW_STATES, type CoverageRow } from "../../../../scripts/world3d/spell-coverage";

const UPDATE = "онови звіт: bunx tsx scripts/world3d/spell-coverage.ts";
const coverage = buildCoverage([], []);
const report = readCoverage()!.spells;
const nameRow = ({ key, ruleset }: CoverageRow) => `${ruleset} ${key}`;
const show = (key: string) => ({ key, shown: findSpellPresentation("RULES_2014", key)!, profile: findSpatialProfile("RULES_2014", key) });
/// Власний зразок: настроювання справжньої кулі не має ламати перевірку скрипта.
const BURST: EffectPresentation = {
  recipe: "projectile", windupMs: 300, lightShare: 0.45,
  palette: { core: "#fff3c4", body: "#ff8a1f", edge: "#d63a00", dark: "#2b1a12" },
  steps: [
    { kind: "flight", from: "flight", at: 0, path: "straight", head: "flame", width: 0.1, tailMs: 300, metersPerSecond: 20, minMs: 300, maxMs: 900, gapMs: 0 },
    { kind: "sparks", from: "impact", at: 0, lasts: 900, place: "center", form: "ball", amount: 170, speed: 5, pull: 2, size: 0.03, tint: "body" },
    { kind: "wash", from: "impact", at: 60, lasts: 6500, place: "center", look: "scorch", meters: null },
    { kind: "flash", from: "impact", at: 0, lasts: 300, place: "center", strength: 2, meters: 6 },
  ],
  sounds: [{ name: "fire-launch", from: "flight", at: 0, gain: 0.6, place: "source" }, { name: "fire-burst", from: "impact", at: 0, gain: 1, place: "center" }],
};
const fireball = { ...show("fireball"), shown: BURST };
const rewrite = (shown: EffectPresentation, from: string, to: string): EffectPresentation => JSON.parse(JSON.stringify(shown).replaceAll(from, to));

describe("повнота заклинань", () => {
  it("кожен запис обох каталогів має просторовий профіль", () => expect(coverage.summary.withoutProfile).toEqual([]));

  it("кожне заклинання має власну постановку", () => expect(coverage.summary.withoutOwn).toBe(0));

  it("кожна власна постановка проходить автоматичні перевірки", () => {
    expect(coverage.spells.filter(({ review }) => review === "реалізовано").map((row) => `${nameRow(row)}: ${row.tests}`)).toEqual([]);
  });

  it("звіт має рядок на кожен запис каталогу, без зайвих, і кожен зі своїм задумом", () => {
    expect(report.map(nameRow).sort(), UPDATE).toEqual(coverage.spells.map(nameRow).sort());
    expect(report.filter(({ idea }) => !idea).map(nameRow), "допиши рядок в атлас специфікації").toEqual([]);
  });

  it("звіт не обіцяє більше, ніж є в коді", () => {
    const current = new Map(coverage.spells.map((row) => [nameRow(row), row]));
    const rank = ({ review }: CoverageRow) => REVIEW_STATES.indexOf(review);
    expect(report.filter((row) => rank(row) < 0)).toEqual([]);
    expect(report.filter((row) => rank(row) > rank(current.get(nameRow(row))!) + (row.review === "переглянуто в русі" ? 1 : 0)).map(nameRow), UPDATE).toEqual([]);
    expect(report.filter(({ review, evidence }) => review === "переглянуто в русі" && !evidence.length).map(nameRow), "перегляд без доказу").toEqual([]);
  });
});

describe("автоматичні перевірки постановки", () => {
  it.each([
    ["немає просторового профілю", fireball.shown, null],
    ["заповнює зону, якої немає в правилі", fireball.shown, show("magic-missile").profile],
    ["немає звуку: fire-brust", rewrite(fireball.shown, "fire-burst", "fire-brust"), fireball.profile],
    ["немає кроку: wosh", rewrite(fireball.shown, '"wash"', '"wosh"'), fireball.profile],
    ["жодного звуку", { ...fireball.shown, sounds: [] }, fireball.profile],
    ["не має кінця", rewrite(fireball.shown, '"lasts":900', '"lasts":0'), fireball.profile],
    ["немає легкого варіанта", { ...fireball.shown, lightShare: 1 }, fireball.profile],
    ["зі зменшеним рухом нічого не видно", { ...fireball.shown, steps: fireball.shown.steps.filter(({ kind }) => kind === "sparks" || kind === "flash") }, fireball.profile],
  ])("%s", (problem, shown, profile) => {
    expect(findProblems(fireball.shown, fireball.profile)).toEqual([]);
    expect(findProblems(shown, profile)).toContain(problem);
  });

  it("кристали без радіуса заповнюють зону, з власним радіусом — ні", () => {
    const pointed = show("magic-missile").profile;
    const cone = show("cone-of-cold").shown;
    const zone = cone.steps.filter(({ kind }) => kind === "crystals");
    const underTarget = zone.map((step) => ({ ...step, meters: 0.5 }) as (typeof zone)[number]);
    expect(zone.length).toBeGreaterThan(0);
    expect(findProblems({ ...cone, steps: zone }, pointed)).toContain("заповнює зону, якої немає в правилі");
    expect(findProblems({ ...cone, steps: underTarget }, pointed)).toEqual([]);
  });
});

describe("пошук двійників", () => {
  it("інша барва, порядок кроків і порядок полів не роблять постановку власною", () => {
    const { shown } = fireball;
    const recolored = rewrite(rewrite(shown, '"tint":"body"', '"tint":"core"'), shown.palette.body, "#00ff00");
    const reordered = { ...recolored, steps: [...recolored.steps].reverse().map((step) => Object.fromEntries(Object.entries(step).reverse())) } as unknown as EffectPresentation;
    expect(hashLook(reordered)).toBe(hashLook(shown));
    expect(findRepeats([fireball, { ...fireball, key: "copy", shown: reordered }])).toEqual({ twins: [["copy", "fireball"]], alike: [] });
  });

  it("одного звуку чи дрібної зміни чисел у межах роду замало", () => {
    const louder = rewrite(fireball.shown, "fire-burst", "thunder-hit");
    const wider = rewrite(fireball.shown, '"amount":170', '"amount":150');
    const find = (shown: EffectPresentation) => findRepeats([fireball, { ...fireball, key: "copy", shown }]).alike;
    expect(find(louder)).toEqual(["fireball / copy: звуковий ритм"]);
    expect(find(wider)).toEqual(["fireball / copy: лише числа"]);
    expect(find({ ...louder, windupMs: 600 })).toEqual([]);
  });

  it("еталони різняться всіма рисами, а редакції одного закляття не порівнюються", () => {
    expect(listDifferences(show("fireball"), show("magic-missile"))).toEqual(["форма", "виникнення", "траєкторія", "згасання", "звуковий ритм"]);
    expect(findRepeats([fireball, { ...fireball }])).toEqual({ twins: [], alike: [] });
  });
});

describe("стан рядка", () => {
  const spell = { engName: "Fireball", source: "PHB", castingTime: "1 дія" };
  const describeFireball = (shown: EffectPresentation | null) => describeSpell("RULES_2014", spell, null, shown, fireball.profile);
  const row = describeFireball(fireball.shown);

  it("скрипт сам доходить лише до автоматичної перевірки", () => {
    expect(describeFireball(null)).toMatchObject({ key: "fireball", review: "задум", recipe: null, tests: null });
    expect(describeFireball(rewrite(fireball.shown, "fire-burst", "fire-brust")).review).toBe("реалізовано");
    expect(row).toMatchObject({ review: "перевірено автоматично", recipe: "projectile", low: "частинок 170 → 77", reduced: "flight wash" });
    expect(coverage.summary.states["переглянуто в русі"]).toBe(0);
  });

  it("не затирає перегляд, доказ і відбиток, який бачив рецензент", () => {
    const seen: CoverageRow = { ...row, idea: "147 · задум", review: "переглянуто в русі", evidence: ["кадр.webm"], look: "побачене" };
    expect(keepReview(row, seen)).toEqual(seen);
    const kept = buildCoverage([], [seen]);
    expect(kept.spells.find(({ key, ruleset }) => key === "fireball" && ruleset === "RULES_2014")).toMatchObject({ review: "переглянуто в русі", evidence: ["кадр.webm"], idea: "147 · задум" });
    expect(kept.summary.changedAfterReview).toEqual(["RULES_2014 fireball"]);
  });

  it("звичайний рядок оновлюється, а задум і нотатки лишаються", () => {
    expect(keepReview(row, { ...describeFireball(null), idea: "147 · задум", evidence: ["нотатка"] })).toEqual({ ...row, idea: "147 · задум", evidence: ["нотатка"] });
  });
});

it("атлас читається лише з розділу 22", () => {
  const text = "## 14 · Постановка\n| 001 | alien | Чуже | 2014 | Ні |\n## 22 · Атлас\n| № | Ключ |\n|---|---|\n| 001 | wish | Бажання | Обидві | Зоря |\n| 002 | sleep | Сон | 2024 | Пил |\n";
  expect(readAtlas(text)).toEqual([
    { number: "001", key: "wish", editions: ["RULES_2014", "RULES_2024"], idea: "Зоря" },
    { number: "002", key: "sleep", editions: ["RULES_2024"], idea: "Пил" },
  ]);
});
