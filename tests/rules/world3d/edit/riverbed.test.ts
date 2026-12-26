import { describe, expect, it } from "vitest";
import { digRiver, findFlowAxis, findRiverDepth, type RiverPlan } from "@/rules/world3d/edit/riverbed";
import type { TerrainNode, TerrainPaint } from "@/rules/world3d/nodes";
import { readCell } from "@/rules/world3d/edit/trim";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const plan: RiverPlan = { center: [2000, 0], size: [9000, 60000], surface: -200, deep: 1600 };
const measureAcross = (z: number, river = plan) => Array.from({ length: 180 }, (_, index) => ({ x: river.center[0] - 4500 + index * 50, bed: findRiverDepth(river, river.center[0] - 4500 + index * 50, z) })).filter(({ bed }) => bed);
const sections = Array.from({ length: 52 }, (_, index) => measureAcross(-26000 + index * 1000));
const buildLand = (findPaint: (x: number, z: number) => TerrainPaint = () => "grass", height = 0) =>
  buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight: () => height, findPaint });
const merge = (tiles: readonly TerrainNode[], changed: readonly TerrainNode[]) => tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);
const readAll = (tiles: readonly TerrainNode[], x: number, z: number) => tiles.map((tile) => findTerrainHeight(tile, x, z)).filter((height) => height !== null);

describe("форма русла", () => {
  it("ширина й середина міняються вздовж течії, та вода ніде не рветься", () => {
    const widths = sections.map((section) => section.length * 50);
    const middles = sections.map((section) => (section[0].x + section.at(-1)!.x) / 2);
    expect(Math.min(...widths)).toBeGreaterThan(2000);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(1.4);
    expect(Math.max(...middles) - Math.min(...middles)).toBeGreaterThan(1200);
    middles.slice(1).forEach((middle, index) => expect(Math.abs(middle - middles[index])).toBeLessThan(1000));
  });
  it("жоден берег не йде прямою лінією, навіть притиснутий до краю прямокутника", () => {
    for (const edges of [sections.map((section) => section[0].x), sections.map((section) => section.at(-1)!.x)])
      for (let from = 0; from + 10 <= edges.length; from += 1) expect(Math.max(...edges.slice(from, from + 10)) - Math.min(...edges.slice(from, from + 10))).toBeGreaterThan(400);
  });
  it("є і стрижень на повну глибину, і мілина, куди можна зайти", () => {
    for (const section of sections) expect(Math.max(...section.map(({ bed }) => bed!.depth))).toBeGreaterThan(1300);
    const shoals = sections.flatMap((section) => section.filter(({ bed }) => bed!.isShoal));
    expect(shoals.length).toBeGreaterThan(200);
    for (const { bed } of shoals) expect(bed!.depth).toBeLessThanOrEqual(400);
  });
  it("не виходить за прямокутник води й сходить нанівець на кінцях", () => {
    expect(findRiverDepth(plan, 2000 - 4501, 0)).toBeNull();
    expect(findRiverDepth(plan, 2000, 30000)).toBeNull();
    expect(measureAcross(29900).every(({ bed }) => bed!.depth < 100)).toBe(true);
  });
  it("річка впоперек — та сама форма, повернута за течією", () => {
    const across: RiverPlan = { ...plan, center: [0, 2000], size: [60000, 9000] };
    expect([findFlowAxis(plan), findFlowAxis(across), findFlowAxis({ ...across, axis: 1 })]).toEqual([1, 0, 1]);
    for (const [along, aside] of [[-12000, 500], [3000, 2500], [21000, 4000]]) expect(findRiverDepth(across, along, aside)).toEqual(findRiverDepth(plan, aside, along));
  });
  it("вузький струмок не зникає", () => {
    for (let z = -28000; z < 28000; z += 1000) expect(measureAcross(z, { ...plan, size: [3000, 60000] }).length * 50).toBeGreaterThan(1200);
  });
});

