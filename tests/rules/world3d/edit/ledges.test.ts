import { describe, expect, it } from "vitest";
import { carveLedges } from "@/rules/world3d/edit/ledges";
import { buildVertexReader, sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import { readCell } from "@/rules/world3d/edit/trim";
import type { TerrainNode, TerrainPaint } from "@/rules/world3d/nodes";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { isSteep } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const buildLand = (findHeight: (x: number, z: number) => number, paint: TerrainPaint = "grass") =>
  buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint: () => paint });
/// Рівний схил уздовж x між двома площинами: rise — підйом на метр.
const buildSlope = (rise: number, height: number, paint?: TerrainPaint) => buildLand((x) => Math.round(Math.min(height, Math.max(0, x * rise))), paint);
const flat = buildLand(() => 0);
const readAll = (tiles: readonly TerrainNode[], x: number, z: number) => tiles.map((tile) => findTerrainHeight(tile, x, z)).filter((height) => height !== null);
const read = (tiles: readonly TerrainNode[], x: number, z: number) => readAll(tiles, x, z)[0];
const listChanged = (before: readonly TerrainNode[], after: readonly TerrainNode[]) => after.filter((tile, index) => tile !== before[index]).map(({ id }) => id);
const listCells = (tiles: readonly TerrainNode[]) => tiles.flatMap(({ at }) => Array.from({ length: 256 }, (_, index) => {
  const [x, z] = [at[0] + (index % 16) * 1000 + 500, at[2] + Math.floor(index / 16) * 1000 + 500];
  return { x, z, ...readCell(tiles, x, z)! };
}));
const cliff = carveLedges(flat, buildSlope(1.6, 9000));

describe("уступи на кручі", () => {
  it("на стіні чергуються полиці й стрімкі ділянки", () => {
    const steps = [-20000, -9000, 3000, 14000, 25000].flatMap((z) => Array.from({ length: 5 }, (_, x) => read(cliff, (x + 1) * 1000, z) - read(cliff, x * 1000, z)));
    expect(steps.filter((step) => step < 900).length).toBeGreaterThan(2);
    expect(steps.filter((step) => step > 2200).length).toBeGreaterThan(2);
  });
  it("полиця не йде суцільною сходинкою вздовж усієї стіни", () => {
    const spreads = [1000, 2000, 3000, 4000, 5000].map((x) => {
      const heights = Array.from({ length: 50 }, (_, index) => read(cliff, x, -25000 + index * 1000));
      return Math.max(...heights) - Math.min(...heights);
    });
    expect(Math.min(...spreads)).toBeGreaterThan(400);
    expect(Math.max(...spreads)).toBeGreaterThan(1200);
  });
  it("не вища й не глибша за саму кручу, а верх і підошва стоять на місці", () => {
    for (const { heights } of cliff) for (const height of heights) expect(height >= 0 && height <= 9000).toBe(true);
    for (let z = -30000; z < 32000; z += 4000) expect([read(cliff, -4000, z), read(cliff, 9000, z)]).toEqual([0, 9000]);
  });
  it("прохідний схил і невисокий обрив лишаються як були", () => {
    for (const land of [buildSlope(0.9, 9000), buildSlope(1.6, 2500)]) {
      const carved = carveLedges(flat, land);
      expect(carved.map(({ heights }) => heights)).toEqual(land.map(({ heights }) => heights));
    }
  });
  it("підняте не опускається нижче за стару землю", () => {
    const before = buildSlope(1.6, 9000);
    const after = before.map((tile) => ({ ...tile, heights: tile.heights.map((height) => height + 300) }));
    carveLedges(before, after).forEach(({ heights }, tile) => heights.forEach((height, index) => expect(height).toBeGreaterThanOrEqual(before[tile].heights[index])));
  });
  it("викопане не піднімається вище за стару землю", () => {
    const before = buildSlope(1.6, 9000);
    const after = before.map((tile) => ({ ...tile, heights: tile.heights.map((height) => height - 300) }));
    carveLedges(before, after).forEach(({ heights }, tile) => heights.forEach((height, index) => expect(height).toBeLessThanOrEqual(before[tile].heights[index])));
  });
  it("не рве спільний край плиток", () => {
    for (let at = -32000; at <= 32000; at += 500) for (const seam of [-16000, 0, 16000]) {
      expect(new Set(readAll(cliff, seam, at)).size).toBe(1);
      expect(new Set(readAll(cliff, at, seam)).size).toBe(1);
    }
  });
  it("те саме двічі дає те саме", () => expect(carveLedges(flat, buildSlope(1.6, 9000))).toEqual(cliff));
});

