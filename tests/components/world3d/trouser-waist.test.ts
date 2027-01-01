import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { loadHeroPack } from "@/components/games/world3d/hero/hero-pack";
import type { WearPack } from "@/components/games/world3d/hero/tailored-parts";

beforeAll(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterAll(() => vi.unstubAllGlobals());

it.each(["bard-trousers", "knight-greaves"].flatMap((part) => [0, 1, 2, 3].map((detail) => [part, detail])))("%s, рівень %i: штани заходять під пояс", async (part, detail) => {
  const pack = await loadHeroPack<WearPack>(`/world3d/figures/wear/${part}-${detail}.bin`);
  const rests = pack.read("rests");
  const heights = Array.from({ length: rests.length / 3 }, (_, at) => rests[at * 3 + 1] * pack.offsetStep);
  expect(Math.max(...heights)).toBeGreaterThan(1.05);
});