describe("викопане русло", () => {
  const land = buildLand();
  const dug = merge(land, digRiver(land, plan));
  it("дно в руслі нижче за воду, а берег поза прямокутником не зрушив", () => {
    for (let z = -26000; z <= 26000; z += 2000) expect(Math.min(...Array.from({ length: 10 }, (_, index) => readAll(dug, -2000 + index * 1000, z)[0]))).toBeLessThan(-1200);
    for (let z = -30000; z <= 30000; z += 3000) expect([readAll(dug, -4000, z)[0], readAll(dug, 8000, z)[0]]).toEqual([0, 0]);
  });
  it("під високим берегом до води веде схил, а земля поза прямокутником і за кінцем русла ціла", () => {
    const low = { ...plan, surface: -1000 };
    const next = merge(land, digRiver(land, low));
    const banks = Array.from({ length: 50 }, (_, index) => readAll(next, -2000, index * 1000 - 25000)[0]);
    expect(banks.some((height) => height > -1000 && height < -200)).toBe(true);
    for (let z = -30000; z <= 30000; z += 3000) expect([readAll(next, -3000, z)[0], readAll(next, 7000, z)[0]]).toEqual([0, 0]);
    expect(readAll(next, 2000, 31000)[0]).toBe(0);
  });
  it("пагорб одразу за прямокутником води лишається цілим", () => {
    const hill = buildLand(() => "grass", 5000);
    const next = merge(hill, digRiver(hill, plan));
    for (let z = -30000; z <= 30000; z += 1000) expect([readAll(next, -3000, z)[0], readAll(next, 7000, z)[0]]).toEqual([5000, 5000]);
  });
  it("дно вкрите галькою, мілина піском, покладене навмисно лишається", () => {
    const paints = new Set(Array.from({ length: 60 }, (_, z) => Array.from({ length: 9 }, (_, x) => readCell(dug, x * 1000 - 2000, z * 1000 - 29500)!.paint)).flat());
    expect([...paints].sort()).toEqual(["grass", "gravel", "sand"]);
    const paved = buildLand(() => "cobble");
    expect(readCell(merge(paved, digRiver(paved, plan)), 2500, 500)!.paint).toBe("cobble");
  });
  it("глибше дно, викопане раніше, лишається, а плитки далеко від річки — ті самі", () => {
    const deep = buildLand(() => "grass", -5000);
    expect(merge(deep, digRiver(deep, plan)).map(({ heights }) => heights)).toEqual(deep.map(({ heights }) => heights));
    expect(dug.filter((tile, index) => tile === land[index]).length).toBeGreaterThanOrEqual(8);
  });
  it("губа порога мілка й нерівна, а земля під урвищем лишається", () => {
    const cliff = buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight: (_, z) => (z > 5000 ? -5000 : 0), findPaint: () => "grass" });
    const fallen = merge(cliff, digRiver(cliff, plan));
    const lip = Array.from({ length: 8 }, (_, index) => readAll(fallen, index * 1000 - 1000, 5000)[0]!).filter((height) => height < 0);
    expect(lip.length).toBeGreaterThanOrEqual(3);
    for (const height of lip) { expect(height).toBeGreaterThanOrEqual(-200 - 500); expect(height).toBeLessThanOrEqual(-200 - 200); }
    expect(Math.max(...lip) - Math.min(...lip)).toBeGreaterThan(80);
    expect(Math.min(...Array.from({ length: 10 }, (_, index) => readAll(fallen, index * 1000 - 2000, 1000)[0]!))).toBeLessThan(-1200);
    expect(readAll(fallen, 2000, 6000)[0]).toBe(-5000);
  });
  it("не рве спільний край плиток", () => {
    for (let z = -32000; z <= 32000; z += 500) expect(new Set(readAll(dug, 0, z)).size).toBe(1);
    for (let x = -4000; x <= 8000; x += 500) expect(new Set(readAll(dug, x, 0)).size).toBe(1);
  });
});
