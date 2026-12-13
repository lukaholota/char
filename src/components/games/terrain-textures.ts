import { buildTileTextureUrl, findTileWidthCells, isNaturalTile } from "@/lib/refs/map-tiles";
import type { TileLook } from "@/rules/map-terrain";

const TEXTURE_EDGE = 1024;
const MOSAIC_EDGE = 2048;
const MOSAIC_TILES = 4;
const PATCH_SPREAD = 1.6;
const CACHED_TEXTURES = 80;
const STRIP_RATIO = 3;
const MISSING_TILE_COLOR = "#6b6459";

type Fill = CanvasPattern | string;

const pendingImages = new Map<string, Promise<void>>();
const tileImages = new Map<string, HTMLImageElement>();
const textures = new Map<string, HTMLCanvasElement>();

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Браузер не дав полотно для мапи");
  return context;
}

/// Невідома картинка не зупиняє мапу: місце заливається сірим, а наступне малювання спробує ще раз.
export async function loadTiles(keys: readonly string[]): Promise<void> {
  await Promise.all(keys.map((key) => (tileImages.has(key) ? undefined : (pendingImages.get(key) ?? startLoading(key)))));
}

function startLoading(key: string): Promise<void> {
  const image = new Image();
  const loading = new Promise<void>((resolve) => {
    image.onload = () => {
      tileImages.set(key, image);
      resolve();
    };
    image.onerror = () => resolve();
    image.src = buildTileTextureUrl(key);
  }).finally(() => pendingImages.delete(key));
  pendingImages.set(key, loading);
  return loading;
}

export const isStripTile = (key: string) => {
  const image = tileImages.get(key);
  return image !== undefined && image.naturalWidth / image.naturalHeight >= STRIP_RATIO;
};

export function buildTileFill(context: CanvasRenderingContext2D, look: TileLook, cellPixels: number): Fill {
  const image = tileImages.get(look.tile);
  if (!image) return MISSING_TILE_COLOR;
  const width = Math.max(2, (findTileWidthCells(look.tile) * cellPixels * look.scale) / 100);
  /// Плитку одразу зменшуємо до розміру на мапі: візерунок, стиснутий під час заливки, мерехтить.
  const drawnWidth = Math.min(Math.round(width), look.isShuffled ? MOSAIC_EDGE / MOSAIC_TILES : TEXTURE_EDGE, image.naturalWidth);
  const texture = findTexture("tile", look, drawnWidth, () => {
    const tile = drawColoredTile(look, image, drawnWidth, (drawnWidth * image.naturalHeight) / image.naturalWidth);
    return !look.isShuffled ? tile : isNaturalTile(look.tile) ? buildBlendedMosaic(tile) : buildFlippedMosaic(tile);
  });
  return buildPattern(context, texture, new DOMMatrix().scale(width / drawnWidth));
}

export function buildStripFill(context: CanvasRenderingContext2D, look: TileLook, thickness: number, placement: DOMMatrix): Fill {
  const image = tileImages.get(look.tile);
  if (!image) return MISSING_TILE_COLOR;
  const height = Math.max(1, Math.min(Math.round(thickness), image.naturalHeight * 2));
  const width = Math.min(TEXTURE_EDGE * 2, Math.max(2, (height * image.naturalWidth * look.scale) / image.naturalHeight / 100));
  return buildPattern(context, findTexture("strip", look, height, () => drawColoredTile(look, image, width, height)), placement.scale(thickness / height));
}

function buildPattern(context: CanvasRenderingContext2D, texture: HTMLCanvasElement, placement: DOMMatrix): Fill {
  const pattern = context.createPattern(texture, "repeat");
  pattern?.setTransform(placement);
  return pattern ?? MISSING_TILE_COLOR;
}

/// Ключ — розмір самої текстури: на великому зумі він сталий, тож зум не збирає її наново.
function findTexture(kind: "tile" | "strip", look: TileLook, size: number, build: () => HTMLCanvasElement): HTMLCanvasElement {
  const key = JSON.stringify([kind, look.tile, look.scale, look.hue, look.saturation, look.brightness, look.contrast, look.isShuffled, size]);
  const texture = textures.get(key) ?? build();
  textures.delete(key);
  textures.set(key, texture);
  if (textures.size > CACHED_TEXTURES) textures.delete(textures.keys().next().value!);
  return texture;
}

