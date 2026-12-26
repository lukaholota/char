import { describe, expect, it } from "vitest";
import { opensNewWay } from "@/rules/world3d/edit/climb";
import type { TerrainNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

/// Низ, стіна на одну клітинку й верх; ramp — де вздовж стіни лежить похилий насип.
const buildCliff = (ramp?: { from: number; to: number; run: number }): TerrainNode[] =>
  buildTerrainTiles({
    corner: [-16000, 0, -16000], tiles: [2, 2], side: 16, cell: 1000, findPaint: () => "grass",
    findHeight: (x, z) => {
      const run = ramp && z >= ramp.from && z <= ramp.to ? ramp.run : 1000;
      return Math.round(4000 * Math.min(1, Math.max(0, (x + run) / run)));
    },
  });
const cliff = buildCliff();

describe("новий підйом", () => {
  it("насип крізь стіну відкриває верх, крутий насип і вузька щілина — ні", () => {
    expect(opensNewWay(cliff, buildCliff({ from: -3000, to: 3000, run: 8000 }))).toBe(true);
    expect(opensNewWay(cliff, buildCliff({ from: -3000, to: 3000, run: 2000 }))).toBe(false);
    expect(opensNewWay(cliff, buildCliff({ from: 0, to: 0, run: 8000 }))).toBe(false);
  });
  it("підйом, що вже був, новим не є", () => {
    expect(opensNewWay(buildCliff({ from: -3000, to: 3000, run: 8000 }), buildCliff({ from: -2000, to: 6000, run: 8000 }))).toBe(false);
  });
  it("клаптик посеред стіни не рахується місцем", () => {
    const withNook = (heights: (x: number, z: number) => number) => buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [2, 2], side: 16, cell: 1000, findPaint: () => "grass", findHeight: heights });
    const isNook = (x: number, z: number) => x >= 0 && x <= 3000 && z >= 0 && z <= 3000;
    expect(opensNewWay(withNook((x, z) => (isNook(x, z) ? 3000 : 0)), withNook((x, z) => (isNook(x, z) ? 200 : 0)))).toBe(false);
  });
  it("незмінена земля нічого не відкриває", () => expect(opensNewWay(cliff, cliff)).toBe(false));
});