describe("одяг кручі", () => {
  const cells = listCells(cliff);
  it("камінь лежить лише на стінках, осип — під ними, а не нагорі", () => {
    for (const cell of cells) if (cell.paint === "rock") expect(cell.slope).toBeGreaterThanOrEqual(1);
    for (const cell of cells) if (cell.paint === "gravel") expect(cell.x > -5000 && cell.x < 8000).toBe(true);
    const count = (paint: TerrainPaint) => cells.filter((cell) => cell.paint === paint).length;
    expect(count("rock")).toBeGreaterThan(100);
    expect(count("gravel")).toBeGreaterThan(40);
    expect(cells.some(({ x, paint }) => x > 9000 && paint !== "grass")).toBe(false);
  });
  it("осип іде за звивистим краєм намальованої кручі", () => {
    let drawn: TerrainNode[] = flat;
    for (let pass = 0; pass < 2; pass += 1) for (let x = -39000; x <= 39000; x += 2100) {
      const dab = sculptTerrain(drawn, "raise", { center: [x, 0, 0], radius: 6000, hardness: 0.8, strength: 900 });
      drawn = drawn.map((tile) => dab.find(({ id }) => id === tile.id) ?? tile);
    }
    const dressed = listCells(carveLedges(flat, drawn)).filter(({ z }) => z > 0);
    const feet = Array.from({ length: 60 }, (_, index) => dressed.filter(({ x, paint }) => x === -29500 + index * 1000 && paint === "gravel").map(({ z }) => z)).filter((column) => column.length);
    expect(feet.length).toBeGreaterThan(45);
    const starts = feet.map((column) => Math.min(...column));
    expect(Math.max(...starts) - Math.min(...starts)).toBeGreaterThanOrEqual(2000);
    expect(dressed.some(({ z, paint }) => z > 11000 && paint !== "grass")).toBe(false);
  });
  it("покладене навмисно покриття лишається", () => {
    const paved = carveLedges(flat, buildSlope(1.6, 9000, "snow"));
    expect(new Set(listCells(paved).map(({ paint }) => paint))).toEqual(new Set(["snow"]));
  });
  it("мазок поруч не перероблює готової кручі", () => {
    const raised = sculptTerrain(cliff, "raise", { center: [-24000, 0, -24000], radius: 4000, hardness: 0.9, strength: 6000 });
    const after = cliff.map((tile) => raised.find(({ id }) => id === tile.id) ?? tile);
    const next = carveLedges(cliff, after);
    expect(listChanged(cliff, next)).toEqual([cliff[0].id]);
    expect(listCells(next).some(({ x, paint }) => x < -16000 && paint === "rock")).toBe(true);
  });
  it("стара гладка круча в тій самій плитці не стає уступами від мазка поруч", () => {
    const before = buildSlope(1.6, 9000);
    const isStroke = (x: number, z: number) => x > 11000 && x < 15000 && z > 5000 && z < 9000;
    const after = buildLand((x, z) => Math.round(Math.min(9000, Math.max(0, x * 1.6))) + (isStroke(x, z) ? 500 : 0));
    const next = carveLedges(before, before.map((tile, index) => (tile.heights.every((height, at) => height === after[index].heights[at]) ? tile : after[index])));
    expect(listChanged(before, next)).toHaveLength(1);
    for (let z = -32000; z <= 32000; z += 1000) for (let x = -2000; x <= 8000; x += 1000) expect(read(next, x, z)).toBe(read(before, x, z));
  });
  it("нічого не змінилося — ті самі плитки", () => expect(carveLedges(cliff, cliff)).toEqual(cliff));
});

