import { Matrix4, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findGrip, HeroCarry } from "@/components/games/world3d/hero/tailored-carry";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { raiseHero, type Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
afterEach(() => vi.unstubAllGlobals());

const GEAR = { main: "sword", off: "shield" } as const;
/// Середина ручки на моделі щита: scripts/world3d/figures/heroes/cut_weapons.py, shield().
const HANDLE = new Vector3(-0.19, 0.017, -0.097);
const IN_FIST = 0.015;

describe.each(["human", "dwarf", "halfling", "gnome", "halfOrc"] as const)("щит у руці: %s", (species) => {
  const size = readSpecies(species).heightCm.usual / 180;

  it("верх щита вгорі, а ручка в кулаці: стійка, хода, біг", async () => {
    const walker = await raiseShield(species);
    for (const speed of [0, 1.5, 5]) {
      const held = Array.from({ length: 12 }, () => { walker.go([{ speed, seconds: 0.1 }]); return measureShield(walker, size); });
      expect(Math.min(...held.map(({ up }) => up)), `верх на швидкості ${speed}`).toBeGreaterThan(0.5);
      expect(Math.max(...held.map(({ gap }) => gap)), `кулак на швидкості ${speed}`).toBeLessThan(IN_FIST);
    }
  }, 60_000);

  it("блок підіймає щит перед грудьми, лицем до ворога", async () => {
    const walker = await raiseShield(species);
    const calm = measureShield(walker, size);
    walker.go([{ act: "block", seconds: 0.35 }]);
    const block = measureShield(walker, size);
    expect(block.up).toBeGreaterThan(0.6);
    expect(block.face).toBeGreaterThan(0.6);
    expect(block.height).toBeGreaterThan(calm.height);
  }, 60_000);
});

async function raiseShield(species: Parameters<typeof raiseHero>[1]): Promise<Walker> {
  const walker = await raiseHero({ outfit: "ranger", cloak: null, ...GEAR } as never, species);
  walker.go([{ pose: "armed", seconds: 2 }]);
  return walker;
}

/// up і face — наскільки верх щита дивиться вгору, а лице вперед (1 — точно); height і gap — у зрості 1,8 м.
function measureShield({ hero: { rig, motion } }: Walker, size: number) {
  const shield = new HeroCarry(rig, GEAR, size).placeModels("armed", motion.handsFacts).get("shield")!;
  const fist = new Vector3().setFromMatrixPosition(findGrip(rig, "l").premultiply(rig.readMatrix("hand_l", new Matrix4())));
  const [up, face] = [1, 2].map((axis) => new Vector3().setFromMatrixColumn(shield, axis).normalize());
  return { up: up.y, face: face.z, height: shield.elements[13] / size, gap: fist.distanceTo(HANDLE.clone().applyMatrix4(shield)) / size };
}
