import { describe, expect, it } from "vitest";
import { digRiver, findClosedTip, findFlowAxis, findRiverBanks, findRiverDepth, traceRiverBanks, type RiverPlan } from "@/rules/world3d/edit/riverbed";
import type { TerrainNode, TerrainPaint } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { readCell } from "@/rules/world3d/edit/trim";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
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
    for (let z = -25000; z <= 25000; z += 1000) expect(measureAcross(z, { ...plan, size: [3000, 60000] }).length * 50).toBeGreaterThan(1200);
  });
});

describe("звивистість", () => {
  const strait: RiverPlan = { ...plan, size: [4500, 60000] };
  const winding: RiverPlan = { ...strait, size: [4500 + 2 * 3000, 60000], swing: 3000 };
  const marks = Array.from({ length: 41 }, (_, index) => index * 1000 - 20000);
  const findMiddles = (river: RiverPlan) => marks.map((z) => findRiverBanks(river, z)).map(([left, right]) => (left + right) / 2);
  const measureSpread = (values: readonly number[]) => Math.max(...values) - Math.min(...values);

  it("без поля русло те саме, що й раніше, до останнього міліметра", () => {
    const listBanks = (river: RiverPlan) => [-22000, -9000, 0, 7000, 15000, 22000].map((z) => findRiverBanks(river, z).map(Math.round));
    const listDepths = (river: RiverPlan) => [-22000, -9000, 0, 7000, 15000].map((z) => Math.round(findRiverDepth(river, 2000, z)?.depth ?? -1));
    expect(listBanks(plan)).toEqual([[-424, 3850], [-1311, 2540], [-628, 4926], [1216, 5095], [-455, 5243], [-1325, 3823]]);
    expect(listDepths(plan)).toEqual([1600, 212, 1043, 251, 1600]);
    expect(listBanks(strait)).toEqual([[538, 2626], [1071, 3005], [716, 3430], [1028, 2924], [619, 3403], [855, 3370]]);
    expect(listDepths(strait)).toEqual([342, 1600, 582, 1600, 1299]);
    expect(findRiverBanks({ ...strait, swing: 0 }, 0)).toEqual(findRiverBanks(strait, 0));
  });
  it("вузький струмок відходить убік на задане й лишається вузьким", () => {
    expect(measureSpread(findMiddles(strait))).toBeLessThan(1500);
    expect(measureSpread(findMiddles(winding))).toBeGreaterThan(5000);
    const widths = marks.map((z) => findRiverBanks(winding, z)).map(([left, right]) => right - left);
    expect(Math.min(...widths)).toBeGreaterThan(1500);
    expect(Math.max(...widths)).toBeLessThan(4500 * 1.6);
  });
  it("повертає плавно, не крутіше ніж навскіс, і не виходить за смугу води", () => {
    const middles = findMiddles(winding);
    middles.slice(1).forEach((middle, index) => expect(Math.abs(middle - middles[index])).toBeLessThan(1500));
    for (const z of marks) for (const bank of findRiverBanks(winding, z)) expect(Math.abs(bank - 2000)).toBeLessThanOrEqual(winding.size[0] / 2);
  });
});

