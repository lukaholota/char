import { describe, expect, it } from "vitest";
import { digCourse, planRiver, type RiverCourse, type RiverDraft } from "@/rules/world3d/edit/river-course";
import { findRiverBanks } from "@/rules/world3d/edit/riverbed";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import type { TerrainNode, WaterNode } from "@/rules/world3d/nodes";
import { SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const TALL = 6000;
const buildLand = (findHeight: (x: number, z: number) => number) => buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint: () => "grass" });
const draft = (from: [number, number], to: [number, number], y = 0): RiverDraft => ({ from, to, y, above: 600, deep: 1500 });
const read = (tiles: readonly TerrainNode[], x: number, z: number) => findGroundHeight(tiles, x, z) ?? NaN;
const run = (tiles: readonly TerrainNode[], river: RiverDraft, waters: WaterNode[] = []) => {
  const course = planRiver(tiles, waters, river);
  const dug = digCourse(tiles, course);
  return { course, land: tiles.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile) };
};
const north = buildLand((_, z) => (z < -14000 ? TALL : 0));

describe("річка через урвище", () => {
  const { course, land } = run(north, draft([-4000, -31000], [4000, 20000], TALL));
  const [upper, lower] = course.reaches;
  const [fall] = course.falls;

  it("ділиться на два плеса на рівні своїх берегів, а між ними падає водоспад на всю висоту", () => {
    expect([upper.surface, lower.surface]).toEqual([TALL - 600, -600]);
    expect([fall?.bottom, fall?.height, course.yaw]).toEqual([-600, TALL, 0]);
    expect(upper.center[1] + upper.size[1] / 2).toBeLessThan(fall?.center[1] ?? 0);
    expect(lower.center[1] + lower.size[1] / 2).toBe(20000);
  });

  it("поріг відкритий, а під водоспадом одразу глибоко: можна пірнути", () => {
    const [x, z] = fall?.center ?? [0, 0];
    expect(Math.max(...Array.from({ length: 26 }, (_, step) => read(land, x, z - step * 100)))).toBeLessThan(upper.surface - 200);
    expect(upper.surface - read(land, x, z - 2000)).toBeGreaterThan(200);
    expect(Math.min(...[1000, 2000, 3000].map((step) => read(land, x, z + step)))).toBeLessThan(lower.surface - SWIM_DEPTH_MM * 0.8);
  });

  it("завіса стоїть між берегами русла, і верхнє плесо ніде не висить над низиною", () => {
    const [left, right] = findRiverBanks(upper, upper.center[1] + upper.size[1] / 2);
    expect([fall?.width, fall?.center[0]]).toEqual([Math.round(right - left), Math.round((left + right) / 2)]);
    for (const x of [-4000, 4000]) for (let z = -31000; z <= upper.center[1] + upper.size[1] / 2; z += 500) expect(read(land, x, z)).toBeGreaterThan(upper.surface);
  });

  it("не залежить від того, з якого кінця вели: вода падає донизу", () => {
    expect(planRiver(north, [], draft([4000, 20000], [-4000, -31000]))).toEqual(course);
  });

  it("на кожен бік світу водоспад дивиться за течією", () => {
    const sides = [
      [(x: number) => (x < -14000 ? TALL : 0), [-31000, -4000], [20000, 4000], 90],
      [(x: number) => (x > 14000 ? TALL : 0), [31000, -4000], [-20000, 4000], 270],
      [(_: number, z: number) => (z > 14000 ? TALL : 0), [-4000, 31000], [4000, -20000], 180],
    ] as const;
    for (const [height, from, to, yaw] of sides) {
      const turned = planRiver(buildLand(height), [], draft([...from], [...to], TALL));
      expect([turned.yaw, turned.falls.map(({ height: tall }) => tall)]).toEqual([yaw, [TALL]]);
    }
  });
});

