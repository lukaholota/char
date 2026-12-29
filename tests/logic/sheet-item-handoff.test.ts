import { describe, expect, it } from "vitest";
import type { PersWithRelations } from "@/lib/actions/pers";
import { findArmorHandoff, findMagicItemHandoff, findWeaponHandoff } from "@/lib/logic/sheet-item-handoff";

const buildLink = (persMagicItemId: number, magicItem: object, more: object = {}) => ({ persMagicItemId, quantity: 1, isAttuned: false, isEquipped: false, persWeaponId: null, magicItem: { isMundane: false, baseArmorId: null, ...magicItem }, ...more });
const buildPers = (magicItems: object[], armors: object[] = []) => ({ magicItems, armors }) as unknown as PersWithRelations;
const weapon = (persWeaponId: number, name = "LONGSWORD") => ({ persWeaponId, weapon: { name } }) as never;
const armor = (persArmorId: number, overrideName: string | null, equipped = false) => ({ persArmorId, overrideName, equipped }) as never;

describe("що саме з листа можна передати", () => {
  it("предмет їде стосом і каже, чого новий власник не матиме", () => {
    const [plain, worn, tuned] = [{ quantity: 3 }, { isEquipped: true }, { isEquipped: true, isAttuned: true }].map((more) => findMagicItemHandoff(buildLink(5, {}, more) as never));
    expect(plain).toEqual({ item: { kind: "magic", id: 5 }, quantity: 3, note: null });
    expect([worn.note, tuned.note]).toEqual(["вдягнено", "налаштовано"]);
  });

  it("зброя: звичайна їде сама, хомбрю — своїм предметом, рядок чарівної веде до предмета, а кулак не їде", () => {
    const pers = buildPers([buildLink(5, { name: "Мій ніж", isMundane: true }, { persWeaponId: 2 }), buildLink(6, { name: "Полумʼяний меч" }, { persWeaponId: 3 })]);
    expect(findWeaponHandoff(pers, weapon(1))).toEqual({ item: { kind: "weapon", id: 1 }, quantity: 1, note: null });
    expect(findWeaponHandoff(pers, weapon(2))).toEqual({ item: { kind: "magic", id: 5 }, quantity: 1, note: null });
    expect(findWeaponHandoff(pers, weapon(3))).toEqual({ partOf: "Полумʼяний меч" });
    expect(findWeaponHandoff(pers, weapon(4, "UNARMED_STRIKE"))).toBeNull();
  });

  it("обладунок: однойменний рядок понад число чарівних — звичайний", () => {
    const rows = [armor(1, null, true), armor(2, "Мітриловий обладунок"), armor(3, "Мітриловий обладунок")];
    const pers = buildPers([buildLink(5, { name: "Мітриловий обладунок", baseArmorId: 9 }), buildLink(6, { name: "Плащ" })], rows);
    expect(rows.map((row) => findArmorHandoff(pers, row))).toEqual([
      { item: { kind: "armor", id: 1 }, quantity: 1, note: "вдягнено" },
      { partOf: "Мітриловий обладунок" },
      { item: { kind: "armor", id: 3 }, quantity: 1, note: null },
    ]);
  });
});
