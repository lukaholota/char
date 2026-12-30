import type { BufferGeometry } from "three";
import type { PropModel } from "@/rules/world3d/props";
import { findPropDraw, PROP_DRAWS } from "../draw-props";
import { createDice, hashText, MeshWriter } from "../mesh-writer";
import { findPackedModel, needModels } from "../prop-models";
import { drawPropFlames } from "../prop-parts";
import { SURFACE_LAYERS } from "../surface-layers";
import { findSheetCell, findTone, SHEET_COLUMNS, SHEET_FOLDER } from "./surface-look";

const SIDE = 144;
/// yaw — звідки дивимось.
export type PictureFrame = { width: number; height: number; yaw: number };
const CARD_COLUMNS = 5;
/// Меблі дивляться на −Z, тож і знімаємо їх звідти.
const [YAW, PITCH] = [0.7 + Math.PI, 0.5];
const SUN = [-0.35, 0.8, -0.48] as const;
const PANE_TINT = [0.25, 0.3, 0.35];

type Sheet = { pixels: Uint8ClampedArray; width: number; height: number };
type Sheets = Record<"ground" | "plants", Sheet | null>;
let sheets: Promise<Sheets> | null = null;
const pictures = new Map<string, Promise<string>>();
let queue: Promise<unknown> = Promise.resolve();

/// Мініатюра — та сама модель, що й у світі, намальована тими самими фото без другого 3D-полотна. Черга лишає місце кадрам.
export function drawPropPicture(model: PropModel): Promise<string> {
  return drawPicture(model, [model], (writer) => {
    findPropDraw(model)(writer, createDice(hashText(model)), null, "green");
    drawPropFlames(writer, model, createDice(hashText(model)));
  }, { width: SIDE, height: SIDE, yaw: YAW });
}

export function drawPicture(key: string, models: readonly PropModel[], write: (writer: MeshWriter) => void, frame: PictureFrame): Promise<string> {
  const known = pictures.get(key);
  if (known) return known;
  sheets ??= Promise.all([readSheet("ground"), readSheet("plants")]).then(([ground, plants]) => ({ ground, plants }));
  /// Пізні пакети їдуть другою пачкою, тож чекаємо двічі.
  const arrival = needModels(models).then(() => needModels(models));
  const picture = queue.then(async () => {
    const [ready] = await Promise.all([sheets!, arrival]);
    const missing = models.find((model) => !findPackedModel(model) && !PROP_DRAWS[model]);
    if (missing) throw new Error(`Модель «${missing}» ще не приїхала`);
    await new Promise((resolve) => setTimeout(resolve));
    return paintPicture(write, ready, frame);
  });
  queue = picture.catch(() => pictures.delete(key));
  pictures.set(key, picture);
  return picture;
}

async function readSheet(name: keyof Sheets): Promise<Sheet | null> {
  try {
    const answer = await fetch(`${SHEET_FOLDER}/${name}.webp`);
    const image = await createImageBitmap(await answer.blob());
    const { width, height } = image;
    const context = createCanvas(width, height);
    context.drawImage(image, 0, 0);
    image.close();
    return { pixels: context.getImageData(0, 0, width, height).data, width, height };
  } catch {
    return null;
  }
}

function createCanvas(width: number, height: number) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

function paintPicture(write: (writer: MeshWriter) => void, ready: Sheets, frame: PictureFrame): string {
  const writer = new MeshWriter();
  write(writer);
  writer.bake();
  const geometry = writer.build();
  const context = createCanvas(frame.width, frame.height);
  const image = context.createImageData(frame.width, frame.height);
  fillTriangles(geometry, ready, image.data, frame);
  geometry.dispose();
  context.putImageData(image, 0, 0);
  return context.canvas.toDataURL("image/webp", 0.85);
}

