import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { addMagicItemLink } from "@/server/db/magic-items";
import { backgroundByName, classByName, raceByName } from "../helpers/seed-lookup";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { auth } from "@/lib/auth";
import { addArmor, addWeapon } from "@/server/db/equipment-actions";

const EMAIL = "pers-equipment@test.local";

beforeEach(resetUserData);
afterAll(disconnectDatabase);

async function createFighter(): Promise<number> {
  const [cls, race, background] = await Promise.all([classByName("FIGHTER_2014"), raceByName("HUMAN_2014"), backgroundByName("ACOLYTE")]);
  const user = await prisma.user.create({ data: { email: EMAIL, name: "Гравець" } });
  const pers = await prisma.pers.create({
    data: { userId: user.id, name: "Воїн", ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, level: 1, currentHp: 12, maxHp: 12, str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 },
  });
  vi.mocked(auth).mockResolvedValue({ user: { email: EMAIL } } as never);
  return pers.persId;
}

const findItem = (where: object) => prisma.magicItem.findFirstOrThrow({ where: { ruleset: "RULES_2014", ...where }, select: { magicItemId: true, name: true } });

describe("який рядок зʼявляється на листі разом із річчю", () => {
  it("зброя й обладунок з каталогу — володіння є, бонусів немає, не вдягнено", async () => {
    const persId = await createFighter();
    const [sword, mail] = await Promise.all([
      prisma.weapon.findUniqueOrThrow({ where: { name_ruleset: { name: "LONGSWORD", ruleset: "RULES_2014" } } }),
      prisma.armor.findUniqueOrThrow({ where: { name_ruleset: { name: "CHAIN_MAIL", ruleset: "RULES_2014" } } }),
    ]);
    await addWeapon(persId, sword.weaponId, { overrideName: "Довгий меч" });
    await addArmor(persId, mail.armorId, {});
    await expect(prisma.persWeapon.findFirstOrThrow({ where: { persId } })).resolves.toMatchObject({
      weaponId: sword.weaponId, overrideName: "Довгий меч", attackBonus: 0, customDamageBonus: 0, customDamageDice: null, customDamageAbility: null, isMagical: false, isProficient: true, isOffHand: false,
    });
    await expect(prisma.persArmor.findFirstOrThrow({ where: { persId } })).resolves.toMatchObject({
      armorId: mail.armorId, overrideName: null, overrideBaseAC: null, miscACBonus: 0, isProficient: true, equipped: false, abilityBonuses: mail.abilityBonuses, abilityBonusType: mail.abilityBonusType,
    });
  });

  it("поправки з діалогу доходять до рядка", async () => {
    const persId = await createFighter();
    const mail = await prisma.armor.findUniqueOrThrow({ where: { name_ruleset: { name: "CHAIN_MAIL", ruleset: "RULES_2014" } } });
    await addArmor(persId, mail.armorId, { overrideName: "Своя кольчуга", overrideBaseAC: 17, abilityBonuses: ["DEX", "DEX"], abilityBonusType: "MAX2", miscACBonus: 1, isProficient: false, equipped: true });
    await expect(prisma.persArmor.findFirstOrThrow({ where: { persId } })).resolves.toMatchObject({
      overrideName: "Своя кольчуга", overrideBaseAC: 17, abilityBonuses: ["DEX"], abilityBonusType: "MAX2", miscACBonus: 1, isProficient: false, equipped: true,
    });
  });

  it("друге зілля — той самий рядок, повний стос — новий; друга зброя — новий рядок зі своєю зброєю", async () => {
    const persId = await createFighter();
    const [potion, sword] = await Promise.all([findItem({ itemType: "POTION" }), findItem({ itemType: "WEAPON", baseWeaponId: null })]);
    await addMagicItemLink(persId, potion.magicItemId);
    await expect(addMagicItemLink(persId, potion.magicItemId)).resolves.toMatchObject({ quantity: 2, isEquipped: false, isAttuned: false, persWeaponId: null });
    await prisma.persMagicItem.updateMany({ where: { persId }, data: { quantity: 99 } });
    await expect(addMagicItemLink(persId, potion.magicItemId)).resolves.toMatchObject({ quantity: 1 });
    await addMagicItemLink(persId, sword.magicItemId);
    await addMagicItemLink(persId, sword.magicItemId);
    const weapons = await prisma.persWeapon.findMany({ where: { persId }, include: { weapon: true, magicItems: true } });
    expect(weapons.map(({ overrideName, isMagical, weapon, magicItems }) => ({ overrideName, isMagical, base: weapon.name, items: magicItems.length }))).toEqual(
      [1, 2].map(() => ({ overrideName: sword.name, isMagical: true, base: "CLUB", items: 1 })),
    );
  });
});