describe("кінець русла", () => {
  const findWidth = (river: RiverPlan, z: number) => { const [left, right] = findRiverBanks(river, z); return right - left; };
  it("замкнений звужується, а останній метр уже берег", () => {
    const widths = [25000, 26500, 27500, 28300].map((z) => findWidth(plan, z));
    widths.slice(1).forEach((width, index) => expect(width).toBeLessThan(widths[index] * 0.9));
    for (const side of [1, -1]) expect(measureAcross(side * 28900)).toEqual([]);
  });
  it("відкритий лишається на всю ширину й глибину до самого краю", () => {
    const open: RiverPlan = { ...plan, open: [1] };
    for (const z of [29900, 30000, 30100]) expect(findWidth(open, z)).toBeGreaterThan(2000);
    expect(Math.max(...measureAcross(29900, open).map(({ bed }) => bed!.depth))).toBeGreaterThan(1300);
    expect(measureAcross(-28900, open)).toEqual([]);
  });
  it("за водою берег підіймається схилом, а не стінкою", () => {
    const land = buildLand();
    const low: RiverPlan = { ...plan, surface: -1500 };
    const dug = merge(land, digRiver(land, low));
    const [left, right] = findRiverBanks(low, 28000);
    const x = Math.round((left + right) / 2 / 1000) * 1000;
    const heights = [28000, 29000, 30000].map((z) => readAll(dug, x, z)[0] ?? NaN);
    expect(heights[1]).toBeGreaterThan(-1500);
    expect(heights[1]).toBeLessThan(-300);
    expect(heights[2]).toBe(0);
  });
  it("на самій середині кінця земля теж підіймається над водою, а не лишається врівень", () => {
    const land = buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [8, 8], side: 16, cell: 500, findHeight: () => 0, findPaint: () => "grass" });
    const low: RiverPlan = { ...plan, surface: -1500 };
    const [left, right] = findRiverBanks(low, 29500);
    expect(readAll(merge(land, digRiver(land, low)), Math.round((left + right) / 1000) * 500, 29500)[0]).toBeGreaterThan(-1500 + 450);
  });
  it("лінії берегів сходяться там, де кінчається вода, і тягнуться до краю відкритого кінця", () => {
    const [left, right] = traceRiverBanks({ ...plan, open: [1] });
    expect(left.length).toBe(right.length);
    expect(left.at(-1)?.[1]).toBe(30000);
    expect(left[0][1]).toBeGreaterThan(-29000);
    left.forEach(([x, z], index) => expect([x, right[index][0]]).toEqual(findRiverBanks({ ...plan, open: [1] }, z)));
    const across = traceRiverBanks({ ...plan, center: [0, 2000], size: [60000, 9000], open: [1] });
    expect(across).toEqual([left, right].map((bank) => bank.map(([x, z]) => [z, x])));
  });
});

