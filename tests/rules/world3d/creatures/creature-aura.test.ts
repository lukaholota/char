import { describe, expect, it } from "vitest";
import { findCreatureAura } from "@/rules/world3d/creatures/creature-aura";
import creatures2014 from "@/lib/generated/creatures.json";
import creatures2024 from "@/lib/generated/creatures2024.json";

const liches = [...creatures2014, ...creatures2024].filter(({ nameEng }) => /lich/i.test(nameEng));

describe("аура епічного ворога", () => {
  it("її має кожен ліч з обох бестіаріїв", () => {
    expect(liches.length).toBeGreaterThan(5);
    liches.forEach(({ nameEng }) => expect(findCreatureAura(nameEng.toLowerCase().replaceAll(" ", "-")), nameEng).toBe("death"));
  });

  it("інші істоти її не мають", () => {
    expect(findCreatureAura("goblin")).toBeUndefined();
    expect(findCreatureAura("toString")).toBeUndefined();
    expect(findCreatureAura(null)).toBeUndefined();
  });
});
