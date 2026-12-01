import { describe, expect, it } from "vitest";
import { AMMO_COUNT_MAX, applyAmmoChange, buildAmmoPoolKey, findAmmoCount, findInventoryAmmoCount, findPersWeaponAmmoKind, findWeaponAmmoKind, isAmmoKind } from "@/rules/ammunition";

describe("ammunition", () => {
  it("finds the ammo a weapon shoots only when it has the Ammunition property", () => {
    expect(findWeaponAmmoKind({ name: "LONGBOW", properties: ["AMMUNITION", "HEAVY"] })).toBe("ARROW");
    expect(findWeaponAmmoKind({ name: "HAND_CROSSBOW", properties: ["AMMUNITION"] })).toBe("BOLT");
    expect(findWeaponAmmoKind({ name: "SLING", properties: ["AMMUNITION"] })).toBe("SLING_BULLET");
    expect(findWeaponAmmoKind({ name: "PISTOL", properties: ["AMMUNITION"] })).toBe("FIREARM_BULLET");
    expect(findWeaponAmmoKind({ name: "LASER_RIFLE", properties: ["AMMUNITION"] })).toBe("ENERGY_CELL");
    expect(findWeaponAmmoKind({ name: "HOMEBREW", properties: ["AMMUNITION"] })).toBe("AMMUNITION");
    expect(findWeaponAmmoKind({ name: "DAGGER", properties: ["THROWN"] })).toBeNull();
    expect(findWeaponAmmoKind(null)).toBeNull();
  });

  it("reads the starting count from inventory lines", () => {
    expect(findInventoryAmmoCount("Сагайдак x1\nСтріли x20", "ARROW")).toBe(20);
    expect(findInventoryAmmoCount("Арбалетний болт x20\n10 болтів", "BOLT")).toBe(30);
    expect(findInventoryAmmoCount("Кулі для пращі ×15\nКулі x8", "SLING_BULLET")).toBe(15);
    expect(findInventoryAmmoCount("Кулі для пращі ×15\nКулі x8", "FIREARM_BULLET")).toBe(8);
    expect(findInventoryAmmoCount("Плащ стрільця x1\nСтрілець", "ARROW")).toBeNull();
    expect(findInventoryAmmoCount("Стріли", "ARROW")).toBeNull();
    expect(findInventoryAmmoCount(null, "NEEDLE")).toBeNull();
  });

  it("prefers the stored pool over the inventory text, including a spent-out zero", () => {
    const pools = [{ poolKey: buildAmmoPoolKey("ARROW"), usesRemaining: 0 }];
    expect(findAmmoCount(pools, "Стріли x20", "ARROW")).toBe(0);
    expect(findAmmoCount([], "Стріли x20", "ARROW")).toBe(20);
    expect(findAmmoCount([], "", "ARROW")).toBeNull();
  });

  it("steps and sets the count inside its bounds", () => {
    expect(applyAmmoChange(5, "step", -1)).toBe(4);
    expect(applyAmmoChange(0, "step", -1)).toBe(0);
    expect(applyAmmoChange(null, "step", 3)).toBe(3);
    expect(applyAmmoChange(7, "set", 12.8)).toBe(12);
    expect(applyAmmoChange(7, "set", 1e9)).toBe(AMMO_COUNT_MAX);
    expect(applyAmmoChange(7, "set", Number.NaN)).toBe(0);
  });

  it("accepts only known ammo kinds", () => {
    expect(isAmmoKind("BOLT")).toBe(true);
    expect(isAmmoKind("toString")).toBe(false);
    expect(isAmmoKind(3)).toBe(false);
  });
});

describe("боєприпаси рядка зброї", () => {
  const longbow = { name: "LONGBOW", properties: ["AMMUNITION"] };
  const custom = { name: "CLUB", properties: [] };

  it("своя зброя називає боєприпаси сама, «без боєприпасів» вимикає лічильник, інакше — як у книзі", () => {
    expect(findPersWeaponAmmoKind({ ammoKind: "BOLT", weapon: custom })).toBe("BOLT");
    expect(findPersWeaponAmmoKind({ ammoKind: "NONE", weapon: longbow })).toBeNull();
    expect(findPersWeaponAmmoKind({ ammoKind: null, weapon: longbow })).toBe("ARROW");
    expect(findPersWeaponAmmoKind({ ammoKind: "JUNK", weapon: custom })).toBeNull();
  });
});
