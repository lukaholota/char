/**
 * KR31.13 — власний опис фічі на листі (рішення власника 2026-09-14): гравець накладає свій текст
 * на отриману фічу чи рису, механіки це не змінює, порожній текст повертає оригінал.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { auth } from "@/lib/auth";
import { removeFeatureFromSheet, returnFeatureToSheet, saveFeatureDescription, saveFeatureName } from "@/lib/actions/feature-descriptions";
import { levelUpCharacter } from "@/lib/actions/levelup";
import { getCharacterFeaturesGrouped, type CharacterFeatureItem } from "@/lib/actions/pers";
import { minimalLevelUpForm } from "../helpers/levelup-form";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

describe("KR31.13 — власний опис фічі", () => {
  it("фіча показує власний опис, порожній текст повертає оригінал", async () => {
    const { persId, featureId, originalDescription } = await createFighterWithSecondWind();

    expect(await saveFeatureDescription({ persId, target: { kind: "FEATURE", refId: featureId }, description: "  Мій другий подих  " }))
      .toEqual({ success: true, description: "Мій другий подих" });
    expect(await findFeature(persId, featureId)).toMatchObject({ description: "Мій другий подих", shortDescription: null, hasCustomDescription: true });

    expect(await saveFeatureDescription({ persId, target: { kind: "FEATURE", refId: featureId }, description: " " }))
      .toEqual({ success: true, description: null });
    expect(await findFeature(persId, featureId)).toMatchObject({ description: originalDescription, hasCustomDescription: false });
  });

  it("риса отримує власний опис за своїм featId, не зачіпаючи фічу з тим самим числом", async () => {
    const { persId } = await createFighterWithSecondWind();
    const tough = await prisma.feat.findFirstOrThrow({ where: { name: "TOUGH", ruleset: "RULES_2014" }, select: { featId: true } });
    await prisma.persFeat.create({ data: { persId, featId: tough.featId } });

    await saveFeatureDescription({ persId, target: { kind: "FEAT", refId: tough.featId }, description: "Мій міцний" });
    const grouped = await getCharacterFeaturesGrouped(persId);
    const featCard = grouped?.passive.find((item) => item.key === `FEAT:${tough.featId}`);
    expect(featCard).toMatchObject({ description: "Мій міцний", hasCustomDescription: true });
  });

  it("чужий персонаж і невідомий тип — відмова без запису", async () => {
    const { persId, featureId } = await createFighterWithSecondWind();
    await signIn("stranger");

    expect(await saveFeatureDescription({ persId, target: { kind: "FEATURE", refId: featureId }, description: "Злам" }))
      .toMatchObject({ success: false });
    expect(await saveFeatureDescription({ persId, target: { kind: "SPELL" as never, refId: featureId }, description: "Злам" }))
      .toMatchObject({ success: false });
    expect(await prisma.persFeatureDescription.count({ where: { persId } })).toBe(0);
  });
});

describe("назва й прибрання фічі з листа", () => {
  it("власна назва замінює оригінал, а порожня повертає його", async () => {
    const { persId, featureId } = await createFighterWithSecondWind();
    const target = { kind: "FEATURE" as const, refId: featureId };
    const original = (await findFeature(persId, featureId))!.name;

    expect(await saveFeatureName({ persId, target, name: "  Ковток   сили " })).toEqual({ success: true, name: "Ковток сили" });
    expect(await findFeature(persId, featureId)).toMatchObject({ name: "Ковток сили", originalName: original });

    expect(await saveFeatureName({ persId, target, name: "" })).toEqual({ success: true, name: null });
    expect(await findFeature(persId, featureId)).toMatchObject({ name: original });
    expect(await findFeature(persId, featureId)).not.toHaveProperty("originalName");
  });

  it("прибрана фіча зникає з листа й після підвищення рівня, лишаючись у списку для повернення", async () => {
    const { persId, featureId, classId } = await createFighterWithSecondWind();
    const target = { kind: "FEATURE" as const, refId: featureId };
    await saveFeatureName({ persId, target, name: "Ковток сили" });

    expect(await removeFeatureFromSheet({ persId, target, name: "Ковток сили" })).toEqual({ success: true });
    expect(await levelUpCharacter(persId, minimalLevelUpForm({ classId }))).not.toHaveProperty("error");
    const grouped = await getCharacterFeaturesGrouped(persId);
    expect(listFeatures(grouped).some((item) => item.featureId === featureId)).toBe(false);
    expect(listFeatures(grouped).some((item) => item.name === "Сплеск дій")).toBe(true);
    expect(grouped?.removed).toEqual([{ target, name: "Ковток сили" }]);

    expect(await returnFeatureToSheet({ persId, target })).toEqual({ success: true });
    expect(await findFeature(persId, featureId)).toMatchObject({ name: "Ковток сили" });
    expect((await getCharacterFeaturesGrouped(persId))?.removed).toEqual([]);
  });

  it("рису й чужого персонажа прибрати не можна", async () => {
    const { persId, featureId } = await createFighterWithSecondWind();
    expect(await removeFeatureFromSheet({ persId, target: { kind: "FEAT", refId: featureId }, name: "Міцний" })).toMatchObject({ success: false });
    await signIn("stranger");
    expect(await removeFeatureFromSheet({ persId, target: { kind: "FEATURE", refId: featureId }, name: "Злам" })).toMatchObject({ success: false });
    expect(await saveFeatureName({ persId, target: { kind: "FEATURE", refId: featureId }, name: "Злам" })).toMatchObject({ success: false });
    expect(await prisma.persFeatureDescription.count({ where: { persId } })).toBe(0);
  });
});

async function signIn(label: string) {
  const user = await prisma.user.create({ data: { email: `feature-description-${label}-${Math.random()}@holota.family`, name: label } });
  vi.mocked(auth).mockResolvedValue({ user: { email: user.email } } as never);
  return user;
}

async function createFighterWithSecondWind() {
  const user = await signIn("owner");
  const cls = await prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } });
  const [race, background, feature] = await Promise.all([
    prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } }),
    prisma.background.findFirstOrThrow({ where: { name: "SOLDIER", ruleset: "RULES_2014" } }),
    prisma.feature.findFirstOrThrow({ where: { engName: "Second Wind" }, select: { featureId: true, description: true } }),
  ]);
  const pers = await prisma.pers.create({
    data: {
      userId: user.id, name: "Воїн", ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId,
      level: 1, currentHp: 12, maxHp: 12, str: 15, dex: 13, con: 14, int: 10, wis: 10, cha: 8,
      features: { create: { featureId: feature.featureId } },
    },
  });
  return { persId: pers.persId, featureId: feature.featureId, classId: cls.classId, originalDescription: feature.description };
}

async function findFeature(persId: number, featureId: number): Promise<CharacterFeatureItem | undefined> {
  const grouped = await getCharacterFeaturesGrouped(persId);
  return listFeatures(grouped).find((item) => item.featureId === featureId);
}

function listFeatures(grouped: Awaited<ReturnType<typeof getCharacterFeaturesGrouped>>): CharacterFeatureItem[] {
  return grouped ? [...grouped.passive, ...grouped.actions, ...grouped.bonusActions, ...grouped.reactions] : [];
}
