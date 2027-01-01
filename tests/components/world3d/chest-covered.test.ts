import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { WearPack } from "@/components/games/world3d/hero/tailored-parts";
import { DEFAULT_APPEARANCE, listWear } from "@/rules/world3d/appearance";
import { WARDROBE, type WearPart } from "@/rules/world3d/heroes/wardrobe";
import { findCreatureFolk, FOLK_VARIANTS, listFolkKeys } from "@/rules/world3d/creatures/creature-folk";
import { loadMannequins, loadWear, readPublic } from "./bare-skin";

const BUSTS = [0.5, 1.5, 2.5];
const WEIGHTS = [-2, 0.5, 2.5];
const TORSOS = (Object.keys(WARDROBE) as WearPart[]).filter((part) => WARDROBE[part].slot === "torso");
let mannequins: Awaited<ReturnType<typeof loadMannequins>>;

beforeAll(async () => {
  vi.stubGlobal("fetch", readPublic);
  mannequins = await loadMannequins();
});
afterAll(() => vi.unstubAllGlobals());

it.each(TORSOS)("%s: груди жіночого тіла прикриті за будь-яких повзунків", async (torso) => {
  const { body, parts } = DEFAULT_APPEARANCE;
  const worn = listWear({ ...DEFAULT_APPEARANCE, body: { ...body, femininity: 1 }, parts: { ...parts, torso } });
  const packs = await Promise.all(worn.map((name) => loadWear(name, 0)));
  expect(measureBareChest(packs.filter(({ slot }) => slot === "torso"))).toEqual([]);
}, 60_000);

/// Повзунки, за яких коло вершини грудей лишається гола шкіра: частка відкритих вершин.
function measureBareChest(packs: WearPack[]) {
  return BUSTS.flatMap((bust) => WEIGHTS.flatMap((weight) => {
    const { normals, findCovered } = mannequins.dress("female", { bust, weight });
    const covered = packs.map(findCovered);
    const chest = listBreastSpots(normals);
    const bare = chest.filter((at) => !covered.some((marks) => marks[at])).length / chest.length;
    return bare ? [{ bust, weight, bare: +bare.toFixed(2) }] : [];
  }));
}

/// Перед грудей за місцем на зразковому тілі, ті самі вершини за будь-яких повзунків; без споду, що дивиться під лати.
function listBreastSpots(normals: Float32Array) {
  const { core, author } = mannequins.library;
  return Array.from({ length: core.body }, (_, at) => at).filter((at) => {
    const [x, y] = [Math.abs(author.spots[at * 3]), author.spots[at * 3 + 1]];
    return x > 0.045 && x < 0.13 && y > 1.25 && y < 1.34 && normals[at * 3 + 2] > 0.3 && normals[at * 3 + 1] > -0.5;
  });
}

it("жінки серед істот не ходять без верху", () => {
  const women = listFolkKeys().flatMap((key) => Array.from({ length: FOLK_VARIANTS }, (_, id) => findCreatureFolk(key, id)!)).filter(({ body }) => body.femininity > 0);
  expect(women.filter(({ parts, remains }) => !parts.torso && !remains)).toEqual([]);
});
