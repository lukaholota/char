import { afterEach, describe, expect, it, vi } from "vitest";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE, showsHair, type HeroRecipe } from "@/rules/world3d/appearance";
import { suggestHeroRecipe } from "@/rules/world3d/heroes/recipe-from-sheet";
import { changeSpecies } from "@/rules/world3d/workshop/look-categories";
import { readFigure, Walker } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => {
  const { Texture } = await import("three");
  const sendTexture = async () => new Texture();
  return { ...(await load<object>()), loadClothLayers: sendTexture, readGrain: sendTexture, buildGrain: (texture: never) => texture, loadHeadShape: async () => ({}), loadHeadTone: async () => ({}), loadSkinMaps: async () => ({}) };
});
afterEach(() => vi.unstubAllGlobals());

const roll = (race: string): HeroRecipe => suggestHeroRecipe({ seed: 3, race, className: "MONK_2014" })!;

async function raise(recipe: HeroRecipe, floor: (x: number, y: number, z: number) => number) {
  vi.stubGlobal("fetch", readFigure);
  const look = buildLookFromRecipe(recipe);
  const hero = new TailoredHero({} as SharedUniforms, await new HeroKit("/world3d/figures", [3], true).load(listParts(look)), look, floor);
  hero.setDetail(3);
  return { hero, rig: hero.rig, walker: new Walker(hero, floor) };
}

const HOOVES = ["hind_hoof_l", "hind_hoof_r"] as const;

describe("кентавр", () => {
  it.each([["рівному", () => 0], ["схилі", (_x: number, _y: number, z: number) => z * 0.25]] as const)("на %s задні копита стоять на землі, а не в ній", async (_name, floor) => {
    const { rig, walker } = await raise(roll("CENTAUR_MPMM"), floor);
    walker.go([{ speed: 0, way: "walk", seconds: 1 }]);
    for (const hoof of HOOVES) {
      const { x, y, z } = rig.findSpot(hoof);
      expect(Math.abs(y - floor(x, y, z) - rig.findRest(hoof).y)).toBeLessThan(0.05);
    }
    expect(rig.findSpot("hind_hoof_l").distanceTo(rig.findSpot("pelvis"))).toBeGreaterThan(0.8);
  }, 60_000);

  it("на місці передні копита стоять рівно, хай яка людська стійка", async () => {
    const drifts: number[] = [];
    for (const race of ["CENTAUR_MPMM", "HUMAN_2014"]) {
      const { hero, rig, walker } = await raise(roll(race), () => 0);
      for (const stance of ["heavy", "handOnHip", "nimble"] as const) {
        hero.motion.hold({ stance, holds: { l: false, r: false } });
        walker.go([{ speed: 0, way: "walk", seconds: 2 }]);
        drifts.push(Math.max(...["foot_l", "foot_r"].map((foot) => Math.hypot(rig.findSpot(foot).x - rig.findRest(foot).x, rig.findSpot(foot).z - rig.findRest(foot).z))));
      }
    }
    expect(Math.max(...drifts.slice(0, 3))).toBeLessThan(0.02);
    expect(Math.min(...drifts.slice(3))).toBeGreaterThan(0.04);
  }, 60_000);

  it("на ходу задні копита ступають нарізно й не йдуть під землю", async () => {
    const { rig, walker } = await raise(roll("CENTAUR_MPMM"), () => 0);
    const gaps: number[] = [];
    for (let step = 0; step < 45; step += 1) {
      walker.go([{ speed: 1.4, way: "walk", seconds: 1 / 30 }]);
      const [left, right] = HOOVES.map((hoof) => rig.findSpot(hoof));
      gaps.push(left.distanceTo(right));
      for (const hoof of HOOVES) expect(rig.findSpot(hoof).y).toBeGreaterThan(rig.findRest(hoof).y - 0.03);
    }
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.1);
  }, 60_000);
});

