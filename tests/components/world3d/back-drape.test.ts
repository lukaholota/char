import { Matrix4 } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Cage, CageLinks, linkChest } from "@/components/games/world3d/hero/cage";
import { measureTorso } from "@/components/games/world3d/hero/compile-hero";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { shapeBody } from "@/components/games/world3d/hero/shape-body";
import { buildWear } from "@/components/games/world3d/hero/tailored-parts";
import { DEFAULT_APPEARANCE, listWear, type HeroRecipe } from "@/rules/world3d/appearance";
import { findButtShare } from "@/rules/world3d/hero-build";
import { loadMannequins, loadWear, readPublic } from "./bare-skin";

/// Ряд — частка зросту, тож повний і звичайний герой порівнюються на тих самих місцях.
const ROW = 0.02;
const ARMS = /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/;

type Outfit = { torso: string; legs: string; feet: string };
const outfit = (torso: string, legs: string, feet: string): Outfit => ({ torso, legs, feet });

const HEROES = [
  { name: "ґранґ із фото", wear: outfit("artificer-apron", "bard-trousers", "bard-boots"), body: { species: "grung", femininity: 0.14, heightCm: 149, build: { muscle: 2.5, weight: 2.5, proportions: 2, bust: 1.5, age: 0.8 } } },
  { name: "лати, сідниці 100%", wear: outfit("knight-cuirass", "knight-greaves", "knight-sabatons"), body: { femininity: 0.1, build: { butt: 1 } } },
  { name: "шкіряна спідниця, сідниці 100%", wear: outfit("ranger-jerkin", "bard-trousers", "bard-boots"), body: { femininity: 0.1, build: { butt: 1 } } },
  { name: "штани, сідниці 100%", wear: outfit("bard-doublet", "bard-trousers", "bard-boots"), body: { femininity: 0.1, build: { butt: 1 } } },
];

let mannequins: Awaited<ReturnType<typeof loadMannequins>>;

beforeAll(async () => {
  vi.stubGlobal("fetch", readPublic);
  mannequins = await loadMannequins();
});
afterAll(() => vi.unstubAllGlobals());

describe("одяг ззаду на великих сідницях", () => {
  it.each(HEROES)("$name: не стоїть полицею й нижче сідниць звисає", async ({ wear, body }) => {
    const heavy = await measureBack(wear, body);
    const plain = await measureBack(wear, { femininity: body.femininity });
    const rows = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, at) => from + at);
    const widest = rows(15, 30).reduce((best, row) => (heavy.skin[row] > heavy.skin[best] ? row : best), 15);
    const above = rows(widest, widest + 10);
    const findThickness = (row: number) => Math.max(...rows(row - 3, row + 3).map((near) => plain.cloth[near] - plain.skin[near]));

    expect(Math.max(...above.map((row) => heavy.cloth[row] - heavy.skin[row] - findThickness(row))), "стирчить над тілом").toBeLessThan(0.04);
    expect(Math.max(...above.map((row) => (heavy.cloth[row] - heavy.cloth[row + 3]) / (3 * ROW * heavy.height))), "уступ понад 45°").toBeLessThan(1.3);
    expect(Math.max(...rows(widest - 6, widest).map((row) => heavy.cloth[row])) - heavy.skin[widest], "нижче виходить за найширше місце").toBeLessThan(0.05);
  }, 60_000);
});

/// Найдальша назад точка тіла й одягу в кожному ряду, без рук.
async function measureBack(wear: Outfit, body: object) {
  const { core, author } = mannequins.library;
  const parts = { ...DEFAULT_APPEARANCE.parts, ...wear, arms: null, shoulders: null, cloak: null, helm: null };
  const usual = DEFAULT_APPEARANCE.body;
  const recipe = { ...DEFAULT_APPEARANCE, parts, body: { ...usual, ...body, build: { ...usual.build, ...(body as { build?: object }).build } } } as HeroRecipe;
  const look = buildLookFromRecipe(recipe);
  const shaped = shapeBody(mannequins.library, look.build, look.height, look.scales);
  const [wide, narrow] = [measureTorso(shaped, core), measureTorso(author, core)];
  const scales = wide.map((value, axis) => value / narrow[axis]);
  const links = new CageLinks(author.spots, core.body, 0.03, 0.035, 0.02);
  const packs = await Promise.all(listWear(recipe).filter((name) => Object.values(wear).includes(name)).map((name) => loadWear(name, 0)));
  const steps = buildWear(core, packs, {
    body: new Cage(links, shaped.spots, scales),
    chest: look.build.feminine ? new Cage(linkChest(author.spots, core.body), shaped.spots, scales) : null,
    head: null,
    feminine: look.build.feminine,
    isGirthy: Math.max(scales[0], scales[2]) > scales[1] * 1.15 || look.build.butt > 0,
    butt: findButtShare(look.build),
    skin: shaped.spots,
    plainSkin: author.spots,
  }, new Matrix4());
  let step = steps.next();
  while (!step.done) step = steps.next();
  const cloth = step.value;
  const [places, bones, shares] = ["position", "skinIndex", "skinWeight"].map((name) => cloth.getAttribute(name).array);
  const isArm = core.bones.map(({ name }) => ARMS.test(name));
  const findArmShare = (ids: ArrayLike<number>, weights: ArrayLike<number>, corner: number) => [0, 1, 2, 3].reduce((sum, by) => sum + (isArm[ids[corner * 4 + by]] ? weights[corner * 4 + by] / 255 : 0), 0);
  const armSkin = new Set(Array.from(core.corners).filter((_, corner) => findArmShare(core.boneIds, core.boneShares, corner) > 0.4));
  let height = 0;
  for (let at = 1; at < core.body * 3; at += 3) height = Math.max(height, shaped.spots[at]);
  const measureRows = (spots: ArrayLike<number>, count: number, isSkipped: (spot: number) => boolean) => {
    const depths: number[] = new Array(Math.ceil(1 / ROW) + 1).fill(0);
    for (let spot = 0; spot < count; spot += 1) {
      const row = Math.floor(spots[spot * 3 + 1] / height / ROW);
      if (row >= 0 && row < depths.length && Math.abs(spots[spot * 3]) < 0.3 && !isSkipped(spot)) depths[row] = Math.max(depths[row], 0.02 - spots[spot * 3 + 2]);
    }
    return depths;
  };
  return {
    height,
    skin: measureRows(shaped.spots, core.body, (spot) => armSkin.has(spot)),
    cloth: measureRows(places, places.length / 3, (spot) => findArmShare(bones, shares, spot) > 0.4),
  };
}
