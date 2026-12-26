import type { TerrainNode } from "@/rules/world3d/nodes";
import type { Steps } from "@/rules/world3d/movement/steps";
import type { Ground } from "./build-terrain";
import type { GroundMap } from "./ground-map";

/// Квадрат обліку змін, метри: за ним ділянка памʼятає, яку землю прочитала.
const TILE = 2;
const findTile = (x: number, z: number) => (Math.floor(x / TILE) + 4096) * 8192 + Math.floor(z / TILE) + 4096;
type Read<Result> = (x: number, z: number) => Result;
type Mark = (minX: number, minZ: number, maxX: number, maxZ: number) => void;

/// Та сама земля, але з нотатником: ділянка сама знає, що вона прочитала, тож межі впливу ніде не вгадано.
export function watchReads(ground: Ground) {
  const { minX, minZ, maxX, maxZ } = ground.edge!;
  let tiles = new Set<number>();
  const watch = <Result>(read: Read<Result>): Read<Result> => (x, z) => {
    tiles.add(findTile(Math.min(maxX, Math.max(minX, x)), Math.min(maxZ, Math.max(minZ, z))));
    return read(x, z);
  };
  const watched: Ground = { ...ground, findHeight: watch(ground.findHeight), findPaint: watch(ground.findPaint), findGrowth: watch(ground.findGrowth), map: { ...ground.map!, readTraits: watch(ground.map!.readTraits) } };
  return { ground: watched, startNotes: () => (tiles = new Set()) };
}

export const isTouched = (tiles: ReadonlySet<number>, changes: ReadonlySet<number>) => [...tiles].some((tile) => changes.has(tile));

/// null — земля має іншу раму, порівнювати нема чого.
export function* findChangesSteps(before: Ground, after: Ground): Steps<ReadonlySet<number> | null> {
  if (describeFrame(before) !== describeFrame(after)) return null;
  const changes = new Set<number>();
  const mark: Mark = (minX, minZ, maxX, maxZ) => {
    for (let x = Math.floor(minX / TILE); x * TILE <= maxX; x += 1) for (let z = Math.floor(minZ / TILE); z * TILE <= maxZ; z += 1) changes.add(findTile(x * TILE, z * TILE));
  };
  for (const [index, node] of after.terrains.entries()) {
    markTerrain(before.terrains[index], node, mark);
    yield;
  }
  if (before.map !== after.map) yield* markMapSteps(before.map!, after.map!, mark);
  return changes;
}

const describeFrame = ({ edge, yards, terrains, map }: Ground) =>
  JSON.stringify([edge, yards, map && [map.minX, map.minZ, map.step, map.columns, map.rows], terrains.map(({ at, cell, columns, rows, growth }) => [at, cell, columns, rows, growth?.seed])]);

function markTerrain(before: TerrainNode, after: TerrainNode, mark: Mark) {
  if (before === after) return;
  const { at, cell, columns, rows } = after;
  const markCells = (column: number, row: number, reach: number) => mark((at[0] + (column - reach) * cell) / 1000, (at[2] + (row - reach) * cell) / 1000, (at[0] + (column + 1) * cell) / 1000, (at[2] + (row + 1) * cell) / 1000);
  after.heights.forEach((height, index) => { if (height !== before.heights[index]) markCells(index % (columns + 1), Math.floor(index / (columns + 1)), 1); });
  for (let index = 0; index < columns * rows; index += 1)
    if (after.paint[index] !== before.paint[index] || after.growth?.biomes[index] !== before.growth?.biomes[index] || after.growth?.density[index] !== before.growth?.density[index]) markCells(index % columns, Math.floor(index / columns), 0);
}

function* markMapSteps(before: GroundMap, after: GroundMap, mark: Mark): Steps<void> {
  const { minX, minZ, step, columns, rows } = after;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [x, z] = [minX + (column + 0.5) * step, minZ + (row + 0.5) * step];
      const [old, next] = [before.readTraits(x, z), after.readTraits(x, z)];
      if (TRAITS.some((trait) => old[trait] !== next[trait])) mark(x - step / 2, z - step / 2, x + step / 2, z + step / 2);
    }
    yield;
  }
}
const TRAITS = ["damp", "bare", "trodden", "hollow", "pool", "sheltered"] as const;
