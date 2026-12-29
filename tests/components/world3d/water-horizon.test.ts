import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { isSameWater } from "@/components/games/world3d/water-edits";
import { bakeHorizon, HORIZON_WAYS } from "@/components/games/world3d/water-horizon";
import { buildWaterSurface } from "@/components/games/world3d/water-surface";
import type { WaterNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const [EAST, WEST] = [0, 4];
const SIDE = 13;
const layGround = (findHeight: (x: number, z: number) => number) =>
  readGround(buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [2, 2], side: 32, cell: 1000, findHeight, findPaint: () => "grass" }));
const drain = <T>(steps: Generator<unknown, T>) => {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
};
/// Вода 6 × 6 м із центром у нулі, вузол кожні пів метра.
const bakePond = (findHeight: (x: number, z: number) => number) => {
  const horizon = drain(bakeHorizon({ columns: SIDE, rows: SIDE, step: 0.5, findSpot: (index) => ({ x: (index % SIDE) / 2 - 3, z: Math.floor(index / SIDE) / 2 - 3 }), isDrawn: () => true }, 0, layGround(findHeight)));
  return (column: number, row: number, way: number) => horizon[(row * SIDE + column) * HORIZON_WAYS + way] / 255;
};
const cliff = (x: number) => (x >= 10000 ? 4000 : -1000);

describe("обрій навколо води", () => {
  it("урвище закриває небо на свій справжній кут, а відкритий бік лишається небом", () => {
    const readHorizon = bakePond(cliff);
    expect(Math.abs(readHorizon(6, 6, EAST) - 4 / Math.hypot(4, 10))).toBeLessThan(0.03);
    expect(readHorizon(6, 6, WEST)).toBe(0);
  });

  it("поступово вищає до урвища, без сходинок між вершинами", () => {
    const readHorizon = bakePond(cliff);
    const line = Array.from({ length: SIDE }, (_, column) => readHorizon(column, 6, EAST));
    line.slice(1).forEach((rise, at) => {
      expect(rise).toBeGreaterThanOrEqual(line[at] - 0.01);
      expect(rise - line[at]).toBeLessThan(0.05);
    });
  });

  it("річка за край карти коштує стільки ж, скільки річка всередині неї", () => {
    const countReads = (length: number) => {
      const ground = layGround(cliff);
      let reads = 0;
      const counted = { ...ground, findHeight: (x: number, z: number) => { reads += 1; return ground.findHeight(x, z); } };
      drain(buildWaterSurface({ node: { id: "river", kind: "water", style: "river", at: [0, 0, 0], yaw: 0, size: [10000, 1000, length] }, ground: counted, speed: 1, falls: [], brinks: [], obstacles: [] }));
      return reads;
    };
    expect(countReads(64000)).toBeLessThan(countReads(60000) * 1.3);
  });

  it("за краєм землі небо відкрите", () => {
    expect(bakePond(() => -1000)(0, 0, WEST)).toBe(0);
  });
});

describe("далека правка землі", () => {
  const POND: WaterNode = { id: "pond", kind: "water", style: "still", at: [0, 0, 0], yaw: 0, size: [6000, 1000, 6000] };
  const pour = (hill: number, nodes = [POND]) => ({ nodes, ground: layGround((x, z) => (x === 20000 && z === 0 ? hill : -1000)) });

  it("пагорб, що встав над водою, перебудовує її відбиття", () => {
    expect(isSameWater(pour(-1000), pour(5000))).toBe(false);
    expect(isSameWater(pour(5000), pour(-1000))).toBe(false);
  });

  it("яма, купина й усе, що нижче за водоспад, води не чіпають", () => {
    expect(isSameWater(pour(-1000), pour(-3000))).toBe(true);
    expect(isSameWater(pour(-1000), pour(300))).toBe(true);
    const fall: WaterNode[] = [{ ...POND, style: "fall" }];
    expect(isSameWater(pour(-1000, fall), pour(5000, fall))).toBe(true);
  });
});
