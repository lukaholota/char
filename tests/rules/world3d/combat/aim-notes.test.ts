import { describe, expect, it } from "vitest";
import { describeAim, type AimAsk } from "@/rules/world3d/combat/aim-notes";
import { toMm } from "@/rules/world3d/units";

const SWORD = { reachFeet: 5, normalFeet: null, longFeet: null };
const DAGGER = { reachFeet: 5, normalFeet: 20, longFeet: 60 };
const ask = (feet: number, change: Partial<AimAsk> = {}, line: Partial<AimAsk["line"]> = {}) =>
  describeAim({ ruleset: "RULES_2014", kind: "attack", isDexteritySave: false, range: DAGGER, attacker: [], target: [], isFoeAdjacent: false, ...change, line: { gapMm: toMm(feet), riseMm: 0, cover: "none", isSeen: true, isBehindMerlon: false, isBehindGlass: false, ...line } });

describe("підказки до удару", () => {
  it("дальність: рукою, кидком, далеко, задалеко й невідома", () => {
    expect([5, 20, 45, 65].map((feet) => ask(feet).reach)).toEqual(["melee", "ranged", "long", "beyond"]);
    expect(ask(10, { range: SWORD }).reach).toBe("beyond");
    expect(ask(300, { range: null }).reach).toBe("unknown");
    expect(ask(45).disadvantages).toEqual(["далі за звичайну дальність"]);
  });

  it("ворог поруч заважає стріляти, але не бити рукою", () => {
    expect(ask(20, { isFoeAdjacent: true }).disadvantages).toHaveLength(1);
    expect(ask(5, { isFoeAdjacent: true }).disadvantages).toEqual([]);
  });

  it("повалену ціль легше бити зблизька й важче здалеку", () => {
    expect(ask(5, { target: ["prone"] })).toMatchObject({ advantages: ["ціль повалена, до неї крок"], disadvantages: [] });
    expect(ask(20, { target: ["prone"] })).toMatchObject({ advantages: [], disadvantages: ["ціль повалена, до неї далеко"] });
  });

  it("стани нападника й цілі", () => {
    expect(ask(5, { attacker: ["poisoned", "invisible"], target: ["restrained", "blessed"] })).toMatchObject({ advantages: ["ціль скована", "нападника не видно"], disadvantages: ["нападник отруєний"] });
    expect(ask(5, { target: ["invisible"] }).disadvantages).toEqual(["цілі не видно"]);
    expect(ask(5, { attacker: ["charmed"] }).warnings).toHaveLength(1);
  });

  it("схоплений бʼє гірше лише за правилами 2024", () => {
    expect(ask(5, { attacker: ["grappled"] }).disadvantages).toEqual([]);
    expect(ask(5, { attacker: ["grappled"], ruleset: "RULES_2024" }).disadvantages).toHaveLength(1);
  });

  it("влучання по непритомному критичне лише зблизька", () => {
    expect(ask(5, { target: ["unconscious"] }).warnings).toEqual(["влучання зблизька критичне — подвойте кубики шкоди"]);
    expect(ask(20, { target: ["unconscious"] }).warnings).toEqual([]);
  });

  it("укриття додає до КБ і до ряткидка Спритності, але не до інших", () => {
    expect(ask(20, {}, { cover: "half" }).coverBonus).toBe(2);
    expect(ask(20, { kind: "save", isDexteritySave: true }, { cover: "threeQuarters" }).coverBonus).toBe(5);
    expect(ask(20, { kind: "save" }, { cover: "half" }).coverBonus).toBe(0);
    expect(ask(20, { kind: "other", target: ["restrained"] }, { cover: "half", isSeen: false })).toMatchObject({ coverBonus: 0, advantages: [], warnings: ["цілі не видно"] });
    expect(ask(20, {}, { cover: "total", isSeen: false })).toMatchObject({ disadvantages: ["цілі не видно"], warnings: ["повне укриття — прямо не поцілити"] });
    expect(ask(20, {}, { cover: "total", isBehindGlass: true })).toMatchObject({ disadvantages: [], warnings: ["ціль видно, але між вами зачинене вікно чи прозора стіна — прямо не поцілити"] });
    expect(ask(20, {}, { cover: "total", isSeen: false, isBehindGlass: true })).toMatchObject({ warnings: ["повне укриття — прямо не поцілити"] });
    expect(ask(20, {}, { cover: "total", isSeen: false, isBehindMerlon: true })).toMatchObject({ disadvantages: [], warnings: ["зубець закриває ціль — ступіть до проміжку"] });
  });
});
