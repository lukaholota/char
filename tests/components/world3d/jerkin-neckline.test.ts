import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { loadHeroLibrary } from "@/components/games/world3d/hero/hero-library";
import { loadHeroPack } from "@/components/games/world3d/hero/hero-pack";
import type { WearPack } from "@/components/games/world3d/hero/tailored-parts";

const ROOT = "/world3d/figures";
beforeAll(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterAll(() => vi.unstubAllGlobals());

it.each([0, 1, 2, 3])("рівень %i: жилетка не ховає шкіру грудей, яку видно за шнурівкою, і ховає ту, що під тканиною", async (detail) => {
  const { author, core } = await loadHeroLibrary(ROOT);
  const pack = await loadHeroPack<WearPack>(`${ROOT}/wear/ranger-jerkin-${detail}.bin`);
  const hidden = new Set<number>(pack.read("hides"));
  const listChest = (from: number, to: number) => Array.from({ length: core.body }, (_, at) => at).filter((at) => {
    const [x, y, z] = author.spots.subarray(at * 3);
    return Math.abs(x) >= from && Math.abs(x) < to && y > 1.37 && y < 1.435 && z > 0.05;
  });
  const [bare, covered] = [listChest(0, 0.025), listChest(0.05, 0.1)];
  expect([bare.length, bare.filter((at) => hidden.has(at))]).toEqual([12, []]);
  expect(covered.filter((at) => !hidden.has(at))).toEqual([]);
});
