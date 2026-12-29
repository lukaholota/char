import { describe, expect, it } from "vitest";
import { buildTerrainGeometry, readGround } from "@/components/games/world3d/build-terrain";
import { buildTileLook, type TerrainRoom } from "@/rules/map-terrain";
import { buildFloors } from "@/rules/world3d/flat-scene/build-floors";
import { buildGround, findGroundGrid } from "@/rules/world3d/flat-scene/build-ground";
import type { SlabNode } from "@/rules/world3d/nodes";
import { createIds } from "../../rules/world3d/edit/helpers";

const points = [{ x: 0.13, y: 0.17 }, { x: 0.71, y: 0.11 }, { x: 0.83, y: 0.79 }, { x: 0.31, y: 0.91 }];
const room: TerrainRoom = { id: "hall", z: 0, kind: "room", points, corners: [0, 0, 0, 0], floor: buildTileLook("map-tiles/planks"), wall: null, isMerged: false, blocksSight: true };

describe("підлога з «Місцевості» в кадрі", () => {
  it.each([[24, false], [24, true], [40, false], [64, false], [90, false]])("мапа на %i клітинок (економна: %s): землі під плитою немає, щілин довкола теж", (cells, isLight) => {
    const size = { width: cells * 1524, depth: cells * 1100 };
    const grid = findGroundGrid(size);
    const tiles = buildGround(grid, () => "grass");
    const { nodes } = buildFloors([room], size, grid, createIds());
    const slabs = nodes.filter((node): node is SlabNode => node.kind === "slab");
    const ground = readGround([...tiles, ...nodes]);
    let area = 0;
    for (const tile of tiles) {
      const geometry = buildTerrainGeometry(tile, ground, isLight);
      const [spots, index] = [geometry.getAttribute("position"), geometry.index!];
      for (let corner = 0; corner < index.count; corner += 3) {
        const [a, b, c] = [0, 1, 2].map((step) => [spots.getX(index.getX(corner + step)) * 1000, spots.getZ(index.getX(corner + step)) * 1000]);
        area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
        const [x, z] = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
        expect(slabs.some(({ at, size: [width, , depth] }) => Math.abs(x - at[0]) < width / 2 - 2 && Math.abs(z - at[2]) < depth / 2 - 2)).toBe(false);
      }
    }
    const whole = (2 * grid.side * grid.cell) ** 2;
    const covered = slabs.reduce((sum, { size: [width, , depth] }) => sum + width * depth, 0);
    expect(covered / whole).toBeGreaterThan(0.05);
    expect(Math.abs(area + covered - whole) / whole).toBeLessThan(0.001);
  });
});
