import { findMapTile, type TileCategory } from "@/lib/refs/map-tiles";
import { MAP_VIEW_WIDTH } from "@/rules/game-grid";
import type { TerrainItem, TerrainRoom, TileLook } from "@/rules/map-terrain";
import { findItemOutline, isErasing, type ViewPoint } from "@/rules/map-terrain-geometry";
import type { TerrainPaint, WorldMaterial, WorldNode } from "../nodes";
import type { GroundGrid } from "./build-ground";
import type { MakeRowId } from "./flat-source";
import type { MapSize } from "./map-size";

const THICK_MM = 200;
const ABOVE_MM = 200;
const BELOW_MM = 50;
const MOST_SLABS = 120;
/// Так само дрібно земля ділиться біля виїмки: край плити тоді збігається з краєм землі.
const CUT_STEP_MM = 500;
/// shortcut: на мапі, ширшій за 148 м, підлоги лишаються в 2D, поки земля не навчиться ділитися дрібно лише біля виїмки.
const LARGEST_CELL_MM = 2000;

/// Рукотворне й камінь стають плитою, живе — фарбою землі: на плиті трава не росте, а край у неї прямий.
type Cover = { slab: WorldMaterial } | { paint: TerrainPaint };
const COVERS: Partial<Record<TileCategory, Cover>> = { wood: { slab: "planks" }, masonry: { slab: "ashlar" }, stone: { slab: "cobble" }, grass: { paint: "grass" }, ground: { paint: "earth" } };
/// Фарба багна й снігу сповільнює героїв: лише коли майстер позначив підлогу важкою. Інакше багно — земля, а сніг лишається на мапі.
const DIFFICULT_COVERS: Record<string, Cover> = { mud: { paint: "mud" }, snow: { paint: "snow" } };
const OWN_COVERS: Record<string, Cover> = {
  "planks-dark": { slab: "darkwood" }, "brick-floor": { slab: "brick" }, rock: { slab: "rock" }, "cave-floor": { slab: "rock" }, ice: { slab: "ice" },
  moss: { paint: "moss" }, sand: { paint: "sand" }, gravel: { paint: "gravel" },
};

type Box = { left: number; top: number; right: number; bottom: number };
type Piece = Box & { floor: number };
/// У клітинці — номер підлоги, 0 — підлоги немає.
type Sheet = { tiles: Uint16Array; columns: number; corner: number };
/// left — підлоги, що лишились на мапі; painted — стали фарбою землі.
export type Floors = { nodes: WorldNode[]; findPaint: (x: number, z: number) => TerrainPaint | null; painted: number; left: number };

/// Підлоги кімнат із «Місцевості» — плити врівень із землею. Землю під плитою вирізано, тож дві поверхні не блимають одна крізь одну.
export function buildFloors(terrain: readonly TerrainItem[], size: MapSize, grid: GroundGrid, makeId: MakeRowId): Floors {
  const rooms = terrain.filter((item): item is TerrainRoom & { floor: TileLook } => item.kind === "room" && item.floor !== null);
  const covers = rooms.map(({ floor }) => {
    const cover = findCover(floor);
    return cover && "slab" in cover && grid.cell > LARGEST_CELL_MM ? null : cover;
  });
  const numbers = new Map(rooms.flatMap(({ id }, index) => (covers[index] ? [[id, index + 1] as const] : [])));
  const findSlab = (floor: number) => { const cover = covers[floor - 1]; return cover && "slab" in cover ? cover.slab : null; };
  const least = grid.cell / Math.ceil(grid.cell / CUT_STEP_MM);
  const sheet = paintFloors(terrain, numbers, size, grid, least);
  return {
    nodes: numbers.size ? coverFloors((step) => (step === least ? sheet : paintFloors(terrain, numbers, size, grid, step)), least, (floor) => findSlab(floor) !== null).flatMap((piece) => buildFloor(piece, findSlab(piece.floor)!, `t${rooms[piece.floor - 1].id}`, makeId)) : [],
    findPaint: (x, z) => {
      const cover = covers[sheet.tiles[Math.floor((z - sheet.corner) / least) * sheet.columns + Math.floor((x - sheet.corner) / least)] - 1];
      return cover && "paint" in cover ? cover.paint : null;
    },
    painted: covers.filter((cover) => cover && "paint" in cover).length,
    left: covers.filter((cover) => !cover).length,
  };
}

