import { describe, expect, it } from "vitest";
import { bendPoint, findBend, findGrottoAway, GROTTO_REACH_MM, planGrottoes } from "@/rules/world3d/edit/cave-shape";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const land = buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "rock" });
const hall = (x: number, z: number, rx: number, rz: number) => ({ x, z, rx, rz });

describe("стіни печери нерівні", () => {
  it("край гуляє, але лише від місця у світі й не далі за дозволене", () => {
    const shifts = Array.from({ length: 80 }, (_, index) => bendPoint(index * 700 - 28000, 4000, 1400)[1] - 4000);
    expect(shifts).toEqual(Array.from({ length: 80 }, (_, index) => bendPoint(index * 700 - 28000, 4000, 1400)[1] - 4000));
    expect(Math.max(...shifts) - Math.min(...shifts)).toBeGreaterThan(900);
    expect(Math.max(...shifts.map(Math.abs))).toBeLessThanOrEqual(1400);
  });
  it("вузький хід гнеться менше за залу, тож середина завжди вільна", () => {
    for (const reach of [750, 1500, 3000, 9000]) expect(findBend(reach)).toBeLessThan(reach / 2);
    expect(findBend(9000)).toBe(1400);
  });
});

describe("гроти", () => {
  it("що більша зала, то їх більше, усі сидять у стіні й не виходять за склепіння", () => {
    const [medium, large] = [hall(0, 0, 6000, 5000), hall(0, 0, 14000, 12000)].map((shape) => ({ shape, grottoes: planGrottoes(shape, land) }));
    expect(medium.grottoes.length).toBeGreaterThanOrEqual(2);
    expect(large.grottoes.length).toBeGreaterThan(medium.grottoes.length);
    for (const { shape, grottoes } of [medium, large]) for (const { x, z, radius } of grottoes) {
      const share = Math.hypot(x / shape.rx, z / shape.rz);
      expect(share).toBeLessThan(1.05);
      expect(share + radius / Math.min(shape.rx, shape.rz)).toBeGreaterThan(1.05);
      expect(Math.abs(x) + radius).toBeLessThanOrEqual(shape.rx + GROTTO_REACH_MM + 1);
      expect(Math.abs(z) + radius).toBeLessThanOrEqual(shape.rz + GROTTO_REACH_MM + 1);
    }
  });
  it("у кожної зали свої, а в тієї самої ті самі", () => {
    expect(planGrottoes(hall(0, 0, 6000, 5000), land)).toEqual(planGrottoes(hall(0, 0, 6000, 5000), land));
    const spread = (x: number) => planGrottoes(hall(x, 0, 6000, 5000), land).map((grotto) => Math.round(grotto.x - x));
    expect(spread(9000)).not.toEqual(spread(0));
  });
  it("мала зала їх не має, а край світу жодного не прорубає назовні", () => {
    expect(planGrottoes(hall(0, 0, 3000, 5000), land)).toEqual([]);
    const near = planGrottoes(hall(25500, 0, 6000, 6000), land);
    expect(near.length).toBeLessThan(planGrottoes(hall(25500, 0, 6000, 6000), buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [6, 4], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "rock" })).length);
    for (const { x } of near) expect(x).toBeLessThan(32000 - 3600);
  });
  it("відстань відʼємна всередині грота й нескінченна, коли гротів немає", () => {
    expect(findGrottoAway([{ x: 0, z: 0, radius: 1500 }, { x: 9000, z: 0, radius: 1000 }], 8500, 0)).toBe(-500);
    expect(findGrottoAway([], 0, 0)).toBe(Infinity);
  });
});
