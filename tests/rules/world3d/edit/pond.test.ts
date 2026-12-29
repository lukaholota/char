import { describe, expect, it } from "vitest";
import { digPond, findPondDepth, findShoreLevel, listCoveredPonds, measureDeepest, shapePond, strewPondRocks, type PondPlan } from "@/rules/world3d/edit/pond";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { readCell } from "@/rules/world3d/edit/trim";
import type { TerrainNode, TerrainPaint, WaterNode } from "@/rules/world3d/nodes";
import { isSteep, SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const plan = (change: Partial<PondPlan> = {}): PondPlan => ({ center: [0, 0], size: [20000, 14000], y: 0, above: 150, deep: 1524, style: "still", ...change });
const buildLand = (findHeight: (x: number, z: number) => number = () => 0, paint: TerrainPaint = "grass") =>
  buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint: () => paint });
const read = (tiles: readonly TerrainNode[], x: number, z: number) => findGroundHeight(tiles, x, z) ?? NaN;
const run = (tiles: readonly TerrainNode[], pond: PondPlan) => {
  const dug = digPond(tiles, pond);
  return tiles.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile);
};
const listSpots = ({ center: [x, z], size: [width, depth] }: PondPlan, step = 500) =>
  Array.from({ length: Math.floor(width / step) + 1 }, (_, column) => Array.from({ length: Math.floor(depth / step) + 1 }, (_, row) => [x - width / 2 + column * step, z - depth / 2 + row * step] as const)).flat();
const listWet = (pond: PondPlan) => {
  const shape = shapePond(pond);
  return listSpots(pond).filter(([x, z]) => shape.measure(x, z).inside > 0);
};
const TEN_PLACES = Array.from({ length: 10 }, (_, seed): [number, number] => [((seed * 2713) % 9000) - 4500, ((seed * 4177) % 9000) - 4500]);
/// Нахил крутішої з двох половин клітинки, як її малюють і як нею ходять.
const findCellSlope = (land: readonly TerrainNode[], x: number, z: number) => {
  const [a, b, c, d] = [[0, 0], [1000, 0], [0, 1000], [1000, 1000]].map(([dx, dz]) => read(land, x + dx, z + dz));
  return Math.max(Math.hypot(b - a, c - a), Math.hypot(d - c, d - b)) / 1000;
};
/// Відстань берега від середини в кожен бік, частка від вписаного овалу.
const listRims = (pond: PondPlan) => {
  const shape = shapePond(pond);
  return Array.from({ length: 48 }, (_, index) => {
    const [dx, dz] = [Math.cos((index / 48) * Math.PI * 2) * (pond.size[0] / 2), Math.sin((index / 48) * Math.PI * 2) * (pond.size[1] / 2)];
    const steps = Array.from({ length: 80 }, (_, step) => (step + 1) / 50);
    return steps.find((share) => shape.measure(pond.center[0] + dx * share, pond.center[1] + dz * share).inside <= 0) ?? Infinity;
  });
};
const countCapes = (rims: readonly number[]) => {
  const isCape = rims.map((rim) => rim < (Math.max(...rims) + Math.min(...rims)) / 2);
  return isCape.filter((is, index) => is && !isCape.at(index - 1)).length;
};

describe("обрис ставка", () => {
  it("нерівний: береги то ближчі, то дальші, і миси відрізають одну-дві затоки", () => {
    for (const center of [[0, 0], [9000, -4000], [-13000, 7000]] as const) {
      const rims = listRims(plan({ center: [...center] }));
      expect(Math.max(...rims) - Math.min(...rims)).toBeGreaterThan(0.2);
      expect(countCapes(rims)).toBeGreaterThanOrEqual(2);
    }
  });

  it("на іншому місці інший, на тому самому — той самий", () => {
    expect(listRims(plan())).toEqual(listRims(plan()));
    expect(listRims(plan({ center: [9000, -4000] }))).not.toEqual(listRims(plan()));
  });

  it("вода сягає кожного боку обведеного й не виходить за нього", () => {
    for (const center of [[0, 0], [9000, -4000], [-13000, 7000]] as const) {
      const pond = plan({ center: [...center] });
      const shape = shapePond(pond);
      const [xs, zs] = [listSpots(pond, 200).filter(([x, z]) => shape.measure(x, z).inside > 0)].flatMap((wet) => [wet.map(([x]) => x), wet.map(([, z]) => z)]);
      for (const [values, middle, side] of [[xs, center[0], 20000], [zs, center[1], 14000]] as const) {
        expect(Math.min(...values) - (middle - side / 2)).toBeLessThan(700);
        expect(middle + side / 2 - Math.max(...values)).toBeLessThan(700);
      }
      for (const [x, z] of [[-10400, 0], [10400, 0], [0, -7400], [0, 7400]]) expect(shape.measure(center[0] + x, center[1] + z).inside).toBeLessThanOrEqual(0);
    }
  });

  it("калюжа лишається цілою: миси зімкнули б її", () => {
    const rims = listRims(plan({ size: [4000, 3500] }));
    expect(Math.min(...rims)).toBeGreaterThan(0.75);
  });
});

