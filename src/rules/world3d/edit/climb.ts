import type { TerrainNode } from "../nodes";
import { isSteep } from "../space";
import { buildVertexReader } from "./terrain-brush";

/// Менші клаптики — полиці на стіні, а не місце, куди варто лізти.
const LEAST_PLACE = 20;

/// Чи можна тепер дійти пішки туди, куди раніше вела лише стрімка стіна. Дивимось тільки на змінені тайли.
export function opensNewWay(before: readonly TerrainNode[], after: readonly TerrainNode[]): boolean {
  const tiles = after.filter((tile, index) => tile !== before[index]);
  return listPlaces(groupCells(tiles, after), groupCells(tiles, before)).some((places) => places.size > 1);
}

function listPlaces(now: ReadonlyMap<string, number>, old: ReadonlyMap<string, number>): Set<number>[] {
  const shared = new Map<number, Map<number, number>>();
  for (const [cell, place] of now) {
    const was = old.get(cell);
    if (was === undefined) continue;
    const counts = shared.get(place) ?? new Map<number, number>();
    shared.set(place, counts.set(was, (counts.get(was) ?? 0) + 1));
  }
  return [...shared.values()].map((counts) => new Set([...counts].filter(([, count]) => count >= LEAST_PLACE).map(([was]) => was)));
}

/// Прохідні клітинки й номер місця, у межах якого між ними ходять пішки.
function groupCells(tiles: readonly TerrainNode[], land: readonly TerrainNode[]): Map<string, number> {
  const read = buildVertexReader(land);
  const open = new Map(tiles.flatMap(({ at, cell, columns, rows }) => Array.from({ length: columns * rows }, (_, index): [string, [number, number, number]] => {
    const [x, z] = [at[0] + (index % columns) * cell, at[2] + Math.floor(index / columns) * cell];
    return [`${x}:${z}`, [x, z, cell]];
  })).filter(([, [x, z, cell]]) => {
    const [a, b, c, d] = [read(x, z), read(x + cell, z), read(x, z + cell), read(x + cell, z + cell)].map((height) => height ?? 0);
    return !isSteep({ slope: Math.max(Math.hypot(b - a, c - a), Math.hypot(d - c, d - b)) / cell });
  }));
  const places = new Map<string, number>();
  let place = 0;
  for (const first of open.keys()) {
    if (places.has(first)) continue;
    place += 1;
    const queue = [first];
    for (let key = queue.pop(); key; key = queue.pop()) {
      const spot = open.get(key);
      if (!spot || places.has(key)) continue;
      places.set(key, place);
      const [x, z, cell] = spot;
      queue.push(`${x + cell}:${z}`, `${x - cell}:${z}`, `${x}:${z + cell}`, `${x}:${z - cell}`);
    }
  }
  return places;
}
