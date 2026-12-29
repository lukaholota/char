import { DataArrayTexture } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { raiseHero } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

it.each([
  ["щит", { main: "mace", off: "shield" }], ["одна рука", { main: "mace", off: null }],
  ["посох", { main: "staff", off: null }], ["дві руки", { main: "greatsword", off: null }],
] as const)("час захисту відомий наперед і той самий, що в самому русі: %s", async (_, slots) => {
  const { hero } = await raiseHero(slots as never);
  const before = hero.rig.findSpot("hand_l").clone();
  const known = (["block", "dodge"] as const).map((act) => hero.motion.findContact(act));
  expect(hero.rig.findSpot("hand_l")).toEqual(before);
  expect(known).toEqual((["block", "dodge"] as const).map((act) => hero.motion.play(act)));
  expect(Math.min(...known)).toBeGreaterThan(0.1);
});

it("лежачий захищається своїм рухом", async () => {
  const walker = await raiseHero();
  const standing = walker.hero.motion.findContact("block");
  walker.go([{ prone: true, isInstant: true, seconds: 0.5 }]);
  const lying = (["block", "dodge"] as const).map((act) => walker.hero.motion.findContact(act));
  expect(lying[0]).not.toBeCloseTo(standing, 2);
  expect(lying).toEqual((["block", "dodge"] as const).map((act) => walker.hero.motion.play(act)));
});

/// Після кубиків наслідок має бути видно за секунду, тож замах на відстані не довший за 0,38 с.
it.each([
  ["порожні руки", { main: null, off: null }, "cast"], ["посох", { main: "staff", off: null }, "cast"], ["лук", { main: "bow", off: null }, "shoot"],
  ["арбалет", { main: "crossbow", off: null }, "shoot"], ["кинуте", { main: "dagger", off: null }, "throw"],
] as const)("дія на відстані доходить до дотику швидко й усе ж показує замах: %s", async (_, slots, act) => {
  const { hero } = await raiseHero(slots as never);
  const known = hero.motion.findContact(act);
  expect(hero.motion.play(act)).toBe(known);
  expect(known).toBeLessThanOrEqual(0.3801);
  expect(known).toBeGreaterThan(0.3);
});

it("удар зблизька грає замах цілим: у нього вміщується крок до цілі", async () => {
  const { hero } = await raiseHero({ main: "greatsword", off: null } as never);
  expect(hero.motion.findContact("slash")).toBeGreaterThan(0.5);
});
