import sharp from "sharp";
import { buildMediaObjectKey } from "@/lib/media-url";
import { FLOOR_TILE_PX, findCellPixel, findFloorFrame, findFloorGrid, findFloorTile, type FloorPlace, type FloorSide, type FloorTileCells } from "@/rules/world3d/sight/floor";
import { MAX_INPUT_PIXELS, runQueued } from "@/server/media/image-processing";
import { readMediaObject } from "@/server/media/media-store";

type Region = { left: number; top: number; width: number; height: number };
type CutPicture = Map<string, Promise<Buffer>>;
const KEPT_PICTURES = 4;
const TILE_QUALITY = 82;
/// Сама клітинка, далі сусідні: спершу бічні, тоді навскісні.
const NEIGHBOURS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const;
/// Картинку розкодовуємо раз, а тримаємо стисненими шматками: ціла в памʼяті важить понад 12 МБ.
const pictures = new Map<string, Promise<CutPicture>>();

/// Готовий WebP: пікселі небаченого стерто до стискання, у файлі їх немає взагалі.
export async function cutFloorTile(imageKey: string, place: Pick<FloorPlace, "size">, side: FloorSide, tile: FloorTileCells): Promise<Uint8Array> {
  const picture = await findPicture(imageKey, place, side);
  const { data, info } = await sharp(await picture.get(tile.id)!).raw().toBuffer({ resolveWithObject: true });
  const [region, area] = [findRegion(place, side, tile), findTileArea(place, side, tile)];
  const pixels = keepSeenPixels({ data, channels: info.channels, region }, area, place, side, tile);
  return new Uint8Array(await sharp(pixels, { raw: { width: area.width, height: area.height, channels: 4 } }).webp({ quality: TILE_QUALITY }).toBuffer());
}

function findPicture(imageKey: string, place: Pick<FloorPlace, "size">, side: FloorSide): Promise<CutPicture> {
  const key = `${imageKey}:${side}:${place.size}`;
  const picture = pictures.get(key) ?? runQueued(() => cutPicture(imageKey, place, side));
  pictures.delete(key);
  pictures.set(key, picture);
  picture.catch(() => pictures.get(key) === picture && pictures.delete(key));
  if (pictures.size > KEPT_PICTURES) pictures.delete(pictures.keys().next().value!);
  return picture;
}

async function cutPicture(imageKey: string, place: Pick<FloorPlace, "size">, side: FloorSide): Promise<CutPicture> {
  const [width, height] = findFloorFrame(place, side);
  const bytes = await readMediaObject(buildMediaObjectKey(imageKey, "full"));
  const { data, info } = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" }).rotate().resize(width, height, { fit: "fill" }).toColorspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cut: CutPicture = new Map();
  for (let z = 0; z * FLOOR_TILE_PX < height; z += 1) for (let x = 0; x * FLOOR_TILE_PX < width; x += 1) {
    const tile = findFloorTile(place, side, new Uint8Array(), [x, z]);
    const region = sharp(data, { raw: { width, height, channels: info.channels } }).extract(findRegion(place, side, tile)).webp({ lossless: true, effort: 0 }).toBuffer();
    await region;
    cut.set(tile.id, region);
  }
  return cut;
}

/// Прямокутник усіх клітинок шматка разом зі смугою довкола.
function findRegion(place: Pick<FloorPlace, "size">, side: FloorSide, { columns, rows }: FloorTileCells): Region {
  const [[width, height], grid] = [findFloorFrame(place, side), findFloorGrid(place)];
  const [left, top] = [findCellPixel(columns[0], width, grid[0]), findCellPixel(rows[0], height, grid[1])];
  return { left, top, width: findCellPixel(columns[1], width, grid[0]) - left, height: findCellPixel(rows[1], height, grid[1]) - top };
}

function findTileArea(place: Pick<FloorPlace, "size">, side: FloorSide, { tile: [x, z] }: FloorTileCells): Region {
  const [width, height] = findFloorFrame(place, side);
  const [left, top] = [x * FLOOR_TILE_PX, z * FLOOR_TILE_PX];
  return { left, top, width: Math.min(FLOOR_TILE_PX, width - left), height: Math.min(FLOOR_TILE_PX, height - top) };
}

/// Під стіною середини клітинки не видно, і вздовж неї лишилася б смуга голої землі. Її замальовує край сусідньої баченої клітинки — нічого нового він не показує.
function keepSeenPixels(source: { data: Buffer; channels: number; region: Region }, area: Region, place: Pick<FloorPlace, "size">, side: FloorSide, { columns, rows, isSeen }: FloorTileCells): Buffer {
  const [[width, height], grid] = [findFloorFrame(place, side), findFloorGrid(place)];
  const across = columns[1] - columns[0];
  const pixels = Buffer.alloc(area.width * area.height * 4);
  const isCellSeen = (column: number, row: number) => column >= columns[0] && column < columns[1] && row >= rows[0] && row < rows[1] && isSeen[(row - rows[0]) * across + column - columns[0]];
  const findSpan = (cell: number, axis: 0 | 1): [number, number] => [findCellPixel(cell, axis ? height : width, grid[axis]), findCellPixel(cell + 1, axis ? height : width, grid[axis])];
  for (let row = rows[0]; row < rows[1]; row += 1) for (let column = columns[0]; column < columns[1]; column += 1) {
    const near = NEIGHBOURS.find(([x, z]) => isCellSeen(column + x, row + z));
    if (!near) continue;
    const [spanX, spanZ, fromX, fromZ] = [findSpan(column, 0), findSpan(row, 1), findSpan(column + near[0], 0), findSpan(row + near[1], 1)];
    for (let z = Math.max(spanZ[0], area.top); z < Math.min(spanZ[1], area.top + area.height); z += 1) for (let x = Math.max(spanX[0], area.left); x < Math.min(spanX[1], area.left + area.width); x += 1) {
      const [pickX, pickZ] = [clamp(x, fromX), clamp(z, fromZ)];
      const from = ((pickZ - source.region.top) * source.region.width + pickX - source.region.left) * source.channels;
      const to = ((z - area.top) * area.width + x - area.left) * 4;
      for (let channel = 0; channel < 3; channel += 1) pixels[to + channel] = source.data[from + channel];
      pixels[to + 3] = 255;
    }
  }
  return pixels;
}

const clamp = (value: number, [first, end]: [number, number]) => Math.max(first, Math.min(end - 1, value));