describe("край мазка", () => {
  const land = buildTerrainTiles({ corner: [-64000, 0, -32000], tiles: [4, 2], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
  const drawLine = (radius: number, z = 0, mode: "raise" | "lower" = "raise") => {
    let line = land;
    for (let x = -76000; x <= 76000; x += radius * 0.35) {
      const dab = sculptTerrain(line, mode, { center: [Math.round(x), 0, z], radius, hardness: 0.8, strength: 900 });
      line = line.map((tile) => dab.find(({ id }) => id === tile.id) ?? tile);
    }
    return line;
  };
  const along = Array.from({ length: 120 }, (_, index) => (index - 60) * 1000);
  const listTops = (tiles: readonly TerrainNode[]) => along.map((x) => Math.abs(read(tiles, x, 0)));
  const listEdges = (tiles: readonly TerrainNode[], side: 1 | -1) => {
    const half = Math.max(...listTops(tiles)) / 2;
    return along.map((x) => Array.from({ length: 120 }, (_, step) => step * 100).find((away) => Math.abs(read(tiles, x, away * side)) < half) ?? Infinity);
  };

  /// Клітинки верху, до яких доходять пішки від південного краю землі.
  function countReachable(tiles: readonly TerrainNode[], z: number): number {
    const readHeight = buildVertexReader(tiles);
    const at = (column: number, row: number) => readHeight(-64000 + column * 1000, -32000 + row * 1000) ?? 0;
    const top = at(64, (z + 32000) / 1000);
    const isOpen = (column: number, row: number) => {
      if (column < 0 || row < 0 || column > 127 || row > 63) return false;
      const [a, b, c, d] = [at(column, row), at(column + 1, row), at(column, row + 1), at(column + 1, row + 1)];
      return !isSteep({ slope: Math.max(Math.hypot(b - a, c - a), Math.hypot(d - c, d - b)) / 1000 });
    };
    const seen = new Map<string, number>();
    const queue = Array.from({ length: 128 }, (_, column) => [column, 63]);
    for (let next = queue.pop(); next; next = queue.pop()) {
      const [column, row] = next;
      if (seen.has(`${column}:${row}`) || !isOpen(column, row)) continue;
      seen.set(`${column}:${row}`, at(column, row));
      queue.push([column + 1, row], [column - 1, row], [column, row + 1], [column, row - 1]);
    }
    return [...seen.values()].filter((height) => height > top * 0.85).length;
  }

  it.each([[9000, "raise"], [9000, "lower"], [6000, "raise"]] as const)("пряма смуга пензлем %i (%s) дістає затоки, а верх і коло пензля лишаються", (radius, mode) => {
    const line = drawLine(radius, 0, mode);
    const wound = carveLedges(land, line, radius);
    for (const side of [1, -1] as const) {
      const edges = listEdges(wound, side);
      expect(Math.max(...edges) - Math.min(...edges)).toBeGreaterThan(radius * 0.35);
      expect(Math.max(...edges)).toBeLessThan(radius);
    }
    expect(Math.min(...listTops(wound))).toBeGreaterThan(Math.min(...listTops(line)) * 0.9);
    for (const x of along) expect(read(wound, x, radius + 1000)).toBe(0);
  });
  it("круча не стає схилом: з підошви нагору не зійти", () => {
    for (const [radius, z] of [[6000, -10000], [6000, 0], [6000, 10000], [4000, 0]] as const) expect(countReachable(carveLedges(land, drawLine(radius, z), radius), z)).toBe(0);
  });
  it("широкий пензель не відкриває нових сходів нагору", () => {
    for (const [radius, z] of [[8000, 4000], [9000, -10000], [9000, 8000]] as const) {
      const line = drawLine(radius, z);
      expect(countReachable(carveLedges(land, line, radius), z)).toBeLessThanOrEqual(countReachable(carveLedges(land, line), z));
    }
  }, 60_000);
  it("край залежить від місця: сторони різні, а та сама смуга повторюється", () => {
    const wound = carveLedges(land, drawLine(9000), 9000);
    expect(carveLedges(land, drawLine(9000), 9000)).toEqual(wound);
    expect(listEdges(wound, 1)).not.toEqual(listEdges(wound, -1));
  });
});