describe("дно ставка", () => {
  it("з одного боку мілина, якою бродять, з протилежного глибшає швидше, а посередині пливуть", () => {
    const pond = plan();
    const shape = shapePond(pond);
    const depths = listWet(pond).map(([x, z]) => ({ ...shape.measure(x, z), depth: findPondDepth(shape, x, z) }));
    const beach = depths.filter(({ shoal, inside }) => shoal > 2000 && inside < 2000);
    expect(beach.length).toBeGreaterThan(5);
    for (const { depth } of beach) expect(depth).toBeLessThanOrEqual(400);
    const findShallowest = (isSide: (shoal: number) => boolean) => Math.min(...depths.filter(({ shoal, inside }) => isSide(shoal) && inside > 1500 && inside < 2500).map(({ depth }) => depth));
    expect(findShallowest((shoal) => shoal === 0)).toBeGreaterThan(400);
    expect(findShallowest((shoal) => shoal > 2500)).toBeLessThan(400);
    expect(findPondDepth(shape, 0, 0)).toBe(1524);
    expect(findPondDepth(shape, 40000, 0)).toBe(0);
  });

  it.each([[14000, 10000], [20000, 14000], [10000, 10000], [7000, 6000], [30000, 24000]])("ставок %i × %i: край не крутіший за 35°, убрід скрізь до 45°, а до води сходять полого", (width, depth) => {
    for (const above of [150, 1000]) for (const center of TEN_PLACES) {
      const pond = plan({ center, size: [width, depth], above, deep: 1524 });
      const land = run(buildLand(), pond);
      const shape = shapePond(pond);
      const surface = pond.y - above;
      let [steepest, wading, beach, lowest] = [0, 0, 0, Infinity];
      for (const [x, z] of listSpots({ ...pond, center: [0, 0], size: [44000, 38000] }, 1000)) {
        const middle = shape.measure(x + 500, z + 500).inside;
        if (Math.abs(middle) <= 600) steepest = Math.max(steepest, findCellSlope(land, x, z));
        if (middle > 0) wading = Math.max(wading, findCellSlope(land, x, z));
        const { inside } = shape.measure(x, z);
        if (inside >= 0) continue;
        const height = read(land, x, z) - surface;
        if (inside > -1000) beach = Math.max(beach, height);
        lowest = Math.min(lowest, height);
      }
      expect(beach).toBeLessThanOrEqual(150);
      expect(lowest).toBeGreaterThan(0);
      expect((Math.atan(steepest) * 180) / Math.PI).toBeLessThanOrEqual(35);
      expect(isSteep({ slope: wading })).toBe(false);
    }
  });

  it("ставок 7 × 6 м досить глибокий, щоб плисти, від 8 м майже досягає обраної глибини, а калюжа мілка", () => {
    const findDeepest = (size: [number, number], center: readonly [number, number]) => {
      const pond = plan({ size, center: [...center], deep: 1524 });
      return measureDeepest(run(buildLand(), pond), pond);
    };
    for (const center of TEN_PLACES) {
      expect(findDeepest([7000, 6000], center)).toBeGreaterThanOrEqual(1350);
      expect(findDeepest([8000, 8000], center)).toBeGreaterThan(1450);
      expect(findDeepest([4000, 3500], center)).toBeLessThan(1100);
      expect(findDeepest([4000, 3500], center)).toBeGreaterThan(500);
    }
  });

  it("викопане таке саме: посередині пливуть, з води виходять, а кути вищі за воду навіть над низиною", () => {
    for (const low of [0, -900]) {
      const land = run(buildLand(() => low), plan());
      expect(-150 - read(land, 0, 0)).toBeGreaterThan(SWIM_DEPTH_MM);
      for (const [x, z] of [[-10000, -7000], [10000, -7000], [10000, 7000], [-10000, 7000]]) expect(read(land, x, z)).toBeGreaterThan(-150);
    }
  });

  it.each([[[20000, 14000], 1000], [[20000, 14000], 2500], [[8000, 8000], 1500], [[26000, 12000], 2500]] as const)("ставок %j: берег на %i вищий за воду, та по ньому ходять скрізь, а земля далі лишається", (size, above) => {
    const pond = plan({ size: [...size], y: 1500, above });
    const land = run(buildLand(() => 1500), pond);
    const shape = shapePond(pond);
    const slopes = listSpots(plan({ size: [60000, 50000] }), 1000).flatMap(([x, z]) => {
      const corners = [[0, 0], [1000, 0], [0, 1000], [1000, 1000]].map(([dx, dz]) => [x + dx, z + dz] as const);
      if (corners.some(([cx, cz]) => shape.measure(cx, cz).inside > 0)) return [];
      const [a, b, c, d] = corners.map(([cx, cz]) => read(land, cx, cz));
      return [Math.max(Math.hypot(b - a, c - a), Math.hypot(d - c, d - b), Math.hypot(b - a, d - b), Math.hypot(d - c, c - a)) / 1000];
    });
    expect(slopes.length).toBeGreaterThan(1000);
    expect(slopes.some((slope) => slope > 0.3)).toBe(true);
    expect(slopes.filter((slope) => isSteep({ slope }))).toEqual([]);
    for (const [x, z] of [[-31000, 0], [0, 24000], [28000, 24000]]) expect(read(land, x, z)).toBe(1500);
  });
});

