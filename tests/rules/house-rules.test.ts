import { describe, expect, it } from "vitest";
import { findCreatureHitPointFloor, parseCampaignHouseRules, parsePersHouseRules, resolveHouseRules } from "@/rules/house-rules";
import { findOwnDarkvisionRange } from "@/rules/senses-and-resistances";

describe("house rules", () => {
  it("drops broken values and trims custom damage types", () => {
    expect(parsePersHouseRules({ attunementLimit: 21, magicSystem: "MANA", darkvisionRange: 301 })).toEqual({ attunementLimit: null, magicSystem: null, darkvisionRange: null, isAmmoAutoSpent: true });
    expect(parsePersHouseRules(null)).toEqual({ attunementLimit: null, magicSystem: null, darkvisionRange: null, isAmmoAutoSpent: true });
    expect(parsePersHouseRules({ attunementLimit: 0, magicSystem: "POINTS", darkvisionRange: 0 })).toEqual({ attunementLimit: null, magicSystem: "POINTS", darkvisionRange: 0, isAmmoAutoSpent: true });
    expect(parsePersHouseRules({ isAmmoAutoSpent: false }).isAmmoAutoSpent).toBe(false);
    expect(parsePersHouseRules({ isAmmoAutoSpent: "no" }).isAmmoAutoSpent).toBe(true);
    expect(parseCampaignHouseRules({ darkvisionRange: 60 })).not.toHaveProperty("darkvisionRange");
    const names = parseCampaignHouseRules({ damageTypes: [" Світло ", "Світло", "", 5, ...Array.from({ length: 10 }, (_, i) => `Тип ${i}`), "x".repeat(40)] }).damageTypes;
    expect(names[0]).toBe("Світло");
    expect(names).toHaveLength(8);
  });

  it("asks the GM to confirm player damage only when the campaign turned it on", () => {
    expect(parseCampaignHouseRules(null).isDamageConfirmedByGm).toBe(false);
    expect(parseCampaignHouseRules({ isDamageConfirmedByGm: "yes" }).isDamageConfirmedByGm).toBe(false);
    expect(parseCampaignHouseRules({ isDamageConfirmedByGm: true }).isDamageConfirmedByGm).toBe(true);
  });

  it("shows the attack tray and rolls damage by itself unless the campaign turned them off", () => {
    expect(parseCampaignHouseRules(null)).toMatchObject({ isAttackTrayShown: true, isDamageAutoRolled: true });
    expect(parseCampaignHouseRules({ isAttackTrayShown: false, isDamageAutoRolled: false })).toMatchObject({ isAttackTrayShown: false, isDamageAutoRolled: false });
  });

  it("moves tokens off the grid outside combat unless the campaign turned the grid on", () => {
    expect(parseCampaignHouseRules(null).isMoveGridOutsideCombat).toBe(false);
    expect(parseCampaignHouseRules({ isMoveGridOutsideCombat: "yes" }).isMoveGridOutsideCombat).toBe(false);
    expect(parseCampaignHouseRules({ isMoveGridOutsideCombat: true }).isMoveGridOutsideCombat).toBe(true);
  });

  it("rolls right after the tap and keeps the tray open unless the campaign changed that", () => {
    expect(parseCampaignHouseRules(null)).toMatchObject({ isRollInstant: true, isTrayClosedAfterRoll: false });
    expect(parseCampaignHouseRules({ isRollInstant: "no", isTrayClosedAfterRoll: "yes" })).toMatchObject({ isRollInstant: true, isTrayClosedAfterRoll: false });
    expect(parseCampaignHouseRules({ isRollInstant: false, isTrayClosedAfterRoll: true })).toMatchObject({ isRollInstant: false, isTrayClosedAfterRoll: true });
    expect(parseCampaignHouseRules(null).isCriticalTotalDoubled).toBe(false);
    expect(parseCampaignHouseRules({ isCriticalTotalDoubled: "yes" }).isCriticalTotalDoubled).toBe(false);
    expect(parseCampaignHouseRules({ isCriticalTotalDoubled: true }).isCriticalTotalDoubled).toBe(true);
  });

  it("lets the hero override the campaign and merges several campaigns", () => {
    const strict = { attunementLimit: 4, magicSystem: null, damageTypes: ["Світло"], isDamageConfirmedByGm: true };
    const generous = { attunementLimit: 6, magicSystem: "POINTS" as const, damageTypes: ["Хаос", "Світло"], isDamageConfirmedByGm: false };
    expect(resolveHouseRules({ attunementLimit: null, magicSystem: null }, [strict, generous])).toEqual({ attunementLimit: 6, magicSystem: "POINTS", damageTypes: ["Світло", "Хаос"] });
    expect(resolveHouseRules({ attunementLimit: 2, magicSystem: "SLOTS" }, [generous])).toMatchObject({ attunementLimit: 2, magicSystem: "SLOTS" });
    expect(resolveHouseRules({ attunementLimit: null, magicSystem: null }, [])).toEqual({ attunementLimit: null, magicSystem: "SLOTS", damageTypes: [] });
  });

  it("lets the hero replace or remove racial darkvision", () => {
    const drow = [{ darkvisionRange: 60 }, { darkvisionRange: 120 }];
    expect(findOwnDarkvisionRange(drow, null)).toBe(120);
    expect(findOwnDarkvisionRange(drow, 30)).toBe(30);
    expect(findOwnDarkvisionRange(drow, 0)).toBeNull();
    expect(findOwnDarkvisionRange([], 60)).toBe(60);
  });

  it("хіти істот падають до порогу смерті лише з увімкненим правилом", () => {
    expect(findCreatureHitPointFloor(parseCampaignHouseRules({}))).toBe(0);
    expect(findCreatureHitPointFloor(parseCampaignHouseRules({ deathHpThreshold: -30 }))).toBe(-30);
  });
});