describe("де річка починається й закінчується", () => {
  it("почата під плато річка бʼє джерелом на ньому, а не прорізає каньйон", () => {
    const plateau = buildLand((_, z) => (z < -14000 && z > -29000 ? TALL : 0));
    const { course: { reaches: [upper], isCut }, land } = run(plateau, draft([-4000, -31000], [4000, 20000]));
    expect([upper.surface, isCut]).toEqual([TALL - 600, true]);
    expect(upper.center[1] - upper.size[1] / 2).toBeGreaterThan(-28000);
    expect(Math.min(...Array.from({ length: 13 }, (_, step) => read(land, 0, -28000 + step * 1000)))).toBeGreaterThan(upper.surface - 1600);
  });

  it("доведена лише до краю урвища дістає внизу плесо, куди падає", () => {
    const { reaches, falls } = planRiver(north, [], draft([-4000, -31000], [4000, -14500], TALL));
    expect(falls.map(({ height }) => height)).toEqual([TALL]);
    expect([reaches[1].size[1], reaches[1].axis]).toEqual([4000, 1]);
  });

  it("берег навскіс: поріг стає там, де високо по всій ширині", () => {
    const { reaches: [upper] } = planRiver(buildLand((x, z) => (z < -14000 + x ? TALL : 0)), [], draft([-4000, -31000], [4000, 20000], TALL));
    expect(upper.center[1] + upper.size[1] / 2).toBeLessThan(-17000);
  });
});

describe("схил, уступи й пагорби", () => {
  const bothWays = (tiles: readonly TerrainNode[]) => [draft([-4000, -30000], [4000, 30000]), draft([-4000, 30000], [4000, -30000])].map((river) => run(tiles, river));
  /// Наскільки береги вищі за воду вздовж усіх плес.
  const listBanks = (tiles: readonly TerrainNode[], { reaches }: RiverCourse) => reaches.flatMap(({ center: [x, z], size: [width, length], surface }) =>
    [-1, 1].flatMap((side) => Array.from({ length: 21 }, (_, step) => read(tiles, x + (side * width) / 2, z - length / 2 + (length * step) / 20) - surface)));

  it.each([
    ["пологий схил", buildLand((_, z) => Math.round(z * -0.15)), 8],
    ["низький уступ", buildLand((_, z) => (z < 0 ? 1200 : 0)), 2],
    ["три уступи", buildLand((_, z) => (z < -14000 ? 6000 : z < -7000 ? 3500 : z < 0 ? 1500 : 0)), 4],
    ["хвилясту землю", buildLand((x, z) => Math.round(900 * Math.sin(x / 7000) * Math.cos(z / 9000))), 1],
  ] as const)("%s долає сходинками, хоч би звідки вели: вода не вища за берег і не врізана глибше метра", (_, tiles, count) => {
    const [there, back] = bothWays(tiles);
    expect(back.course.reaches.map(({ surface }) => surface).toSorted((a, b) => b - a)).toEqual(there.course.reaches.map(({ surface }) => surface).toSorted((a, b) => b - a));
    for (const { course: { reaches, falls, isCut } } of [there, back]) {
      expect([reaches.length, falls.length, isCut]).toEqual([count, count - 1, false]);
      for (const { height } of falls) expect(height).toBeGreaterThanOrEqual(500);
      const banks = listBanks(tiles, { reaches, falls, isCut, yaw: 0 });
      expect(Math.min(...banks)).toBeGreaterThanOrEqual(600);
      expect(Math.max(...banks)).toBeLessThan(600 + 1050);
    }
  });

  it.each([0.04, 0.06, 0.08])("на схилі %d вода не лишає наостанок дрібного уступу", (slope) => {
    for (const { course: { falls } } of bothWays(buildLand((_, z) => Math.round(z * -slope)))) expect(Math.min(...falls.map(({ height }) => height))).toBeGreaterThanOrEqual(500);
  });

  it("під кожним водоспадом чаша, глибша за русло", () => {
    for (const { course: { reaches, falls }, land } of bothWays(buildLand((_, z) => (z < -14000 ? 6000 : z < -7000 ? 3500 : z < 0 ? 1500 : 0)))) {
      falls.forEach(({ center: [x, z], bottom }, index) => {
        const way = Math.sign(reaches[index + 1].center[1] - z);
        expect(bottom - Math.min(...[500, 1000, 1500].map((step) => read(land, x, z + way * step)))).toBeGreaterThan(1550);
      });
    }
  });

  it("крізь пагорб сама не пробивається і каже про це", () => {
    const tiles = buildLand((_, z) => (z > -4000 && z < 4000 ? 3000 : 0));
    for (const { course, land } of bothWays(tiles)) {
      expect(course.isCut).toBe(true);
      expect(Math.max(...listBanks(tiles, course))).toBeLessThan(600 + 1050);
      expect(Math.min(read(land, -12000, 0), read(land, 12000, 0))).toBe(3000);
    }
  });

  it("землі поза обведеним не торкається", () => {
    const { land } = run(north, draft([-4000, -31000], [4000, 20000], TALL));
    for (let z = -31000; z <= 31000; z += 1000) for (const x of [-7000, 7000]) expect(read(land, x, z)).toBe(read(north, x, z));
  });
});

