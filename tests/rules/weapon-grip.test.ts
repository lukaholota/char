import { describe, expect, it } from "vitest";
import { applyTwoHandedGrip, canHoldInOffHand, canHoldTwoHanded, findTwoHandedDamage, isHeldTwoHanded } from "@/rules/weapon-grip";

const LONGSWORD = { properties: ["VERSATILE"], versatileDamage: "1d10" };
const GREATSWORD = { properties: ["TWO_HANDED", "HEAVY"], versatileDamage: null };

describe("хват двома руками", () => {
  it("універсальна зброя бере шкоду з книги, своя формула її перекриває", () => {
    expect(findTwoHandedDamage({ weapon: LONGSWORD })).toBe("1d10");
    expect(findTwoHandedDamage({ weapon: LONGSWORD, twoHandedDamage: " 2к6+СИЛ " })).toBe("2к6+СИЛ");
    expect(findTwoHandedDamage({ weapon: { properties: ["VERSATILE"], versatileDamage: null } })).toBeNull();
  });

  it("дворучна чи звичайна зброя без своєї формули другого хвату не має", () => {
    expect(canHoldTwoHanded({ weapon: GREATSWORD })).toBe(false);
    expect(canHoldTwoHanded({ weapon: null, twoHandedDamage: "  " })).toBe(false);
    expect(canHoldTwoHanded({ weapon: null, twoHandedDamage: "1d12" })).toBe(true);
  });

  it("хват діє, лише коли увімкнений і можливий, і підміняє формулу шкоди", () => {
    expect(isHeldTwoHanded({ weapon: LONGSWORD, isTwoHanded: true })).toBe(true);
    expect(isHeldTwoHanded({ weapon: GREATSWORD, isTwoHanded: true })).toBe(false);
    expect(isHeldTwoHanded({ weapon: LONGSWORD, isTwoHanded: false })).toBe(false);
    expect(applyTwoHandedGrip({ weapon: LONGSWORD, isTwoHanded: true, customDamageDice: "1d8+СИЛ" }).customDamageDice).toBe("1d10");
    const oneHanded = { weapon: LONGSWORD, isTwoHanded: false, customDamageDice: "1d8" };
    expect(applyTwoHandedGrip(oneHanded)).toBe(oneHanded);
    const impossible = { weapon: GREATSWORD, isTwoHanded: true };
    expect(applyTwoHandedGrip(impossible)).toBe(impossible);
  });

  it("у другу руку не береться лише дворучна зброя", () => {
    expect(canHoldInOffHand({ weapon: LONGSWORD })).toBe(true);
    expect(canHoldInOffHand({ weapon: null })).toBe(true);
    expect(canHoldInOffHand({ weapon: GREATSWORD })).toBe(false);
  });
});