function buildFloor({ floor, left, top, right, bottom }: Piece, material: WorldMaterial, row: string, makeId: MakeRowId): WorldNode[] {
  const marks = { yaw: 0, name: `Підлога ${floor}`, group: `Підлога ${floor}` };
  const [x, z] = [Math.round((left + right) / 2), Math.round((top + bottom) / 2)];
  const [width, depth] = [Math.round(right - left), Math.round(bottom - top)];
  return [
    { ...marks, id: makeId("slab", row), kind: "slab", at: [x, 0, z], size: [width, THICK_MM, depth], material, holes: [] },
    { ...marks, id: makeId("cut", row), kind: "cut", at: [x, -THICK_MM - BELOW_MM, z], size: [width, THICK_MM + BELOW_MM + ABOVE_MM, depth] },
  ];
}

/// null — вода, лава, дах, сніг чи плитка майстра.
export function findCover({ tile, isWater, isDifficult }: Pick<TileLook, "tile" | "isWater" | "isDifficult">): Cover | null {
  if (isWater) return null;
  const slug = tile.replace("map-tiles/", "");
  return (isDifficult && DIFFICULT_COVERS[slug]) || OWN_COVERS[slug] || COVERS[findMapTile(tile)?.category ?? "water"] || null;
}

/// Клітинка росте, доки плит не стане досить мало.
function coverFloors(paint: (step: number) => Sheet, least: number, isSlab: (floor: number) => boolean): Piece[] {
  for (let step = least; ; step *= 2) {
    const { tiles, columns, corner } = paint(step);
    const pieces = joinRows(tiles.map((floor) => (isSlab(floor) ? floor : 0)), columns);
    if (pieces.length <= MOST_SLABS) return pieces.map(({ floor, left, top, right, bottom }) => ({ floor, left: corner + left * step, top: corner + top * step, right: corner + right * step, bottom: corner + bottom * step }));
  }
}

/// Верхня підлога закриває нижню, гумка знімає всі під собою — як на мапі. За краєм мапи підлог не видно.
function paintFloors(terrain: readonly TerrainItem[], numbers: ReadonlyMap<string, number>, { width, depth }: MapSize, { side, cell }: GroundGrid, step: number): Sheet {
  const corner = -side * cell;
  const columns = Math.ceil((2 * side * cell) / step);
  const tiles = new Uint16Array(columns * columns);
  const findLine = (mm: number) => (mm - corner) / step - 0.5;
  const [first, last] = [Math.ceil(findLine(-width / 2)), Math.floor(findLine(width / 2))];
  for (const item of terrain) {
    const isFloor = item.kind === "room" && item.floor !== null;
    if (!isFloor && !isErasing(item, "floor")) continue;
    const outline = findItemOutline(item, width / depth);
    for (let row = Math.ceil(findLine(-depth / 2)); row <= findLine(depth / 2); row += 1) {
      const y = ((corner + (row + 0.5) * step) / width + depth / width / 2) * MAP_VIEW_WIDTH;
      const sides = findCrossings(outline, y).map((x) => findLine((x / MAP_VIEW_WIDTH - 0.5) * width));
      for (let at = 0; at + 1 < sides.length; at += 2) {
        const [from, to] = [Math.max(first, Math.ceil(sides[at])), Math.min(last, Math.floor(sides[at + 1]))];
        if (from <= to) tiles.fill(numbers.get(item.id) ?? 0, row * columns + from, row * columns + to + 1);
      }
    }
  }
  return { tiles, columns, corner };
}

const findCrossings = (outline: readonly ViewPoint[], y: number): number[] => outline
  .flatMap((to, index) => {
    const from = outline.at(index - 1)!;
    return from.y > y !== to.y > y ? [((to.x - from.x) * (y - from.y)) / (to.y - from.y) + from.x] : [];
  })
  .sort((a, b) => a - b);

/// Однакові відрізки сусідніх рядів — один прямокутник.
function joinRows(tiles: Uint16Array, columns: number): Piece[] {
  const pieces: Piece[] = [];
  let above = new Map<string, Piece>();
  for (let row = 0; row * columns < tiles.length; row += 1) {
    const here = new Map<string, Piece>();
    for (let left = 0, right = 0; left < columns; left = right) {
      const floor = tiles[row * columns + left];
      while (right < columns && tiles[row * columns + right] === floor) right += 1;
      if (!floor) continue;
      const key = `${floor}:${left}:${right}`;
      const piece = above.get(key) ?? { floor, left, top: row, right, bottom: row };
      if (!above.has(key)) pieces.push(piece);
      piece.bottom = row + 1;
      here.set(key, piece);
    }
    above = here;
  }
  return pieces;
}