describe("друга пара рук три-кріна", () => {
  it("у спокої тримається дзеркально й не перестрибує між позами", async () => {
    const { hero, rig, walker } = await raise(roll("THRI_KREEN_SPELLJAMMER"), () => 0);
    const findElbow = (side: "l" | "r") => rig.findSpot(`limb_fore_${side}`).clone().sub(rig.findSpot("spine_02")).applyQuaternion(rig.findTurn("spine_02").clone().invert());
    const jumps: number[] = [], gaps: number[] = [];
    for (const stance of ["handOnHip", "study", "clasp"] as const) {
      hero.motion.hold({ stance, holds: { l: false, r: false } });
      walker.go([{ speed: 0, way: "walk", seconds: 3 }]);
      let last = findElbow("l");
      let jumped = 0;
      for (let second = 0; second < 12; second += 1) {
        walker.go([{ speed: 0, way: "walk", seconds: 1 }]);
        const [left, right] = [findElbow("l"), findElbow("r")];
        if (left.distanceTo(last) > 0.06) jumped += 1;
        gaps.push(left.distanceTo(right.setX(-right.x)));
        last = left;
      }
      jumps.push(jumped);
    }
    expect(Math.max(...jumps)).toBeLessThanOrEqual(1);
    expect(Math.max(...gaps)).toBeLessThan(0.08);
  }, 60_000);

  it("ворушиться в стійці й лишається при тілі на бігу", async () => {
    const { rig, walker } = await raise(roll("THRI_KREEN_SPELLJAMMER"), () => 0);
    const turns = [0, 1].map(() => { walker.go([{ speed: 0, way: "walk", seconds: 0.7 }]); return rig.findTurn("limb_fore_l").clone(); });
    expect(turns[0].angleTo(turns[1])).toBeGreaterThan(0.005);
    const rest = rig.findRest("limb_fore_l").distanceTo(rig.findRest("spine_02"));
    walker.go([{ speed: 3.1, way: "walk", seconds: 1 }]);
    for (const side of ["l", "r"]) expect(rig.findSpot(`limb_fore_${side}`).distanceTo(rig.findSpot("spine_02")) / rest).toBeCloseTo(1, 0);
  }, 60_000);
  it("на кремезному тілі плечі виходять на поверхню разом з одягом, а рука не гнеться кліткою тіла", async () => {
    const dress = (femininity: number, build: Partial<HeroRecipe["body"]["build"]>) => {
      const recipe = suggestHeroRecipe({ seed: 3, race: "THRI_KREEN_SPELLJAMMER", className: "MONK_2014", femininity })!;
      return raise({ ...recipe, body: { ...recipe.body, build: { ...recipe.body.build, ...build } } }, () => 0);
    };
    const findBone = ({ rig }: Awaited<ReturnType<typeof raise>>, side: "l" | "r") => rig.findRest(`limb_fore_${side}`).clone().sub(rig.findRest(`limb_upper_${side}`));
    for (const [femininity, build] of [[0, { muscle: 2.5, weight: 2.5 }], [1, { muscle: 2.5, weight: 2.5, bust: 2.5 }]] as const) {
      const [plain, heavy] = [await dress(femininity, {}), await dress(femininity, build)];
      for (const side of ["l", "r"] as const) {
        const findShoulder = ({ rig }: typeof heavy) => rig.findRest(`limb_upper_${side}`).z - rig.findRest("spine_02").z;
        expect(findShoulder(heavy) - findShoulder(plain)).toBeGreaterThan(0.2);
        expect(findBone(heavy, side).distanceTo(findBone(plain, side))).toBeLessThan(0.02);
      }
    }
  }, 60_000);
});

it("автогном не показує вибраної раніше зачіски, але памʼятає її для іншої раси", () => {
  const hairy = { ...DEFAULT_APPEARANCE, parts: { ...DEFAULT_APPEARANCE.parts, hair: "quiff" as const, beard: "full" as const } };
  const metal = changeSpecies(hairy, "autognome");
  expect(showsHair(metal)).toBe(false);
  expect(Object.keys(buildLookFromRecipe(metal).strands ?? {})).toEqual([]);
  expect(changeSpecies(metal, "human").parts).toMatchObject({ hair: "quiff", beard: "full" });
});
