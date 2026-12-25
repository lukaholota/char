import { describe, expect, it } from "vitest";
import { BIOME_GROUNDS, findBiomePaint, growTerrain, listWaters, readGrowthSeed, reseedTerrain, type GrowthPlan } from "@/rules/world3d/edit/growth";
import { extendTerrain, listCellsUnder } from "@/rules/world3d/edit/terrain-brush";
import { EMPTY_RUNTIME, findGrowth, findPaint, type TerrainNode, type WaterNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildCrate, buildDocument } from "./helpers";

const WILD = { biome: null, share: 1 };
const tiles = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [2, 1], side: 8, cell: 1000, findHeight: (x) => (x > 4000 ? (x - 4000) * 2 : 0), findPaint: (x, z) => (z < -6000 ? "mud" : "grass") });
const grow = (patch: Partial<GrowthPlan>, from: readonly TerrainNode[] = tiles) => growTerrain(from, { biome: "forest", density: 4, mask: "all", waters: [], ...patch });
const [grown] = grow({});

describe("поле рослинності в землі", () => {
  it("стара земля без поля проходить і росте як раніше", () => {
    expect(parseWorldNode(tiles[0])).toEqual(tiles[0]);
    expect(findGrowth(tiles[0], 5)).toEqual(WILD);
  });
  it("засіяна земля проходить і доходить до гравця", () => {
    expect(parseWorldNode(grown)).toEqual(grown);
    expect(projectWorldForPlayer(buildDocument([grown]), EMPTY_RUNTIME).document.nodes[0]).toMatchObject({ growth: grown.growth });
  });
  it.each([
    ["коротший рядок біомів", { biomes: "b" }],
    ["довший рядок густоти", { density: "4".repeat(65) }],
    ["чужий біом", { biomes: "z".repeat(64) }],
    ["чужа густота", { density: "9".repeat(64) }],
    ["дробове зерно", { seed: 0.5 }],
    ["зайве поле", { note: "таємниця" }],
  ])("відмова: %s", (_, patch) => {
    expect(parseWorldNode({ ...grown, growth: { ...grown.growth, ...patch } })).toBeNull();
  });
});

describe("пензель рослинності", () => {
  it("міняє лише клітинки під собою", () => {
    const area = { center: [-4500, 0, -4500] as [number, number, number], radius: 1200 };
    const changed = grow({ biome: "marsh", density: 8, area });
    expect(changed.map(({ id }) => id)).toEqual([tiles[0].id]);
    const under = new Set(listCellsUnder(tiles[0], area.center, area.radius));
    expect(under.size).toBeGreaterThan(1);
    for (let index = 0; index < 64; index += 1) expect(findGrowth(changed[0], index)).toEqual(under.has(index) ? { biome: "marsh", share: 2 } : WILD);
  });
  it("нічого не повертає, коли земля вже така", () => {
    expect(grow({}, [grown])).toEqual([]);
    expect(grow({ biome: "paint" })).toEqual([]);
  });
  it("keep міняє густоту й лишає біом, нуль означає голу землю", () => {
    expect(findGrowth(grow({ biome: "keep", density: 0 }, [grown])[0], 0)).toEqual({ biome: "forest", share: 0 });
  });
  it("повернута до природного вигляду земля знову не має поля", () => {
    expect(grow({ biome: "paint" }, [grown])).toEqual([tiles[0]]);
  });
  it("маска обирає рівне, круте або покриття", () => {
    const biomeAt = (mask: GrowthPlan["mask"], tile: number, cell: number) => findGrowth(grow({ mask }).find(({ id }) => id === tiles[tile].id) ?? tiles[tile], cell).biome;
    expect([biomeAt("flat", 1, 0), biomeAt("flat", 1, 7)]).toEqual(["forest", null]);
    expect([biomeAt("steep", 1, 0), biomeAt("steep", 1, 7)]).toEqual([null, "forest"]);
    expect([biomeAt("mud", 0, 0), biomeAt("mud", 0, 63)]).toEqual(["forest", null]);
  });
});

