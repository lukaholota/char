import { describe, expect, it } from "vitest";
import { dropToSurface, listAllDependents, listDependents } from "@/rules/world3d/edit/dependents";
import { listPresets, packNodes, placeCopy, unpackNodes } from "@/rules/world3d/edit/presets";
import { listBuildings, listPlantsWithin, PLANT_GROUP, PLANTS, scatterProps, type ScatterPlan } from "@/rules/world3d/edit/scatter";
import type { PropNode, WorldNode } from "@/rules/world3d/nodes";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { buildCrate, buildDocument, buildTestSlab, buildTestWall, createIds } from "./helpers";

const plan: ScatterPlan = { center: [0, 0, 0], radius: 10_000, density: 16, models: ["oak", "bush"], seed: 7, group: PLANT_GROUP, findGround: () => 0, standing: [] };

describe("рослини", () => {
  it("однакове зерно дає однаковий гай, інше — інший", () => {
    expect(scatterProps(plan, createIds())).toEqual(scatterProps(plan, createIds()));
    expect(scatterProps(plan, createIds())).not.toEqual(scatterProps({ ...plan, seed: 8 }, createIds()));
  });
  it("дерева не стоять одне в одному й не ростуть на урвищі", () => {
    const trees = scatterProps(plan, createIds());
    expect(trees.length).toBeGreaterThan(5);
    const again = scatterProps({ ...plan, standing: trees, seed: 9 }, createIds());
    for (const tree of again) for (const other of trees) expect(Math.hypot(tree.at[0] - other.at[0], tree.at[2] - other.at[2])).toBeGreaterThan(300);
    expect(scatterProps({ ...plan, findGround: (x) => x * 3 }, createIds())).toEqual([]);
    expect(scatterProps({ ...plan, findGround: () => null }, createIds())).toEqual([]);
    expect(scatterProps({ ...plan, models: [] }, createIds())).toEqual([]);
  });
  it("дерева ростуть гуртами з підліском, а не на рівних проміжках", () => {
    const grove = { ...plan, radius: 20_000, density: 3, models: ["oak", "birch", "bush"] as const };
    const findNearest = (at: PropNode["at"], others: readonly PropNode[]) => Math.min(...others.filter((other) => other.at !== at).map((other) => Math.hypot(other.at[0] - at[0], other.at[2] - at[2])));
    const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const [among, under] = [1, 2, 3, 4, 5].reduce<[number[], number[]]>(([ofTrees, ofBushes], seed) => {
      const plants = scatterProps({ ...grove, seed }, createIds());
      const trees = plants.filter(({ model }) => model !== "bush");
      expect(plants.length).toBe(38);
      expect(plants.every(({ at }) => Math.hypot(at[0], at[2]) <= grove.radius)).toBe(true);
      const bushes = plants.filter(({ model }) => model === "bush");
      return [[...ofTrees, ...trees.map(({ at }) => findNearest(at, trees))], [...ofBushes, ...bushes.map(({ at }) => findNearest(at, trees))]];
    }, [[], []]);
    /// Середня відстань до сусіда за рівномірного посіву — половина кореня з площі на одне дерево.
    const even = 0.5 * Math.sqrt((Math.PI * grove.radius ** 2) / (38 * (2 / 3)));
    expect(average(among)).toBeLessThan(even * 0.9);
    expect(average(under)).toBeLessThan(even * 0.75);
    expect(Math.min(...among)).toBeGreaterThanOrEqual(1600);
  });
  it("валуни й дерева не стоять упритул до будівлі, а кущі можуть", () => {
    const wall = buildTestWall("w", { at: [0, 0, 0], size: [12_000, 3000, 300] });
    const cellar = buildTestWall("c", { at: [0, -3500, 0], size: [12_000, 3000, 300] });
    const findGap = (model: "boulder" | "oak" | "bush", nodes: WorldNode[]) =>
      Math.min(...[1, 2, 3, 4, 5, 6].flatMap((seed) => scatterProps({ ...plan, density: 60, seed, models: [model], buildings: listBuildings(nodes) }, createIds())).filter(({ at }) => Math.abs(at[0]) < 6000).map(({ at }) => Math.abs(at[2]) - 150));
    expect(findGap("boulder", [wall])).toBeGreaterThan(1500);
    expect(findGap("oak", [wall])).toBeGreaterThan(1900);
    expect(findGap("bush", [wall])).toBeLessThan(1500);
    expect(findGap("boulder", [cellar])).toBeLessThan(1000);
  });
  it("гумка знімає лише рослини під пензлем", () => {
    const trees = scatterProps(plan, createIds());
    const nodes: WorldNode[] = [...trees, buildCrate("crate"), { ...(trees[0] as PropNode), id: "locked", isLocked: true }];
    expect(listPlantsWithin(nodes, [0, 0, 0], 20_000)).toEqual(trees.map(({ id }) => id));
    expect(PLANTS).toContain("fern");
  });
});

