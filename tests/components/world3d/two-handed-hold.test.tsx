import { Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findCarry, findGrip, HeroCarry } from "@/components/games/world3d/hero/tailored-carry";
import type { ActName } from "@/components/games/world3d/motion/hero-motion";
import { raiseHero, type Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
afterEach(() => vi.unstubAllGlobals());

/// Наскільки середина кулака може відійти від осі держака, у зрості 1,8 м.
const IN_FIST = 0.01;
/// Арбалет ліва рука підпирає знизу, тож там міряємо від осі ложа до кісточки середнього пальця.
const UNDER_STOCK = 0.04;
const STRIKES = { greatsword: "slash", spear: "slash", staff: "slash", crossbow: "shoot" } satisfies Record<string, ActName>;

describe.each(["human", "dwarf", "halfling"] as const)("дворучна зброя: %s", (species) => {
  it.each(Object.entries(STRIKES))("ліва рука не сходить із держака: %s", async (item, act) => {
    const gear = { main: item as keyof typeof STRIKES, off: null };
    const walker = await raiseHero({ outfit: "ranger", cloak: null, ...gear } as never, species);
    const size = walker.find("head").y / 1.6;
    const carry = new HeroCarry(walker.hero.rig, gear, size);
    walker.go([{ pose: "armed", seconds: 2 }]);
    const ready = measureHold(walker, carry, gear.main);
    walker.hero.play(act);
    const strike = Array.from({ length: 24 }, () => { walker.go([{ seconds: 0.05 }]); return measureHold(walker, carry, gear.main); });
    expect(Math.max(ready, ...strike)).toBeLessThan((item === "crossbow" ? UNDER_STOCK : IN_FIST) * size);
  }, 60_000);
});

it("долоня не лягає на руківʼя меча, коли за спиною щит: лікоть пройшов би крізь нього", () => {
  const rests = (off: "shield" | null) => findCarry({ main: "sword", off }, "rest", ["knight-cuirass"], 0).restsOnHilt;
  expect([rests(null), rests("shield")]).toEqual([true, false]);
});

function measureHold({ hero: { rig, motion } }: Walker, carry: HeroCarry, item: string): number {
  const shaft = carry.placeModels("armed", motion.handsFacts).get(item)!;
  const along = new Vector3().setFromMatrixColumn(shaft, 1).normalize();
  const hold = item === "crossbow" ? rig.findSpot("middle_01_l").clone() : new Vector3().setFromMatrixPosition(findGrip(rig, "l")).sub(rig.findRest("hand_l")).applyQuaternion(rig.findTurn("hand_l")).add(rig.findSpot("hand_l"));
  hold.sub(new Vector3().setFromMatrixPosition(shaft));
  return hold.addScaledVector(along, -hold.dot(along)).length();
}
