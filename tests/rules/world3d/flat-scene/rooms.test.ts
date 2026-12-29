import { describe, expect, it } from "vitest";
import type { TerrainRoom } from "@/rules/map-terrain";
import type { FlatPoint } from "@/rules/world3d/edit/outline";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import { buildRoomGrid } from "@/rules/world3d/flat-scene/find-rooms";
import type { Segment } from "@/rules/world3d/flat-scene/measure-clearance";
import { buildChoice, buildLine, buildRandom, buildScene } from "./helpers";

const isCrossed = (a: FlatPoint, b: FlatPoint, c: FlatPoint, d: FlatPoint) => {
  const turn = (from: FlatPoint, to: FlatPoint, at: FlatPoint) => Math.sign((to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]));
  return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
};
const measureExactly = ([x, z]: FlatPoint, [[ax, az], [bx, bz]]: Segment) => {
  const [dx, dz] = [bx - ax, bz - az];
  const share = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * share, z - az - dz * share);
};

/// Промінь до найближчої стіни повним перебором.
const shootExactly = ([x, z]: FlatPoint, [toX, toZ]: FlatPoint, segments: Segment[]) => {
  const [dx, dz] = [toX - x, toZ - z];
  const hits = segments.flatMap(([[ax, az], [bx, bz]]) => {
    const cross = dx * (bz - az) - dz * (bx - ax);
    const [ahead, along] = [((ax - x) * (bz - az) - (az - z) * (bx - ax)) / cross, ((ax - x) * dz - (az - z) * dx) / cross];
    return cross && ahead > 0 && along >= 0 && along <= 1 ? [ahead * Math.hypot(dx, dz)] : [];
  });
  return hits.length ? Math.min(...hits) : 0;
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
      const { cell, clearance, columns, rows, key, findCenter, measureFree } = buildRoomGrid(size, segments, []);
      const area = key.map((id) => Math.max(id, 0));
      const centers = clearance.map((_, index) => findCenter(index));
      const exact = centers.map((center) => Math.min(...segments.map((segment) => measureExactly(center, segment))));
      expect(clearance.every((distance, index) => distance >= exact[index] - 0.001 && distance - exact[index] < cell / 2)).toBe(true);
      expect(clearance.map((distance) => distance <= cell * Math.SQRT1_2)).toEqual(exact.map((distance) => distance <= cell * Math.SQRT1_2));
      const isApart = (from: number, to: number) => segments.some(([a, b]) => isCrossed(centers[from], centers[to], a, b));
      const isSeen = area.map(() => false);
      const queue = [0];
      while (queue.length) {
        const index = queue.pop()!;
        if (isSeen[index]) continue;
        isSeen[index] = true;
        const [column, row] = [index % columns, Math.floor(index / columns)];
        for (const [next, isOnMap] of [[index - 1, column > 0], [index + 1, column < columns - 1], [index - columns, row > 0], [index + columns, row < rows - 1]] as const) if (isOnMap && !isSeen[next] && !isApart(index, next)) queue.push(next);
      }
      expect(area.map((id) => id === 0)).toEqual(isSeen);
      for (let index = seed; index < centers.length; index += 97) {
        const at = centers[index];
        const ahead: FlatPoint = [at[0] + Math.round(Math.cos(index) * 700), at[1] + Math.round(Math.sin(index) * 700)];
        const wanted = shootExactly(at, ahead, segments);
        const share = wanted / 700;
        const isOnMap = Math.abs(at[0] + (ahead[0] - at[0]) * share) < size.width / 2 && Math.abs(at[1] + (ahead[1] - at[1]) * share) < size.depth / 2;
        if (isOnMap) expect(measureFree(at, ahead)).toBeCloseTo(wanted, 2);
      }
      rooms += new Set(area).size;
    }
    expect(rooms).toBeGreaterThan(50);
  });

  it("мапа без стін — без кімнат", () => {
    expect(buildRoomGrid({ width: 20_000, depth: 10_000 }, [], []).isRoom).not.toContain(true);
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