describe("залежні речі", () => {
  it("перед видаленням галереї млина названо меблі, сходи й істот", () => {
    const mill = buildMillWorld();
    const found = listDependents(mill, ["mill-gallery"], [{ name: "Мірка", at: [-9000, 4572, 0] }, { name: "Далекий", at: [30_000, 0, 0] }]);
    expect(listAllDependents(found).map(({ id }) => id)).toEqual(expect.arrayContaining(["mill-stairs", "gallery-bed", "rail-west"]));
    expect(found.creatures).toEqual(["Мірка"]);
    const table = listDependents(mill, ["mill-table"]);
    expect([listAllDependents(table), table.creatures]).toEqual([[], []]);
  });
  it("предмет сідає на поверхню під ним, а з-під неї — піднімається", () => {
    const world = buildDocument([buildTestSlab("s", { at: [0, 1000, 0] }), buildCrate("high", [0, 5000, 0]), buildCrate("low", [0, -900, 0]), buildCrate("away", [90_000, 0, 0])]);
    expect(dropToSurface(world, world.nodes.slice(1)).map(({ id, at }) => [id, at[1]])).toEqual([["high", 1000], ["low", 1000]]);
  });
});

describe("заготовки", () => {
  const hut = [{ ...buildCrate("a", [0, 0, 0]), group: "Хата" }, { ...buildCrate("b", [2000, 0, 0]), group: "Хата" }];
  it("кожна група сцени — заготовка, а копія отримує власну назву", () => {
    expect(listPresets([...hut, buildCrate("c")])).toEqual([{ group: "Хата", count: 2 }]);
    const copy = placeCopy(hut, [10_000, 500, 0], hut, createIds());
    expect(copy.map(({ group, at }) => [group, at])).toEqual([["Хата 2", [9000, 500, 0]], ["Хата 2", [11_000, 500, 0]]]);
    expect(placeCopy(hut, [0, 0, 0], [], createIds())[0].group).toBe("Хата");
  });
  it("буфер перевіряє вузли, як сервер", () => {
    expect(unpackNodes(packNodes(hut))).toEqual({ nodes: hut, broken: [] });
    const torn = { ...buildTestWall("w"), name: "Північна стіна", openings: [{ id: "o", kind: "door", at: 2900, width: 1200, height: 2200, sill: 0 }] };
    expect(unpackNodes(JSON.stringify({ mark: "holota-world-1", nodes: [hut[0], torn, { kind: "wall" }, { id: "x" }, null] }))).toEqual({ nodes: [hut[0]], broken: ["Північна стіна", "Стіна", "Невідомий предмет", "Невідомий предмет"] });
    for (const text of [null, "{", JSON.stringify({ mark: "інше" })]) expect(unpackNodes(text)).toEqual({ nodes: [], broken: [] });
  });
});