describe("рівень берега", () => {
  const area = { center: [0, 0], size: [20000, 14000] } as const;
  const measure = (land: readonly TerrainNode[], y: number) => findShoreLevel(land, [], { center: [...area.center], size: [...area.size], y, above: 150 });

  it("почали з підніжжя стіни: вода лягає на підлогу зали, і довкола неї не росте вал", () => {
    const land = buildLand((x, z) => (x < -8000 || z < -6000 ? 730 : 0), "rock");
    const level = measure(land, 730);
    expect(level).toBe(0);
    const dug = run(land, plan({ y: level }));
    for (const [x, z] of [[11000, 0], [0, 8000], [9500, 6500], [12000, 9000]]) expect(read(dug, x, z)).toBeLessThanOrEqual(0);
  });

  it("рівна земля лишає обраний рівень, з низини вода не підіймається, поза землею вирішує клік", () => {
    expect(measure(buildLand(() => 1500), 1500)).toBe(1500);
    expect(measure(buildLand((x) => (x < -8000 ? 200 : 1500)), 200)).toBe(200);
    expect(measure([], 640)).toBe(640);
  });

  const buildWater = (change: Partial<WaterNode> = {}): WaterNode => ({ id: "old", kind: "water", at: [0, -150, 0], yaw: 0, size: [20000, 1524, 14000], style: "still", ...change });

  it("той самий ставок викопали тричі: вода й береги лишилися на місці", () => {
    const pond = plan();
    let land = run(buildLand(), pond);
    const first = land;
    for (let turn = 0; turn < 2; turn += 1) {
      const y = findShoreLevel(land, [buildWater()], { ...pond, y: read(land, -10000, -7000) });
      expect(y).toBe(0);
      land = run(land, { ...pond, y });
    }
    for (const [x, z] of listSpots(plan({ size: [26000, 20000] }), 1000)) expect(Math.abs(read(land, x, z) - read(first, x, z))).toBeLessThanOrEqual(30);
  });

  it("чужа вода рівня не диктує: річка поруч, ставок осторонь", () => {
    const land = buildLand(() => 400);
    const others = [buildWater({ style: "river" }), buildWater({ at: [40000, -900, 0] })];
    expect(findShoreLevel(land, others, { ...plan(), y: 400 })).toBe(400);
  });

  it("прибирає лише воду, яку нова вкрила цілком", () => {
    const list = (change: Partial<WaterNode>) => listCoveredPonds([buildWater(change)], plan());
    expect(list({})).toEqual(["old"]);
    expect(list({ at: [300, -150, -300] })).toEqual(["old"]);
    expect(list({ size: [23000, 1524, 14000] })).toEqual([]);
    expect(list({ at: [6000, -150, 0] })).toEqual([]);
    expect(list({ style: "river" })).toEqual([]);
    expect(list({ yaw: 90 })).toEqual([]);
    expect(list({ isLocked: true })).toEqual([]);
  });
});

