import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { auth } from "@/lib/auth";
import { loadMetamagicChoice, saveMetamagicChoice } from "@/lib/actions/metamagic-choice";

let persId: number;
let optionIds: Record<string, number>;

beforeAll(async () => {
  await resetUserData();
  persId = await createSorcererAtThree();
});
afterAll(disconnectDatabase);

async function createSorcererAtThree() {
  const user = await prisma.user.create({ data: { email: "metamagic-choice@holota.family", name: "metamagic" } });
  vi.mocked(auth).mockResolvedValue({ user: { email: user.email } } as never);
  const cls = await prisma.class.findFirstOrThrow({ where: { name: "SORCERER_2014" } });
  const [race, background, subclass] = await Promise.all([
    prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } }),
    prisma.background.findFirstOrThrow({ where: { name: "ACOLYTE" as never, ruleset: "RULES_2014" } }),
    prisma.subclass.findFirstOrThrow({ where: { classId: cls.classId } }),
  ]);
  const links = await prisma.classChoiceOption.findMany({ where: { classId: cls.classId, choiceOption: { groupName: "Метамагія" } }, select: { choiceOptionId: true, choiceOption: { select: { optionNameEng: true } } } });
  optionIds = Object.fromEntries(links.map((link) => [link.choiceOption.optionNameEng, link.choiceOptionId]));
  const pers = await prisma.pers.create({
    data: {
      userId: user.id, name: "Чародійка", ruleset: "RULES_2014", classId: cls.classId, subclassId: subclass.subclassId,
      raceId: race.raceId, backgroundId: background.backgroundId, level: 3, currentHp: 20, maxHp: 20,
      str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 16,
    },
  });
  return pers.persId;
}

async function readMetamagic() {
  const pers = await prisma.pers.findUniqueOrThrow({
    where: { persId },
    select: { choiceOptions: { select: { optionNameEng: true } }, features: { select: { feature: { select: { engName: true } } } } },
  });
  return { options: pers.choiceOptions.map((option) => option.optionNameEng).sort(), featureCount: pers.features.length };
}

describe("метамагія з листа", () => {
  it("показує вибір і кількість за книгою", async () => {
    expect(await saveMetamagicChoice(persId, [optionIds["Quickened Spell"], optionIds["Twinned Spell"]])).toEqual({ ok: true, changed: true });
    const result = await loadMetamagicChoice(persId);
    if (!result.ok) throw new Error(result.error);
    expect(result.offer.bookCount).toBe(2);
    expect(result.offer.chosenIds.sort()).toEqual([optionIds["Quickened Spell"], optionIds["Twinned Spell"]].sort());
    expect(result.offer.options.length).toBeGreaterThan(4);
  });

  it("зберігає більше, ніж дає книга, і прибирає зняте разом із рисами", async () => {
    const wanted = ["Quickened Spell", "Careful Spell", "Distant Spell"].map((name) => optionIds[name]);
    expect(await saveMetamagicChoice(persId, wanted)).toEqual({ ok: true, changed: true });
    const after = await readMetamagic();
    expect(after.options).toEqual(["Careful Spell", "Distant Spell", "Quickened Spell"]);
    expect(after.featureCount).toBe(3);
    expect(await saveMetamagicChoice(persId, wanted)).toEqual({ ok: true, changed: false });
  });

  it("не дає чужу метамагію і чужого персонажа", async () => {
    expect(await saveMetamagicChoice(persId, [999999])).toEqual({ ok: false, error: "Такої метамагії немає у вашого класу" });
    const stranger = await prisma.user.create({ data: { email: "metamagic-stranger@holota.family", name: "stranger" } });
    vi.mocked(auth).mockResolvedValue({ user: { email: stranger.email } } as never);
    expect(await saveMetamagicChoice(persId, [])).toEqual({ ok: false, error: "Немає доступу до персонажа" });
  });
});