describe("рослинність за рельєфом", () => {
  const pond = (style: WaterNode["style"], y = 100): WaterNode => ({ id: "w", kind: "water", style, at: [-6000, y, -4000], yaw: 90, size: [2000, 600, 2000] });
  const biomes = (waters: WaterNode[]) => { const next = grow({ biome: "relief", waters }); return tiles.map((tile) => next.find(({ id }) => id === tile.id) ?? tile); };
  it("біля води берег або болото, на кручі камінь, решта за покриттям", () => {
    const [left, right] = biomes([pond("river")]);
    expect(findGrowth(left, 2 + 4 * 8).biome).toBe("shore");
    expect(findGrowth(right, 0).biome).toBeNull();
    expect(findGrowth(right, 7).biome).toBe("rocky");
    expect(findGrowth(biomes([pond("marsh")])[0], 2 + 4 * 8).biome).toBe("marsh");
  });
  it("вода високо над землею чи глибоко під нею берега не дає", () => {
    for (const y of [9000, -9000]) expect(findGrowth(biomes([pond("river", y)])[0], 2 + 4 * 8).biome).toBeNull();
  });
  it("водоспад, лава й речі водою не рахуються", () => {
    expect(listWaters([pond("river"), pond("fall"), pond("lava"), buildCrate("c")])).toHaveLength(1);
  });
});

describe("ґрунт разом із біомом", () => {
  const PAINTED = ["cobble", "snow", "ash", "earth"] as const;
  const land = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [1, 1], side: 16, cell: 1000, findHeight: () => 0, findPaint: (_, z) => PAINTED[Math.floor((z + 8000) / 1000)] ?? "grass" });
  const listPaints = ([tile]: readonly TerrainNode[], from = 64) => new Set([...tile.paint].slice(from).map(findPaint));
  it.each(Object.entries(BIOME_GROUNDS))("%s кладе своє покриття плямами", (biome, { main, patch }) => {
    expect(listPaints(grow({ biome: biome as "forest", hasGround: true }, land))).toEqual(new Set([main, patch]));
  });
  it("бруківка, сніг, попіл і протоптана земля лишаються", () => {
    const [forest] = grow({ biome: "forest", hasGround: true }, land);
    expect(forest.paint.slice(0, 64)).toBe(land[0].paint.slice(0, 64));
    expect(findGrowth(forest, 0).biome).toBe("forest");
  });
  it("повторний мазок нічого не міняє, інший біом забирає землю попереднього", () => {
    const forest = grow({ biome: "forest", hasGround: true }, land);
    expect(listPaints(forest)).toContain("autumn");
    expect(grow({ biome: "forest", hasGround: true }, forest)).toEqual([]);
    expect(listPaints(grow({ biome: "shore", hasGround: true }, forest))).toEqual(new Set(["sand", "gravel"]));
  });
  it("вже засіяній землі докладає лише ґрунт", () => {
    const [seeded] = grow({}, land);
    const [ground] = grow({ hasGround: true }, [seeded]);
    expect(ground.growth).toEqual(seeded.growth);
    expect(findPaint(ground.paint[100])).toBe(findBiomePaint("forest", -8000 + 4.5 * 1000, -8000 + 6.5 * 1000));
  });
  it("без біому, без рослин чи з вимкненим ґрунтом покриття те саме", () => {
    for (const plan of [{ biome: "keep", density: 7, hasGround: true }, { biome: "paint", density: 7, hasGround: true }, { density: 0, hasGround: true }, { hasGround: false }] as const) {
      expect(grow(plan, land)[0].paint).toBe(land[0].paint);
    }
  });
});

describe("зерно розкладки", () => {
  it("міняє розсаду всієї землі, а біоми й густоту лишає", () => {
    const reseeded = reseedTerrain([grown, tiles[1]], 77);
    expect(reseeded.map(({ growth }) => growth?.seed)).toEqual([77, 77]);
    expect(reseeded[0].growth?.biomes).toBe(grown.growth?.biomes);
    expect(reseedTerrain(reseeded, 77)).toEqual([]);
    expect([readGrowthSeed(tiles), readGrowthSeed(reseeded)]).toEqual([0, 77]);
  });
  it("нова засіяна плитка бере те саме зерно", () => {
    expect(grow({ density: 7 }, [reseedTerrain([tiles[0]], 77)[0], tiles[1]]).map(({ growth }) => growth?.seed)).toEqual([77, 77]);
  });
});

it("прибудована земля продовжує біом краю", () => {
  const seeded = reseedTerrain(grow({ density: 6 }), 5);
  const added = extendTerrain(seeded, "west", (kind) => `${kind}-new`);
  expect(added.length).toBeGreaterThan(0);
  for (const tile of added) {
    expect(parseWorldNode(tile)).toEqual(tile);
    expect(tile.growth?.seed).toBe(5);
    expect(findGrowth(tile, 0)).toEqual({ biome: "forest", share: 1.5 });
  }
});
