import { describe, expect, it } from "vitest";
import { findWeaponRollRange, parseAttackRange, parseSpellRange } from "@/rules/roll-range";

describe("дальність кидка", () => {
  it("ближня, довга, кинута й стрілецька зброя", () => {
    expect(findWeaponRollRange({ properties: [], isRanged: false }, null)).toEqual({ reachFeet: 5, normalFeet: null, longFeet: null });
    expect(findWeaponRollRange({ properties: ["REACH"], isRanged: false }, null)).toEqual({ reachFeet: 10, normalFeet: null, longFeet: null });
    expect(findWeaponRollRange({ properties: ["THROWN"], isRanged: false }, { normal: 20, long: 60 })).toEqual({ reachFeet: 5, normalFeet: 20, longFeet: 60 });
    expect(findWeaponRollRange({ properties: ["AMMUNITION"], isRanged: true }, { normal: 150, long: 600 })).toEqual({ reachFeet: null, normalFeet: 150, longFeet: 600 });
  });

  it("без зброї в каталозі чи без чисел дальність невідома", () => {
    expect(findWeaponRollRange(null, null)).toBeNull();
    expect(findWeaponRollRange({ properties: [], isRanged: true }, null)).toBeNull();
    expect(findWeaponRollRange(null, { normal: 30, long: null })).toEqual({ reachFeet: null, normalFeet: 30, longFeet: null });
  });

  it.each([
    ["Дотик", { reachFeet: 5, normalFeet: null, longFeet: null }],
    ["120 футів", { reachFeet: null, normalFeet: 120, longFeet: null }],
    ["1 миля", { reachFeet: null, normalFeet: 5280, longFeet: null }],
    ["На себе (радіус 5 футів)", { reachFeet: 5, normalFeet: null, longFeet: null }],
    ["На себе(15-футовий конус)", { reachFeet: 15, normalFeet: null, longFeet: null }],
    ["На себе", null],
    ["Поле зору", null],
    ["Особлива", null],
    ["", null],
    [undefined, null],
  ])("текст закляття «%s»", (text, range) => {
    expect(parseSpellRange(text)).toEqual(range);
  });

  it.each([
    ["Кидок ближньої атаки зброєю: +4, досяжність 5 фт., одна ціль. Влучання: 5 (1к6 + 2)", { reachFeet: 5, normalFeet: null, longFeet: null }],
    ["Короткий лук. Кидок дальньої атаки: +4, дистанція 80/320 фт. Влучання: 5", { reachFeet: null, normalFeet: 80, longFeet: 320 }],
    ["Кидок ближньої або дальньої атаки: +3, досяжність 5 фт. або дистанція 20/60 фт. Влучання: 4", { reachFeet: 5, normalFeet: 20, longFeet: 60 }],
    ["Кидок дальньої атаки: +5, досяжність 60 фт. Влучання: 9", { reachFeet: null, normalFeet: 60, longFeet: null }],
    ["Кидок дальньої атаки заклинанням: +7, дальність 120 фт. Влучання: 9", { reachFeet: null, normalFeet: 120, longFeet: null }],
    ["Кидок ближньої атаки: +4. Влучання: 5, і ціль відлітає; дистанція 30 фт", null],
    ["Гоблін ховається бонусною дією.", null],
  ])("текст атаки «%s»", (text, range) => {
    expect(parseAttackRange(text)).toEqual(range);
  });
});
