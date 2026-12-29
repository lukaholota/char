import { Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { findItem, listCorners, measureBehindShield, playDuel } from "./duel-bench";
import { raiseHero, type Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

const SWORD = { ...DEFAULT_APPEARANCE.slots, main: "sword", off: null } as const;
const SWORD_AND_SHIELD = { ...SWORD, off: "shield" } as const;
const BLADE = Array.from({ length: 87 }, (_, at) => at / 100);

describe("змах мечем у піднятий щит", () => {
  it.each([1.5, 2.12])("з %s м ні голова, ні ліва рука не доходять до щита цілі", async (gap) => {
    const deepest = { head: -Infinity, hand_l: -Infinity };
    await playDuel({ gear: SWORD, act: "slash", gap, foeActs: [{ act: "block", at: "contact", lead: 0.034 }], until: 0.02 }, (_since, attacker, target) => {
      for (const bone of ["head", "hand_l"] as const) deepest[bone] = Math.max(deepest[bone], measureBehindShield(findItem(target, "shield"), attacker.find(bone)) ?? -Infinity);
    });
    expect(deepest.head, "голова, м").toBeLessThan(-0.2);
    expect(deepest.hand_l, "ліва кисть, м").toBeLessThan(-0.05);
  });
});

describe("щит цілі, коли удар влучив", () => {
  it.each([1.5, 2.12])("з %s м меч минає відведений щит", async (gap) => {
    const pierced: number[] = [];
    await playDuel({ gear: SWORD, act: "slash", gap, foeActs: [{ act: "openShield", at: "contact" }, { act: "hurt", at: "hit" }], until: 0.2 }, (since, attacker, target) => {
      const place = findItem(attacker, "sword").matrixWorld;
      const depths = BLADE.map((along) => measureBehindShield(findItem(target, "shield"), new Vector3(0, along, 0).applyMatrix4(place)));
      if (depths.some((depth, at) => at > 0 && depth !== null && depths[at - 1] !== null && depth * depths[at - 1]! < 0)) pierced.push(since);
    });
    expect(pierced).toEqual([]);
  });

  it("ступні стоять, а щит сам вертається в стійку, хоч би удару й не було", async () => {
    const walker = await raiseHero(SWORD_AND_SHIELD, "human");
    walker.go([{ pose: "armed", seconds: 2 }]);
    const calm = readStance(walker);
    const contact = walker.hero.play("openShield");
    expect(contact).toBeCloseTo(0.18, 2);
    walker.go([{ seconds: contact }]);
    const open = readStance(walker);
    expect(open.face.angleTo(calm.face), "поворот щита, радіани").toBeGreaterThan(0.8);
    walker.go([{ seconds: 1.2 }]);
    const back = readStance(walker);
    expect(back.face.angleTo(calm.face)).toBeLessThan(0.1);
    expect(back.spot.distanceTo(calm.spot)).toBeLessThan(0.03);
    for (const { feet } of [open, back]) feet.forEach((foot, side) => expect(foot.distanceTo(calm.feet[side])).toBeLessThan(0.01));
  });
});

describe("униз сходами", () => {
  const stairsDown = (_x: number, _y: number, z: number) => -Math.min(9, Math.max(0, Math.floor((z - 0.6) / 0.3) + 1)) * 0.17;

  it.each([["human", "sword", "sword-sheath"], ["human", "rapier", "scabbard"], ["dwarf", "rapier", "scabbard"]] as const)("%s, %s: ні піхви, ні поділ плаща не тонуть у верхній сходинці", async (species, main, sheath) => {
    const walker = await raiseHero({ ...SWORD, main, cloak: "travel" }, species, stairsDown);
    const sunk = { sheath: 0, hem: 0 };
    const measureSunk = (spots: Vector3[]) => Math.max(...spots.map(({ x, y, z }) => stairsDown(x, y, z) - y));
    for (let frame = 0; frame < 100; frame += 1) {
      walker.go([{ speed: 1.4, yaw: 0, seconds: 1 / 61 }]);
      sunk.sheath = Math.max(sunk.sheath, measureSunk(listCorners(findItem(walker, sheath))));
      sunk.hem = Math.max(sunk.hem, measureSunk(listHem(walker)));
    }
    expect(sunk.sheath, "піхви, м").toBeLessThan(0.01);
    expect(sunk.hem, "поділ, м").toBeLessThan(0.05);
  });
});

function readStance(walker: Walker) {
  const { matrixWorld } = findItem(walker, "shield");
  return { face: new Vector3().setFromMatrixColumn(matrixWorld, 2), spot: new Vector3().setFromMatrixPosition(matrixWorld), feet: ["foot_l", "foot_r"].map((bone) => walker.find(bone)) };
}

/// Низ плаща — на ланку нижче за останню кістку ланцюжка.
const listHem = (walker: Walker) => [0, 1, 2, 3, 4].map((chain) => walker.find(`cape_${chain}_4`).multiplyScalar(2).sub(walker.find(`cape_${chain}_3`)));