describe("озеро в печері", () => {
  /// Зала з насипом під стіною: майстер клацнув на насипі, вищому за підлогу на 700.
  const findHeight = (x: number) => (x < -9000 ? 7600 : x < -7000 ? 700 : 0);
  const cave = buildLand(findHeight, "rock");
  const rect = { center: [0, 0] as [number, number], size: [18_000, 12_000] as [number, number], y: 700 };

  it("вода лежить на підлозі, а не столом на висоті насипу, з якого обводили", () => {
    expect(findShoreLevel(cave, [], { ...rect, above: 150 })).toBe(0);
    expect(findShoreLevel(buildLand(() => 900), [], { ...rect, above: 150, y: 700 })).toBe(700);
    const land = run(cave, plan({ ...rect, y: 0, isInCave: true }));
    for (const [x, z] of [[8000, 5000], [8000, -5000], [12_000, 0]]) expect(Math.abs(read(land, x, z))).toBeLessThan(160);
  });

  it("край стрімкий лише під стіною: сама стіна стоїть, де стояла", () => {
    const [steep, gentle] = [true, false].map((isInCave) => run(cave, plan({ ...rect, y: 0, isInCave })));
    expect(read(steep, -11_000, 0)).toBeGreaterThan(7000);
    expect(read(gentle, -11_000, 0)).toBeLessThan(4000);
    for (const [x, z] of [[10_000, 0], [0, 7000], [0, -7000]]) expect(read(steep, x, z)).toBe(read(gentle, x, z));
  });

  it("валуни трьох розмірів стоять на третині берега, біля самої води, а мілина вільна", () => {
    const pond = plan({ ...rect, y: 0, isInCave: true });
    const strew = () => { let next = 0; return strewPondRocks(run(cave, pond), [], pond, (kind) => `${kind}-${next++}`); };
    const [rocks, shape] = [strew(), shapePond(pond)];
    expect(strew()).toEqual(rocks);
    expect(rocks.length).toBeGreaterThan(8);
    expect(Math.max(...rocks.map(({ scale }) => scale)) / Math.min(...rocks.map(({ scale }) => scale))).toBeGreaterThan(2.5);
    expect(new Set(rocks.map(({ at }) => Math.floor(((Math.atan2(at[2], at[0]) + Math.PI) / (Math.PI * 2)) * 12))).size).toBeLessThanOrEqual(8);
    for (const { at: [x, , z] } of rocks) {
      expect(Math.abs(shape.measure(x, z).inside)).toBeLessThan(1100);
      expect(shape.measure(x, z).shoal).toBeLessThan(300);
    }
  });

  it("озеро обвели вдруге, хай і не точно по старому: другого шару валунів немає", () => {
    const pond = plan({ ...rect, y: 0, isInCave: true });
    const land = run(cave, pond);
    let next = 0;
    const strew = (standing: ReturnType<typeof strewPondRocks>, change: Partial<PondPlan> = {}) => strewPondRocks(land, standing, { ...pond, ...change }, (kind) => `${kind}-${next++}`);
    const rocks = strew([]);
    expect(strew(rocks)).toEqual([]);
    expect(strew(rocks, { center: [300, -200] }).length).toBeLessThanOrEqual(rocks.length / 10);
  });
});

describe("покриття", () => {
  const listPaints = (land: readonly TerrainNode[], pond: PondPlan) => new Set(listWet(pond).map(([x, z]) => readCell(land, x, z)?.paint));

  it("мілина піщана, дно з галькою; багно болота й попіл лави — свої", () => {
    expect([...listPaints(run(buildLand(), plan()), plan())]).toEqual(expect.arrayContaining(["sand", "gravel"]));
    const marsh = listPaints(run(buildLand(), plan({ style: "marsh" })), plan());
    expect([marsh.has("mud"), marsh.has("sand"), marsh.has("gravel")]).toEqual([true, false, false]);
    expect([...listPaints(run(buildLand(), plan({ style: "lava" })), plan())]).toEqual(expect.arrayContaining(["ash", "rock"]));
  });

  it("дно не вилазить клітинкою на берег: галька лише там, де вся клітинка під водою", () => {
    for (const center of TEN_PLACES) {
      const pond = plan({ center });
      const land = run(buildLand(), pond);
      const beds = listSpots({ ...pond, center: [0, 0], size: [32000, 26000] }, 1000).filter(([x, z]) => readCell(land, x + 500, z + 500)?.paint === "gravel");
      expect(beds.length).toBeGreaterThan(50);
      for (const [x, z] of beds) expect(Math.max(...[[0, 0], [1000, 0], [0, 1000], [1000, 1000]].map(([dx, dz]) => read(land, x + dx, z + dz)))).toBeLessThan(-150);
    }
  });

  it("бруківку й скелю не перефарбовує, а землі поза ставком не чіпає зовсім", () => {
    for (const paint of ["cobble", "rock"] as const) expect([...listPaints(run(buildLand(undefined, paint), plan()), plan())]).toEqual([paint]);
    const land = buildLand();
    const dug = digPond(land, plan({ center: [-20000, -20000], size: [8000, 8000] }));
    expect(dug.length).toBeGreaterThan(0);
    expect(dug.length).toBeLessThan(land.length);
    const next = run(land, plan({ center: [-20000, -20000], size: [8000, 8000] }));
    expect(next.at(-1)).toBe(land.at(-1));
  });
});