describe("викопане русло", () => {
  const land = buildLand();
  const dug = merge(land, digRiver(land, plan));
  it("дно в руслі нижче за воду, а берег поза прямокутником не зрушив", () => {
    for (let z = -22000; z <= 22000; z += 2000) expect(Math.min(...Array.from({ length: 10 }, (_, index) => readAll(dug, -2000 + index * 1000, z)[0]))).toBeLessThan(-1200);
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

describe("нерівна ширина", () => {
  const uneven: RiverPlan = { ...plan, isUneven: true };
  const stream: RiverPlan = { ...uneven, size: [4500, 60000] };
  const marks = Array.from({ length: 81 }, (_, index) => index * 500 - 20000);
  const listWidths = (river: RiverPlan) => marks.map((z) => findRiverBanks(river, z)).map(([left, right]) => right - left);
  const findMark = (river: RiverPlan, choose: (...values: number[]) => number) => { const widths = listWidths(river); return marks[widths.indexOf(choose(...widths))]; };
  const sum = (river: RiverPlan) => marks.flatMap((z) => findRiverBanks(river, z)).reduce((total, bank) => (total * 31 + Math.round(bank) + 1_000_000) % 1_000_003, 7);

  it("те саме місце дає те саме русло, інше місце — інше", () => {
    expect([sum(uneven), sum(stream)]).toEqual([802229, 44406]);
    expect(sum({ ...uneven, center: [9000, 0] })).not.toBe(sum(uneven));
  });
  it("широкі місця хоч удвічі ширші за вузькі, а між ними ширина міняється плавно", () => {
    for (const river of [uneven, stream]) {
      const widths = listWidths(river);
      expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(2);
      expect(Math.min(...widths)).toBeGreaterThan(1200);
      widths.slice(1).forEach((width, index) => expect(Math.abs(width - widths[index])).toBeLessThan(river.size[0] * 0.1));
    }
  });
  it("і найширше місце лишається в смузі: міст на всю смугу дістає до обох берегів", () => {
    for (const swing of [0, 2500]) {
      const river: RiverPlan = { ...stream, size: [4500 + swing * 2, 60000], swing };
      const [left, right] = findRiverBanks(river, findMark(river, Math.max));
      expect([left > 2000 - river.size[0] / 2, right < 2000 + river.size[0] / 2]).toEqual([true, true]);
    }
  });
  it("неглибокий струмок перейти вбрід і в найвужчому, і в найширшому місці", () => {
    const shallow: RiverPlan = { ...stream, deep: 900 };
    const land = buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [8, 8], side: 16, cell: 500, findHeight: () => 0, findPaint: () => "grass" });
    const space = buildWorldSpace([...merge(land, digRiver(land, shallow)), { id: "water", kind: "water", at: [2000, shallow.surface, 0], yaw: 0, size: [4500, 900, 60000], style: "river" }]);
    for (const z of [findMark(shallow, Math.min), findMark(shallow, Math.max)]) {
      const found = findWorldPath(space, { from: [-3000, 0, z], goal: [7000, 0, z], body: { radius: 380, height: 1800 }, mode: "walk", maxCostMm: 25_000 });
      expect(found.ok).toBe(true);
    }
  });
  it("вузький струмок теж гуляє в ширині хоч на чверть в обидва боки", () => {
    const widths = listWidths({ ...uneven, center: [0, 0], size: [3000, 60000] });
    const mean = widths.reduce((total, width) => total + width, 0) / widths.length;
    expect(Math.min(...widths) / mean).toBeLessThan(0.76);
    expect(Math.max(...widths) / mean).toBeGreaterThan(1.24);
  });
  it("обидва береги нерівного струмка відходять убік: жоден не лежить лінійкою, хоч де його провести", () => {
    for (let spot = 0; spot < 16; spot++) {
      const river: RiverPlan = { ...uneven, center: [spot * 3100, 0], size: [4572, 60000] };
      const marks = Array.from({ length: 176 }, (_, index) => findRiverBanks(river, index * 250 - 22000));
      for (const side of [0, 1]) {
        const mean = marks.reduce((total, banks) => total + banks[side], 0) / marks.length;
        const spread = Math.sqrt(marks.reduce((total, banks) => total + (banks[side] - mean) ** 2, 0) / marks.length);
        expect(spread).toBeGreaterThan(330);
      }
    }
  });
  it("замкнені кінці звужуються й міліють разом: у викопаній землі біля витоку брід, далі — ні, а біля відкритого краю глибоко", () => {
    const river: RiverPlan = { ...stream, deep: 1800 };
    const findDeepest = (from: RiverPlan, z: number) => Math.max(...Array.from({ length: 46 }, (_, index) => findRiverDepth(from, index * 100 - 250, z)?.depth ?? 0));
    for (const side of [-1, 1]) {
      const depths = [1000, 1700, 2700, 3700, 4700, 6500].map((far) => findDeepest(river, side * (30000 - far)));
      expect(depths).toEqual([...depths].sort((one, two) => one - two));
      expect([depths[0], depths[1] < 100, depths[2] < 600, depths[5]]).toEqual([0, true, true, 1800]);
      expect(findDeepest({ ...river, open: [side as 1 | -1] }, side * 29000)).toBe(1800);
      expect(findDeepest({ ...river, isUneven: false }, side * 27300)).toBeGreaterThan(1600);
    }
    const land = buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [8, 8], side: 16, cell: 500, findHeight: () => 0, findPaint: () => "grass" });
    const space = buildWorldSpace([...merge(land, digRiver(land, river)), { id: "water", kind: "water", at: [2000, river.surface, 0], yaw: 0, size: [4500, 1800, 60000], style: "river" }]);
    const isFord = (z: number) => findWorldPath(space, { from: [-1500, 0, z], goal: [5500, 0, z], body: { radius: 380, height: 1800 }, mode: "walk", maxCostMm: 12_000 }).ok;
    expect([isFord(-26500), isFord(0), isFord(26500)]).toEqual([true, false, true]);
  });
  it("місце, де починається вода, є лише в замкненого кінця", () => {
    expect([findClosedTip(plan, -1), findClosedTip(plan, 1), findClosedTip({ ...plan, open: [-1] }, -1)]).toEqual([-28800, 28800, null]);
  });
});
