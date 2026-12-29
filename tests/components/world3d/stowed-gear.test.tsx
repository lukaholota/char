import { Line3, Matrix4, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroCarry } from "@/components/games/world3d/hero/tailored-carry";
import type { HeroGear } from "@/components/games/world3d/hero/look-from-recipe";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { raiseHero, type Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
afterEach(() => vi.unstubAllGlobals());

/// Кінці держаків на моделях: scripts/world3d/figures/heroes/cut_weapons.py, staff() і spear().
const ENDS = { staff: [-1.12, 0.84], spear: [-1.02, 1.1] } as const;
const LIMBS = ["l", "r"].flatMap((side) => [["upperarm", "lowerarm"], ["lowerarm", "hand"], ["thigh", "calf"], ["calf", "foot"]].map((pair) => pair.map((bone) => `${bone}_${side}`)));
const CAPE = [0, 1, 2, 3, 4].flatMap((chain) => [0, 1, 2, 3, 4].map((link) => `cape_${chain}_${link}`));
type Shaft = keyof typeof ENDS;

describe.each(["staff", "spear"] as const)("%s, поки руки зайняті", (main) => {
  it.each(["human", "dwarf", "halfOrc"] as const)("лежить навскіс через спину й не чіпає рук і ніг, що гребуть: %s", async (species) => {
    const walker = await raiseHero({ outfit: "ranger", cloak: null, main, off: null } as never, species);
    const size = readSpecies(species).heightCm.usual / 180;
    const seen = swim(walker, () => {
      const place = placeShaft(walker, { main, off: null }, size, false);
      return { spine: Math.abs(walker.hero.rig.findSpot("spine_03").clone().applyMatrix4(place.clone().invert()).x), gap: measureGap(walker, main, place) };
    });
    expect(Math.max(...seen.map(({ spine }) => spine))).toBeLessThan(0.05);
    expect(Math.min(...seen.map(({ gap }) => gap)) / size).toBeGreaterThan(0.06);
  }, 60_000);

  it.each([null, "bow", "shield"] as const)("лежить поверх плаща; у другій руці %s", async (off) => {
    const walker = await raiseHero({ outfit: "bard", main, off } as never, "human");
    const { rig } = walker.hero;
    const under = swim(walker, () => {
      const toShaft = placeShaft(walker, { main, off }, readSpecies("human").heightCm.usual / 180, true).invert();
      return CAPE.map((bone) => rig.findSpot(bone).clone().applyMatrix4(toShaft)).filter(({ x, y }) => Math.abs(x) < 0.1 && y > ENDS[main][0] && y < ENDS[main][1]).map(({ z }) => z);
    });
    expect(Math.min(...under.map((knots) => knots.length))).toBeGreaterThan(2);
    expect(Math.max(...under.flat())).toBeLessThan(0);
  }, 60_000);
});

function swim<Fact>(walker: Walker, measure: () => Fact): Fact[] {
  walker.go([{ way: "swim", speed: 0, seconds: 1.5 }]);
  return [0, 2.2].flatMap((speed) => {
    walker.go([{ way: "swim", speed, seconds: 1 }]);
    return Array.from({ length: 20 }, () => {
      walker.go([{ way: "swim", speed, seconds: 0.1 }]);
      return measure();
    });
  });
}

function placeShaft({ hero: { rig, motion } }: Walker, gear: HeroGear, size: number, hasCloak: boolean): Matrix4 {
  return new HeroCarry(rig, gear, size, hasCloak).placeModels("armed", { ...motion.handsFacts, stows: true }).get(gear.main!)!;
}

function measureGap({ hero: { rig } }: Walker, main: Shaft, place: Matrix4): number {
  const [low, high] = ENDS[main].map((y) => new Vector3(0, y, 0).applyMatrix4(place));
  const shaft = new Line3(low, high);
  return Math.min(...LIMBS.flatMap(([from, to]) => {
    const [a, b] = [rig.findSpot(from).clone(), rig.findSpot(to).clone()];
    return Array.from({ length: 9 }, (_, at) => {
      const spot = a.clone().lerp(b, at / 8);
      return shaft.closestPointToPoint(spot, true, new Vector3()).distanceTo(spot);
    });
  }));
}
