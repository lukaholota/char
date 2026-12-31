import { describe, expect, it } from "vitest";
import { ALL_IMPACT_LAYERS, findImpact, findImpactSound, readBlow, readLift, softenImpact, type ImpactFacts } from "@/rules/world3d/combat/impacts";

const facts = (over: Partial<ImpactFacts>): ImpactFacts => ({
  targetKey: "creature:1", attackerKey: "pers:2", outcome: "hit", isHurt: true, defense: null, damageType: "SLASHING",
  isCritical: false, isFollowUp: false, isDowning: false, isMelee: true, isOwn: false, attackerRank: 2, targetRank: 2, ...over,
});
const strike = (over: Partial<ImpactFacts>) => findImpact(facts(over))!;

describe("findImpact", () => {
  it.each([
    ["hit", {}],
    ["crit", { isCritical: true }],
    ["down", { isDowning: true }],
    ["block", { outcome: "miss", isHurt: false }],
    ["miss", { outcome: "miss", isHurt: false, isMelee: false }],
    ["miss", { outcome: "saved", isHurt: false, isMelee: false }],
    ["resisted", { outcome: "saved" }],
    ["resisted", { defense: "resistant" }],
    ["resisted", { defense: "immune" }],
    ["immune", { defense: "immune", isHurt: false }],
    ["vulnerable", { defense: "vulnerable" }],
    ["wound", { isFollowUp: true }],
  ] as const)("%s", (kind, over) => {
    expect(strike(over).kind).toBe(kind);
  });

  it("мовчить без вироку, на лікуванні й без шкоди", () => {
    expect(findImpact(facts({ outcome: null }))).toBeNull();
    expect(findImpact(facts({ outcome: "healed" }))).toBeNull();
    expect(findImpact(facts({ isHurt: false }))).toBeNull();
  });

  it("дробить важче за колоти, великий бʼє малого важче, критичний — ще важче", () => {
    expect(strike({ damageType: "BLUDGEONING" }).force).toBeGreaterThan(strike({ damageType: "PIERCING" }).force);
    expect(strike({ attackerRank: 4 }).force).toBeGreaterThan(strike({}).force);
    expect(strike({ attackerRank: 0, targetRank: 5 }).force).toBeCloseTo(0.85 * 0.6);
    expect(strike({ attackerRank: null, damageType: null }).force).toBe(0.8);
    expect(strike({ isCritical: true }).stopSeconds).toBeGreaterThan(strike({}).stopSeconds);
  });

  it("тримає паузу й відкид у межах, а промах не зупиняє нікого", () => {
    const huge = strike({ damageType: "BLUDGEONING", attackerRank: 5, targetRank: 0, isCritical: true });
    expect(huge.stopSeconds).toBeLessThanOrEqual(0.12);
    expect(huge.kickMeters).toBeLessThanOrEqual(0.2);
    expect(strike({ outcome: "miss", isHurt: false, isMelee: false })).toMatchObject({ stopSeconds: 0, kickMeters: 0, flash: 0, shake: 0 });
  });

  it("трясе лише на критичному, падінні, дуже важкому чи за участі свого героя", () => {
    expect(strike({}).shake).toBe(0);
    expect(strike({ isOwn: true }).shake).toBeGreaterThan(0);
    expect(strike({ isCritical: true }).shake).toBeGreaterThan(0);
    expect(strike({ isDowning: true }).shake).toBeGreaterThan(0);
    expect(strike({ attackerRank: 5 }).shake).toBeGreaterThan(0);
    expect(strike({ isOwn: true, outcome: "miss", isHurt: false }).shake).toBe(0);
  });

  it("нападник завмирає лише в ближньому бою й не на числі шкоди слідом", () => {
    expect(strike({}).attackerKey).toBe("pers:2");
    expect(strike({ isMelee: false }).attackerKey).toBeNull();
    expect(strike({ isFollowUp: true }).attackerKey).toBeNull();
  });
});

describe("findImpactSound", () => {
  it("бас — важким ударам, тихий глухий — шкоді слідом", () => {
    expect(findImpactSound(strike({ isCritical: true }))).toBe("heavy-thump");
    expect(findImpactSound(strike({ attackerRank: 5 }))).toBe("heavy-thump");
    expect(findImpactSound(strike({ isFollowUp: true }))).toBe("wound-thud");
    expect(findImpactSound(strike({}))).toBeNull();
    expect(findImpactSound(strike({ outcome: "miss", isHurt: false }))).toBeNull();
  });
});

describe("softenImpact", () => {
  const crit = strike({ isCritical: true });

  it("з усіма шарами лишає удар як є, без жодного — тихий", () => {
    expect(softenImpact(crit, ALL_IMPACT_LAYERS, false)).toEqual(crit);
    const off = { flash: false, sound: false, particles: false, reaction: false, hitStop: false, shake: false };
    expect(softenImpact(crit, off, false)).toMatchObject({ stopSeconds: 0, kickMeters: 0, flash: 0, shake: 0 });
  });

  it("reduced motion прибирає рух і паузу, спалах удвічі слабший", () => {
    expect(softenImpact(crit, ALL_IMPACT_LAYERS, true)).toMatchObject({ stopSeconds: 0, kickMeters: 0, flash: 0.5, shake: 0 });
  });
});

describe("readBlow", () => {
  it("завмерла на час паузи, потім повертається й кінчається", () => {
    expect(readBlow(0, 0.05)).toMatchObject({ isFrozen: true, flashShare: 1, kickShare: 1, isOver: false });
    expect(readBlow(0.02, 0.05).kickShare).toBe(0.75);
    expect(readBlow(0.15, 0.2)).toMatchObject({ isFrozen: true, flashShare: 0 });
    expect(readBlow(0.1, 0.05).isFrozen).toBe(false);
    expect(readBlow(0.1, 0.05).kickShare).toBeLessThan(1);
    expect(readBlow(0.4, 0.05)).toEqual({ isFrozen: false, flashShare: 0, kickShare: 0, isOver: true });
  });
});

describe("readLift", () => {
  it("raises the body smoothly, holds it and lets it fall by the end", () => {
    expect(readLift(0, 4)).toEqual({ share: 0, isOver: false });
    expect(readLift(0.45, 4).share).toBeGreaterThan(0.4);
    for (const at of [1, 1.8, 2.6, 3.4]) expect(readLift(at, 4).share).toBeGreaterThan(0.85);
    const [early, late] = [readLift(3.65, 4).share - readLift(3.75, 4).share, readLift(3.85, 4).share - readLift(3.95, 4).share];
    expect(late).toBeGreaterThan(early);
    expect(readLift(4, 4)).toEqual({ share: 0, isOver: true });
  });

  it("still leaves the ground when the lift is short", () => {
    expect(readLift(0.3, 0.6).share).toBeGreaterThan(0.8);
  });
});
