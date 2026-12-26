import { describe, expect, it } from "vitest";
import type { TerrainRoom } from "@/rules/map-terrain";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import { buildRoomGrid } from "@/rules/world3d/flat-scene/find-rooms";
import type { Segment } from "@/rules/world3d/flat-scene/measure-clearance";
import { buildChoice, buildLine, buildRandom, buildScene } from "./helpers";

const measureExactly = ([x, z]: FlatPoint, [[ax, az], [bx, bz]]: Segment) => {
  const [dx, dz] = [bx - ax, bz - az];
  const share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * share, z - az - dz * share);
};

/// Кімнати різного розміру, перегородки навскіс і стіни краєм мапи.
function drawMap(seed: number, { width, depth }: { width: number; depth: number }): Segment[] {
  const random = buildRandom(seed);
  const place = (): FlatPoint => [Math.round((random() - 0.5) * width), Math.round((random() - 0.5) * depth)];
  const boxes = Array.from({ length: 4 }, () => [place(), place()]).flatMap(([[left, top], [right, bottom]]): Segment[] => [[[left, top], [right, top]], [[right, top], [right, bottom]], [[right, bottom], [left, bottom]], [[left, bottom], [left, top]]]);
  return [...boxes, ...Array.from({ length: 5 }, (): Segment => [place(), place()])];
}

describe("кімнати мапи", () => {
  it("ті самі, що й коли міряти кожну клітинку до кожної стіни", () => {
    let rooms = 0;
    for (let seed = 1; seed <= 25; seed += 1) {
      const size = { width: 12_000 + seed * 3100, depth: 9_000 + seed * 1700 };
      const segments = drawMap(seed, size);
      const { cell, clearance, isInside, columns, rows, findCenter } = buildRoomGrid(size, segments);
      const exact = clearance.map((_, index) => Math.min(...segments.map((segment) => measureExactly(findCenter(index), segment))));
      const isOutside = exact.map(() => false);
      const queue = [0];
      while (queue.length) {
        const index = queue.pop()!;
        const [column, row] = [index % columns, Math.floor(index / columns)];
        if (isOutside[index] || exact[index] <= cell * Math.SQRT1_2) continue;
        isOutside[index] = true;
        if (column) queue.push(index - 1);
        if (column < columns - 1) queue.push(index + 1);
        if (row) queue.push(index - columns);
        if (row < rows - 1) queue.push(index + columns);
      }
      expect(isInside).toEqual(exact.map((distance, index) => !isOutside[index] && distance > cell * Math.SQRT1_2));
      expect(clearance.every((distance, index) => distance >= exact[index] - 0.001 && distance - exact[index] < cell / 2)).toBe(true);
      rooms += isInside.filter(Boolean).length;
    }
    expect(rooms).toBeGreaterThan(1000);
  });

  it("мапа без стін — без кімнат", () => {
    expect(buildRoomGrid({ width: 20_000, depth: 10_000 }, []).isInside).not.toContain(true);
  });

  /// Межа вдесятеро ширша за виміряне: ловить повернення перебору «кожна клітинка до кожної стіни» (31 с), а не зайняту машину.
  it("шістдесят круглих кімнат «Місцевості» перетворюються, не спиняючи сервера", () => {
    const rooms = Array.from({ length: 60 }, (_, index): TerrainRoom => ({
      id: `room${index}`, z: index, kind: "room", corners: [], floor: null, wall: { look: null, thickness: 0.2 }, isMerged: false, blocksSight: true,
      points: Array.from({ length: 64 }, (_, point) => ({ x: ((index % 10) + 0.5 + Math.cos((point / 32) * Math.PI) * 0.4) / 10, y: (Math.floor(index / 10) + 0.5 + Math.sin((point / 32) * Math.PI) * 0.4) / 6 })),
    }));
    const doors = Array.from({ length: 60 }, (_, index) => buildLine("door", [((index % 10) + 0.898) / 10, (Math.floor(index / 10) + 0.48) / 6], [((index % 10) + 0.898) / 10, (Math.floor(index / 10) + 0.52) / 6]));
    const scene = buildScene({ terrain: rooms, walls: doors, grid: { columns: 100, offsetX: 0, offsetY: 0, isVisible: true, opacity: 1 } });
    const start = process.cpuUsage();
    const { nodes } = convertFlatScene(scene, buildChoice("dungeon", { aspect: 10 / 6 }))!.world;
    const spent = process.cpuUsage(start).user / 1000;
    if (process.env.SHOW_TIME) console.info(`перетворення ${Math.round(spent)} мс, вузлів ${nodes.length}`);
    expect(nodes.length).toBeGreaterThan(1000);
    expect(spent).toBeLessThan(3000);
  });
});