function drawColoredTile(look: TileLook, image: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  const context = getContext(canvas);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (look.hue || look.saturation !== 100 || look.brightness !== 100 || look.contrast !== 100) recolor(context, look);
  return canvas;
}

/// Піксельна матриця замість ctx.filter: його немає в Safari.
function recolor(context: CanvasRenderingContext2D, { hue, saturation, brightness, contrast }: TileLook) {
  const pixels = context.getImageData(0, 0, context.canvas.width, context.canvas.height);
  const { data } = pixels;
  const matrix = buildColorMatrix((hue * Math.PI) / 180, saturation / 100);
  const gain = (brightness / 100) * (contrast / 100);
  const lift = 127.5 * (1 - contrast / 100);
  for (let index = 0; index < data.length; index += 4) {
    const [red, green, blue] = [data[index], data[index + 1], data[index + 2]];
    for (let part = 0; part < 3; part += 1) data[index + part] = (matrix[part * 3] * red + matrix[part * 3 + 1] * green + matrix[part * 3 + 2] * blue) * gain + lift;
  }
  context.putImageData(pixels, 0, 0);
}

/// Ті самі коефіцієнти яскравості, що в CSS-фільтрах hue-rotate й saturate.
function buildColorMatrix(angle: number, saturation: number): number[] {
  const [cos, sin] = [Math.cos(angle) * saturation, Math.sin(angle) * saturation];
  return [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.14, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072,
  ];
}

/// Випадковість має збігатися в усіх гравців, тож зерно стале.
export function createRandom(seed: string): () => number {
  let state = [...seed].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/// Дошки й кладка лишаються рівними: плитка лише перевертається.
function buildFlippedMosaic(tile: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = createCanvas(tile.width * MOSAIC_TILES, tile.height * MOSAIC_TILES);
  const context = getContext(canvas);
  const random = createRandom("mosaic");
  forEachMosaicTile((column, row) => {
    context.setTransform(random() < 0.5 ? 1 : -1, 0, 0, random() < 0.5 ? 1 : -1, (column + 0.5) * tile.width, (row + 0.5) * tile.height);
    context.drawImage(tile, -tile.width / 2, -tile.height / 2);
  });
  return canvas;
}

/// Траву й землю повертаємо на довільний кут і змішуємо мʼякими краями — повторів не видно, швів теж.
function buildBlendedMosaic(tile: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = createCanvas(tile.width * MOSAIC_TILES, tile.height * MOSAIC_TILES);
  const context = getContext(canvas);
  const random = createRandom("mosaic");
  context.fillStyle = context.createPattern(tile, "repeat")!;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const size = Math.max(tile.width, tile.height) * PATCH_SPREAD;
  forEachMosaicTile((column, row) => {
    const patch = drawTurnedPatch(tile, size, random() * Math.PI * 2, random() < 0.5);
    const [left, top] = [(column + 0.5) * tile.width - size / 2, (row + 0.5) * tile.height - size / 2];
    for (const shiftX of [-canvas.width, 0, canvas.width]) for (const shiftY of [-canvas.height, 0, canvas.height]) context.drawImage(patch, left + shiftX, top + shiftY);
  });
  return canvas;
}

function drawTurnedPatch(tile: HTMLCanvasElement, size: number, angle: number, isMirrored: boolean): HTMLCanvasElement {
  const patch = createCanvas(size, size);
  const context = getContext(patch);
  context.translate(size / 2, size / 2);
  context.rotate(angle);
  if (isMirrored) context.scale(-1, 1);
  context.fillStyle = context.createPattern(tile, "repeat")!;
  context.fillRect(-size, -size, size * 2, size * 2);
  context.resetTransform();
  const feather = context.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size / 2);
  feather.addColorStop(0, "#000");
  feather.addColorStop(1, "transparent");
  context.globalCompositeOperation = "destination-in";
  context.fillStyle = feather;
  context.fillRect(0, 0, size, size);
  return patch;
}

function forEachMosaicTile(visit: (column: number, row: number) => void) {
  for (let row = 0; row < MOSAIC_TILES; row += 1) for (let column = 0; column < MOSAIC_TILES; column += 1) visit(column, row);
}