/// Звичайний растеризатор із буфером глибини: для сорока мініатюр цього досить.
function fillTriangles(geometry: BufferGeometry, ready: Sheets, out: Uint8ClampedArray, frame: PictureFrame) {
  const { position, normal, uv, color, meta } = geometry.attributes;
  const spots = placeOnPicture(position.array, position.count, frame);
  const { width, height } = frame;
  const depths = new Float32Array(width * height).fill(-Infinity);
  for (let first = 0; first + 2 < position.count; first += 3) {
    const layer = SURFACE_LAYERS[Math.round(meta.getX(first))];
    const cell = findSheetCell(layer);
    const sheet = cell && ready[cell.sheet];
    const tone = findTone(layer);
    const isCard = cell?.sheet === "plants";
    if (isCard && !sheet) continue;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = spots.subarray(first * 3, first * 3 + 9);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    const facing = normal.getX(first) * SUN[0] + normal.getY(first) * SUN[1] + normal.getZ(first) * SUN[2];
    const light = isCard ? 0.95 : 0.42 + 0.75 * Math.max(0, facing);
    /// Колір шибки — не фарба, а місце на склі, тож малюємо її темним склом.
    const isPane = layer === "glass" && meta.getW(first) > 0;
    const tint = isPane ? PANE_TINT : [color.getX(first), color.getY(first), color.getZ(first)].map((value) => value * value * 4);
    /// Відʼємне значення тут — мох, а не світіння.
    const glow = isPane ? 0 : Math.max(0, meta.getW(first));
    const cellSide = sheet ? sheet.width / (isCard ? CARD_COLUMNS : SHEET_COLUMNS) : 0;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(height - 1, Math.max(ay, by, cy)); y += 1) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(width - 1, Math.max(ax, bx, cx)); x += 1) {
      const toB = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
      const toC = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
      if (toB < 0 || toC < 0 || toB + toC > 1) continue;
      const depth = az + (bz - az) * toB + (cz - az) * toC;
      const at = y * width + x;
      if (depth <= depths[at]) continue;
      let [red, green, blue] = [(tone >> 16) & 255, (tone >> 8) & 255, tone & 255];
      if (sheet && cell) {
        const [u, v] = [0, 1].map((axis) => { const from = uv.getComponent(first, axis); const value = from + (uv.getComponent(first + 1, axis) - from) * toB + (uv.getComponent(first + 2, axis) - from) * toC; return value - Math.floor(value); });
        const seen = (Math.min(sheet.height - 1, Math.floor((cell.row + 1 - v) * cellSide)) * sheet.width + Math.floor((cell.column + u) * cellSide)) * 4;
        if (isCard && sheet.pixels[seen + 3] < 110) continue;
        [red, green, blue] = [sheet.pixels[seen], sheet.pixels[seen + 1], sheet.pixels[seen + 2]];
      }
      depths[at] = depth;
      out[at * 4] = shade(red, tint[0], light, glow);
      out[at * 4 + 1] = shade(green, tint[1], light, glow);
      out[at * 4 + 2] = shade(blue, tint[2], light, glow);
      out[at * 4 + 3] = 255;
    }
  }
}

const shade = (value: number, tint: number, light: number, glow: number) => 255 * Math.min(1, ((value / 255) ** 2.2 * tint * (light * 1.7 + glow * 2)) ** (1 / 2.2));

/// Згори й збоку, вписано в рамку.
function placeOnPicture(points: ArrayLike<number>, count: number, { width, height, yaw }: PictureFrame): Float32Array {
  const spots = new Float32Array(count * 3);
  const [min, max] = [[Infinity, Infinity], [-Infinity, -Infinity]];
  for (let index = 0; index < count; index += 1) {
    const [x, y, z] = [points[index * 3], points[index * 3 + 1], points[index * 3 + 2]];
    const near = x * Math.sin(yaw) + z * Math.cos(yaw);
    const seen = [x * Math.cos(yaw) - z * Math.sin(yaw), -(y * Math.cos(PITCH) - near * Math.sin(PITCH)), near * Math.cos(PITCH) + y * Math.sin(PITCH)];
    spots.set(seen, index * 3);
    for (const axis of [0, 1]) { min[axis] = Math.min(min[axis], seen[axis]); max[axis] = Math.max(max[axis], seen[axis]); }
  }
  const scale = Math.min((width - 10) / Math.max(max[0] - min[0], 1e-3), (height - 10) / Math.max(max[1] - min[1], 1e-3));
  for (let index = 0; index < count * 3; index += 3) for (const axis of [0, 1]) spots[index + axis] = (axis ? height : width) / 2 + (spots[index + axis] - (min[axis] + max[axis]) / 2) * scale;
  return spots;
}
