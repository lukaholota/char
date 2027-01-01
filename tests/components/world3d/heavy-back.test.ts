import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { loadBody, loadHeroLibrary, type Figure, type HeroLibrary } from "@/components/games/world3d/hero/hero-library";
import { shapeBody } from "@/components/games/world3d/hero/shape-body";
import { PLAIN_BUILD, type HeroBuild } from "@/rules/world3d/hero-build";
import { readPublic } from "./bare-skin";

const HEIGHT = 1.8;
let library: HeroLibrary;

beforeAll(async () => {
  vi.stubGlobal("fetch", readPublic);
  library = await loadHeroLibrary("/world3d/figures");
  library.bodies = { male: await loadBody("/world3d/figures", "male"), female: await loadBody("/world3d/figures", "female") };
});
afterAll(() => vi.unstubAllGlobals());

it.each(["male", "female"] as Figure[])("%s: спина найважчого тіла не складається літерою S", (figure) => {
  expect(findBackHollow({ ...PLAIN_BUILD, weight: 2.5, feminine: figure === "female" ? 1 : 0 })).toBeLessThan(0.02);
});

it.each(["male", "female"] as Figure[])("%s: на поясі найважчого тіла ніщо не стирчить за спину", (figure) => {
  expect(findWaistJut({ ...PLAIN_BUILD, weight: 2.5, feminine: figure === "female" ? 1 : 0 })).toBeLessThan(0.03);
});

it.each(["male", "female"] as Figure[])("%s: стара й найважча постать не виносить шию вперед", (figure) => {
  expect(findNeckLead({ muscle: 2.5, weight: 2.5, proportions: 2, age: 0.883, bust: 0.5, feminine: figure === "female" ? 1 : 0 })).toBeLessThan(0.04);
});

/// Наскільки шия стоїть попереду таза, у метрах.
function findNeckLead(build: Partial<HeroBuild>) {
  const { joints } = shapeBody(library, { ...PLAIN_BUILD, ...build }, HEIGHT);
  const findHead = (bone: string) => joints[library.core.bones.findIndex(({ name }) => name === bone)]!.head;
  return findHead("neck_01")[2] - findHead("pelvis")[2];
}

/// Наскільки далі за середню лінію спини випинається найдальша вершина пояса, у метрах.
function findWaistJut(build: HeroBuild) {
  const { spots } = shapeBody(library, build, HEIGHT);
  let middle = 0;
  let anywhere = 0;
  for (let at = 0; at < library.core.body * 3; at += 3) {
    if (Math.abs(spots[at + 1] - HEIGHT * 0.585) > 0.027 || Math.abs(spots[at]) > 0.3) continue;
    anywhere = Math.max(anywhere, -spots[at + 2]);
    if (Math.abs(spots[at]) < 0.03) middle = Math.max(middle, -spots[at + 2]);
  }
  return anywhere - middle;
}

/// Найглибша западина середньої лінії спини від крижів до лопаток, у метрах.
function findBackHollow(build: HeroBuild) {
  const { spots } = shapeBody(library, build, HEIGHT);
  const backs = Array.from({ length: 24 }, (_, band) => HEIGHT * 0.54 + band * 0.018).map((height) => {
    let back = 0;
    for (let at = 0; at < library.core.body * 3; at += 3) {
      if (Math.abs(spots[at]) < 0.03 && Math.abs(spots[at + 1] - height) < 0.018) back = Math.max(back, -spots[at + 2]);
    }
    return back;
  }).filter((back) => back > 0);
  return Math.max(...backs.map((back, at) => Math.min(Math.max(...backs.slice(0, at + 1)), Math.max(...backs.slice(at))) - back));
}