describe("де водоспаду не місце", () => {
  const whole = (tiles: readonly TerrainNode[], river: RiverDraft) => {
    const { reaches, falls, yaw, isCut } = planRiver(tiles, [], river);
    expect([reaches.length, falls, isCut]).toEqual([1, [], false]);
    return { ...reaches[0], yaw };
  };
  it("на рівному річка лишається однією й тече туди, куди її вели", () => {
    expect(whole(buildLand(() => 0), draft([4000, 20000], [-4000, -20000]))).toEqual({ center: [0, 0], size: [8000, 40000], surface: -600, deep: 1500, axis: 1, open: [], yaw: 180 });
  });
  it("без землі під собою лишається такою, як намалювали", () => {
    expect(whole([], draft([-4000, -30000], [4000, 30000])).size).toEqual([8000, 60000]);
  });
  it("короткий мазок і мазок поза землею дають справжнє плесо, а не нульове чи нечислове", () => {
    const strokes = [[[0, 0], [600, 500]], [[-500, -15000], [500, -13500]], [[-3000, -14400], [3000, -13600]], [[31900, 0], [33000, 1500]], [[60000, 60000], [60600, 61500]], [[60000, 60000], [64000, 90000]]] as const;
    for (const tiles of [north, buildLand((_, z) => Math.round(z * -0.3)), []]) for (const [from, to] of strokes) {
      const course = planRiver(tiles, [], draft([...from], [...to]));
      expect([course.reaches.length, course.falls]).toEqual([1, []]);
      const [{ center, size, surface }] = course.reaches;
      expect([...center, surface].every(Number.isFinite)).toBe(true);
      expect(Math.min(...size)).toBeGreaterThanOrEqual(500);
      expect(digCourse(tiles, course).flatMap(({ heights }) => heights).every(Number.isFinite)).toBe(true);
    }
  });
  it("над урвищем замало річки, щоб починати її там: бʼє вже під ним", () => {
    expect(whole(north, draft([-4000, -15000], [4000, 20000], TALL)).surface).toBe(-600);
  });
});

describe("річка і вода, що вже є", () => {
  const pondLand = (top: number) => buildLand((x, z) => (z < -14000 ? top : Math.abs(x) < 9000 && z > -12000 && z < 6000 ? -2400 : 0));
  const pond: WaterNode = { id: "pond", kind: "water", at: [0, -800, -3000], yaw: 0, size: [20000, 1500, 20000], style: "still" };
  const river = draft([-4000, -31000], [4000, 1000], TALL);

  it("водоспад падає в ставок на рівні його води, і річка в ньому не тягнеться другою поверхнею", () => {
    const { course: { reaches: [upper, lower], falls: [fall] }, land } = run(pondLand(TALL), river, [pond]);
    expect([upper.surface, lower.surface, fall?.bottom]).toEqual([TALL - 600, -800, -800]);
    expect(lower.center[1] + lower.size[1] / 2).toBeLessThan(-10000);
    for (let z = lower.center[1] - lower.size[1] / 2 + 1500; z < 0; z += 500) expect(read(land, 0, z)).toBeLessThan(-800 - 300);
  });

  it("рівнинна річка доходить до ставка й спиняється, а витікає з нього на його рівні", () => {
    const flat = pondLand(0);
    const into = planRiver(flat, [pond], draft([-3000, -31000], [3000, 0]));
    expect(into.reaches[0].open).toEqual([1]);
    expect(into.reaches[0].center[1] + into.reaches[0].size[1] / 2).toBeLessThan(-10000);
    const out = planRiver(flat, [pond], draft([-3000, 0], [3000, 30000], -2400));
    expect([out.reaches[0].surface, out.reaches[0].open]).toEqual([-800, [-1]]);
    expect(out.reaches[0].center[1] - out.reaches[0].size[1] / 2).toBeGreaterThan(4500);
  });

  it("річка, намальована цілком по воді, лишається такою, як її вели", () => {
    expect(planRiver(pondLand(0), [pond], draft([-2000, -9000], [2000, 4000])).reaches[0].size).toEqual([4000, 13000]);
  });
});
