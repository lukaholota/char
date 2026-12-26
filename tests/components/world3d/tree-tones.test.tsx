// @vitest-environment node
import { Mesh } from "three";
import { describe, expect, it } from "vitest";
import { findLayerIndex } from "@/components/games/world3d/surface-layers";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { pickSeason, WorldMesh } from "@/components/games/world3d/world-mesh";
import { buildWildCells, findBiomePaint, replaceGrowth } from "@/rules/world3d/edit/growth";
import { EMPTY_RUNTIME, findBiomeCode, type Biome, type PropNode, type TerrainPaint } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const SPOTS = Array.from({ length: 49 }, (_, index) => [((index % 7) - 3) * 8, (Math.floor(index / 7) - 3) * 8] as const);
const OAKS = SPOTS.map(([x, z], index) => ({ id: `oak-${index}`, kind: "prop", model: "oak", at: [x * 1000, 0, z * 1000], yaw: 0, scale: 0.4 }) as PropNode);

const buildGround = (biome: Biome | null, findPaint: (x: number, z: number) => TerrainPaint) =>
  buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: () => 0, findPaint })
    .flatMap((tile) => (biome ? replaceGrowth(tile, { ...buildWildCells(tile), seed: 1, biomes: findBiomeCode(biome).repeat(tile.columns * tile.rows) }) : [tile]));

/// Червоне до зеленого в середньому листку кожного дуба: >1 — жовтий чи рудий.
function readWarmth(ground: ReturnType<typeof buildGround>) {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
  world.show([...ground, ...OAKS], EMPTY_RUNTIME);
  const sums = SPOTS.map(() => [0, 0]);
  world.root.traverse((item) => {
    if (!(item instanceof Mesh) || !item.geometry.getAttribute("meta")) return;
    const [meta, color, position] = ["meta", "color", "position"].map((name) => item.geometry.getAttribute(name));
    for (let at = 0; at < meta.count; at += 1) {
      if (meta.getX(at) !== findLayerIndex("twigs")) continue;
      const near = SPOTS.findIndex(([x, z]) => Math.hypot(position.getX(at) - x, position.getZ(at) - z) < 3);
      if (near < 0) continue;
      sums[near][0] += color.getX(at) ** 2;
      sums[near][1] += color.getY(at) ** 2;
    }
  });
  return sums.map(([red, green]) => red / green);
}

const countWarm = (warmth: number[]) => warmth.filter((value) => value > 1.15).length;

describe("тон гаю", () => {
  const FIELD = Array.from({ length: 200 * 200 }, (_, index) => [(index % 200) * 2 - 200, Math.floor(index / 200) * 2 - 200] as const);
  it("головного тону близько 70 %, спорідненого 20 %, акценту 10 %", () => {
    const share = (season: string, isAutumn: boolean) => FIELD.filter(([x, z]) => pickSeason(x, z, isAutumn) === season).length / FIELD.length;
    for (const [isAutumn, tones] of [[false, ["green", "olive", "gold"]], [true, ["autumn", "gold", "rust"]]] as const) {
      tones.forEach((tone, index) => expect(Math.abs(share(tone, isAutumn) - [0.7, 0.2, 0.1][index])).toBeLessThan(0.03));
    }
  });

  it("сусіднє дерево за 4 м здебільшого того самого тону", () => {
    const same = FIELD.filter(([x, z]) => pickSeason(x, z, false) === pickSeason(x + 4, z, false)).length / FIELD.length;
    expect(same).toBeGreaterThan(0.75);
  });
});

describe("дерева на землі", () => {
  const forest = readWarmth(buildGround("forest", (x, z) => findBiomePaint("forest", x, z)));

  it("ліс зелений, хоч під ним плями опалого листя", () => {
    expect(countWarm(forest)).toBeLessThan(SPOTS.length * 0.3);
    expect(forest).toEqual(readWarmth(buildGround("forest", () => "moss")));
  });

  it.each([["осінній біом", "autumn"], ["намальована осіння земля", null]] as const)("%s жовтить увесь гай", (_, biome) => {
    expect(countWarm(readWarmth(buildGround(biome, () => "autumn")))).toBe(SPOTS.length);
  });

  it("правка далекої землі дерев не перефарбовує", () => {
    const [before, after] = [buildGround(null, () => "meadow"), buildGround(null, (x) => (x < -16_000 ? "autumn" : "meadow"))].map(readWarmth);
    SPOTS.forEach(([x], index) => { if (x > -12) expect(after[index]).toBe(before[index]); });
    expect(after).not.toEqual(before);
  });
});
