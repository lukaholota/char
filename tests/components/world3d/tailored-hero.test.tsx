import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DataArrayTexture, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, loadGrain: load, loadHeadMaps: load, loadSkinMaps: load };
});

beforeEach(() => vi.stubGlobal("fetch", async (path: string) => new Response(readFileSync(join(process.cwd(), "public", path)))));
afterEach(() => vi.unstubAllGlobals());

const listShown = (hero: TailoredHero) => hero.root.children.filter(({ type, children }) => type === "Group" && children.length > 4);

it("докладніший рівень збирається уривками, а герой увесь час стоїть у наявному", async () => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  const look = buildLookFromRecipe(DEFAULT_APPEARANCE);
  const assets = await kit.load(listParts(look));
  const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
  hero.setDetail(3);
  const [far] = listShown(hero);
  expect(far).toBeDefined();

  hero.setDetail(2, 0);
  expect(listShown(hero)).toEqual([far]);
  await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 5000);

  let calls = 0;
  while (listShown(hero)[0] === far) {
    expect(listShown(hero)).toHaveLength(1);
    hero.setDetail(2, 0);
    hero.update({ spot: new Vector3(), yaw: 0, speed: 0, lookAt: null }, new Vector3(), 1 / 60);
    calls += 1;
    if (calls > 50) throw new Error("рівень так і не зібрався");
  }
  expect(calls).toBeGreaterThan(4);
  expect(listShown(hero)).toHaveLength(1);
  hero.dispose();
});

it("вихід посеред збирання звільняє вже зроблені сітки", async () => {
  const kit = new HeroKit("/world3d/figures", [2, 3], true);
  const look = buildLookFromRecipe(DEFAULT_APPEARANCE);
  const assets = await kit.load(listParts(look));
  const hero = new TailoredHero({} as SharedUniforms, assets, look, () => 0);
  hero.setDetail(3);
  assets.ask(2);
  await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 5000);
  hero.setDetail(2, 0);
  const { growing } = hero as unknown as { growing: { level: { dispose: unknown[] } } };
  for (let turn = 0; turn < 50 && !growing.level.dispose.length; turn += 1) hero.setDetail(2, 0);
  const drop = vi.fn();
  expect(growing.level.dispose.length).toBeGreaterThan(0);
  growing.level.dispose.push(drop);
  hero.dispose();
  expect(drop).toHaveBeenCalledOnce();
});
