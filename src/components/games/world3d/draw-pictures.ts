import { ShapeUtils, Vector2, type WebGLRenderer } from "three";
import { buildMediaImageUrl, buildSiteImageUrl } from "@/lib/media-url";
import type { BlockNode, PictureFrame, WorldNode } from "@/rules/world3d/nodes";
import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import type { SheetSet } from "../world-client";
import { hexTint, type MeshWriter, type Tint } from "./mesh-writer";
import { buildLevels, findArea, LEAST_SLOT, placeSlots, RIM_SHARE, traceOutline, type Slot, type Spot } from "./picture-shape";
import { SURFACE_LAYERS } from "./surface-layers";
import { findPhotoTone } from "./surface-photos";
import { findStorage, growColorLayers, SHEET_SIDES, type SurfaceTextures } from "./surface-textures";

/// key міняється з місцем картинки, тож блок перемальовується рівно тоді, коли змінився його вигляд.
export type PictureLook = { key: string; layer: number; corner: Spot; share: number; outline: Spot[][]; tints: Tint[][] };
type Place = { slot: Slot; picture: string; frame: PictureFrame; state: "queued" | "loading" | "ready" | "broken"; tries: number; askAt: number; pixels?: Uint8ClampedArray; look?: PictureLook };
type Wish = { key: string; picture: string; frame: PictureFrame; side: number };

/// Скільки памʼяті відеокарти разом із дрібними рівнями забирають усі картинки світу.
const BUDGET_MIB: Record<SheetSet, number> = { light: 8, high: 32, ultra: 32 };
const DOTS_PER_METER: Record<SheetSet, number> = { light: 80, high: 160, ultra: 160 };
const MOST_SIDE = 512;
const WHOLE: PictureFrame = [0, 0, 1000, 1000];
/// Ширини, які віддає оптимізатор сайту.
const SITE_WIDTHS = [64, 128, 256, 384, 640, 1080];
const LOADS_AT_ONCE = 4;
const GROW_BY = 4;
const RETRY_AFTER_MS = [1000, 3000, 9000];
/// Нові картинки показуємо гуртом: кожен показ перезбирає квартал.
const SHOW_EVERY_MS = 1000;
const HANG_SLICE_MS = 4;
const M = 0.001;
const FLAT_MM = 20;
const [RIM_TONE, FOOT_TONE] = [1, 0.62];
/// Чорна річ без цього проблиску в кімнаті стає діркою: фарба й метал удень сіріші за чорнило картинки.
const LEAST_SIDE = 0.045;
const TINT_SIDE = 32;
/// Кришка під картинкою закриває щілини між силуетом і боками.
const LID_DROP = 0.012;

export class BlockPictures {
  textures: SurfaceTextures | null = null;
  private readonly places = new Map<string, Place>();
  private readonly side: number;
  private readonly most: number;
  private taken = 0;
  private hanging: Steps<void> | null = null;
  private hasNews = false;
  private shownAt = 0;
  private loads = new AbortController();

  constructor(private readonly renderer: WebGLRenderer, private readonly shown: { value: unknown }, private readonly sheets: SheetSet) {
    this.side = SHEET_SIDES[sheets];
    this.most = Math.floor((BUDGET_MIB[sheets] * 2 ** 20) / ((this.side ** 2 * 4 * 4) / 3));
  }

  /// Скільки шарів набору потрібно всім відомим картинкам.
  get layers() { return Math.ceil(this.taken / (this.side / LEAST_SLOT) ** 2); }

  /// Лише роздає місця. Прибрана картинка своє лишає за собою, доки вистачає місця: редактор може її повернути.
  show(nodes: readonly WorldNode[]) {
    const wishes = this.listWishes(nodes);
    if (this.place(wishes.filter(({ key }) => !this.places.has(key)))) return;
    this.forgetAll();
    this.place(this.squeeze(wishes));
  }

  find = (block: BlockNode): PictureLook | "waiting" | null => {
    const place = this.places.get(findKey(block));
    if (!place || place.state === "broken") return null;
    return place.look ?? (place.tries ? null : "waiting");
  };

  /// Кличуть після кадру: картинки готуються по одній, порціями. true — є що перемалювати.
  advance(): boolean {
    const { textures } = this;
    if (!textures || !this.places.size) return false;
    if (textures.color.depth < SURFACE_LAYERS.length + this.layers) {
      growColorLayers(this.renderer, textures, SURFACE_LAYERS.length + Math.min(this.most, Math.ceil(this.layers / GROW_BY) * GROW_BY));
      this.shown.value = textures.color.texture;
      return false;
    }
    const places = [...this.places];
    const landed = !this.hanging && places.find(([, place]) => place.pixels);
    if (landed) this.hanging = this.hang(...landed);
    if (this.hanging && runSlice(this.hanging, HANG_SLICE_MS)) this.hanging = null;
    this.askMore(places);
    const isDone = !places.some(([, { state }]) => state === "queued" || state === "loading");
    if (!this.hasNews || (!isDone && performance.now() - this.shownAt < SHOW_EVERY_MS)) return false;
    this.hasNews = false;
    this.shownAt = performance.now();
    return true;
  }

  dispose() {
    this.forgetAll();
    this.textures = null;
  }

  private listWishes(nodes: readonly WorldNode[]): Wish[] {
    const wishes = new Map<string, Wish>();
    for (const node of nodes) {
      const key = node.kind === "block" ? findKey(node) : "";
      if (node.kind !== "block" || !node.picture || !key) continue;
      const dots = (Math.max(node.size[0], node.size[2]) * M * DOTS_PER_METER[this.sheets]) / (1 - RIM_SHARE * 2);
      const side = Math.min(MOST_SIDE, this.side, Math.max(LEAST_SLOT * 4, 2 ** Math.round(Math.log2(dots))));
      wishes.set(key, { key, picture: node.picture, frame: node.pictureFrame ?? WHOLE, side: Math.max(side, wishes.get(key)?.side ?? 0) });
    }
    return [...wishes.values()].sort((left, right) => right.side - left.side || (left.key < right.key ? -1 : 1));
  }

  private place(wishes: readonly Wish[]): boolean {
    const plan = placeSlots(wishes.map(({ side }) => side), { side: this.side, layers: this.most, from: this.taken });
    if (!plan) return false;
    this.taken = plan.next;
    wishes.forEach(({ key, picture, frame }, index) => this.places.set(key, { slot: plan.slots[index], picture, frame, state: "queued", tries: 0, askAt: 0 }));
    return true;
  }

  /// Тісно — меншає по одній найбільшій, доки не вмістяться всі.
  private squeeze(wishes: readonly Wish[]): Wish[] {
    const sides = wishes.map(({ side }) => side);
    let excess = sides.reduce((sum, side) => sum + side ** 2, 0) - this.most * this.side ** 2;
    while (excess > 0 && sides[0] > LEAST_SLOT) {
      const at = sides.lastIndexOf(sides[0]);
      excess -= sides[at] ** 2 * 0.75;
      sides[at] /= 2;
    }
    // shortcut: понад 6144 різні картинки в одному світі лишаються коробами, межа блоків світу настає раніше.
    return wishes.map((wish, index) => ({ ...wish, side: sides[index] })).slice(0, this.most * (this.side / LEAST_SLOT) ** 2);
  }

  private forgetAll() {
    this.loads.abort();
    this.loads = new AbortController();
    this.hanging = null;
    this.places.clear();
    this.taken = 0;
  }

  private askMore(places: readonly [string, Place][]) {
    let free = LOADS_AT_ONCE - places.filter(([, { state }]) => state === "loading").length;
    const now = performance.now();
    for (const [, place] of places) {
      if (!free) return;
      if (place.state !== "queued" || place.askAt > now) continue;
      place.state = "loading";
      free -= 1;
      void this.load(place, this.loads.signal);
    }
  }

  private async load(place: Place, signal: AbortSignal) {
    try {
      place.pixels = await loadPixels(place, signal);
    } catch (error) {
      if (signal.aborted) return;
      const wait = error instanceof MissingPicture ? undefined : RETRY_AFTER_MS[place.tries];
      place.tries += 1;
      place.askAt = performance.now() + (wait ?? 0);
      place.state = wait === undefined ? "broken" : "queued";
      this.hasNews = true;
    }
  }

  private *hang(key: string, place: Place): Steps<void> {
    const { slot, pixels } = place;
    place.pixels = undefined;
    const levels = yield* buildLevels(pixels!, slot.side);
    yield;
    const outline = traceOutline(levels, slot.side);
    yield;
    this.hasNews = true;
    place.state = outline ? "ready" : "broken";
    if (!outline) return;
    this.write(slot, levels);
    const inner = 1 - RIM_SHARE * 2;
    place.look = {
      key: `${key} ${slot.layer} ${slot.x} ${slot.y} ${slot.side}`, layer: SURFACE_LAYERS.length + slot.layer, share: (slot.side * inner) / this.side,
      corner: [(slot.x + slot.side * RIM_SHARE) / this.side, (slot.y + slot.side * RIM_SHARE) / this.side], outline, tints: outline.map((loop) => loop.map((spot) => readTint(levels, slot.side, spot))),
    };
  }

  private write({ layer, x, y, side }: Slot, levels: readonly Uint8Array[]) {
    const { state } = this.renderer;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    state.bindTexture(gl.TEXTURE_2D_ARRAY, findStorage(this.renderer, this.textures!.color));
    for (const [name, value] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 4], [gl.UNPACK_ROW_LENGTH, 0]] as const) state.pixelStorei(name, value);
    levels.forEach((pixels, level) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, x >> level, y >> level, SURFACE_LAYERS.length + layer, side >> level, side >> level, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels));
    state.unbindTexture();
  }
}

const findKey = ({ shape, picture, pictureFrame }: BlockNode) => (picture && shape === "box" ? `${picture} ${(pictureFrame ?? WHOLE).join()}` : "");

/// Картинки немає взагалі: повторювати марно.
class MissingPicture extends Error {}

async function loadPixels({ picture, frame: [left, top, width, height], slot: { side } }: Place, signal: AbortSignal): Promise<Uint8ClampedArray> {
  const rim = side * RIM_SHARE;
  const inner = side - rim * 2;
  const wide = SITE_WIDTHS.find((value) => value >= (inner * 1000) / width) ?? SITE_WIDTHS[SITE_WIDTHS.length - 1];
  // Без цього заголовка оптимізатор віддає JPEG, а в ньому прозорості немає.
  const answer = await fetch(buildSiteImageUrl(buildMediaImageUrl(picture, "full"), wide), { headers: { accept: "image/webp" }, signal });
  if (!answer.ok) throw answer.status >= 500 || answer.status === 429 ? new Error(`${picture}: ${answer.status}`) : new MissingPicture(picture);
  const image = await createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const canvas = Object.assign(document.createElement("canvas"), { width: side, height: side });
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, (left / 1000) * image.width, (top / 1000) * image.height, (width / 1000) * image.width, (height / 1000) * image.height, rim, rim, inner, inner);
  image.close();
  return context.getImageData(0, 0, side, side).data;
}

/// Світліші точки довкола краю важать більше: обведення картинки чорне, а річ під ним — ні.
export function readTint(levels: readonly Uint8Array[], side: number, [x, y]: Spot): Tint {
  const size = Math.min(TINT_SIDE, side);
  const level = levels[Math.log2(side / size)];
  const [column, row] = [x, y].map((value) => Math.floor((RIM_SHARE + value * (1 - RIM_SHARE * 2)) * size - value));
  const sum = [0, 0, 0, 0];
  for (let down = row - 1; down <= row + 1; down += 1) for (let across = column - 1; across <= column + 1; across += 1) {
    if (down < 0 || across < 0 || down >= size || across >= size) continue;
    const at = (down * size + across) * 4;
    const tint = [0, 1, 2].map((channel) => (level[at + channel] / 255) ** 2) as unknown as Tint;
    const weight = level[at + 3] * (readLight(tint) + 1e-4);
    tint.forEach((value, channel) => { sum[channel] += value * weight; });
    sum[3] += weight;
  }
  return sum.slice(0, 3).map((value) => value / (sum[3] || 1)) as unknown as Tint;
}

const readLight = ([red, green, blue]: Tint) => red * 0.2 + green * 0.7 + blue * 0.1;

export function liftBlack(tint: Tint): Tint {
  const missing = Math.max(0, LEAST_SIDE - readLight(tint));
  return [tint[0] + missing, tint[1] + missing, tint[2] + missing];
}

const PLASTER = hexTint(findPhotoTone("plaster")!);
const dyePlaster = (tint: Tint, by: number) => tint.map((value, channel) => Math.min(4, (value * by) / PLASTER[channel])) as unknown as Tint;

/// Верх — картинка з прозорістю по силуету, боки — силует, видавлений до висоти. Верх картинки дивиться на −Z.
export function drawPictureBlock(writer: MeshWriter, node: BlockNode, look: PictureLook) {
  const [width, height, depth] = node.size.map((size) => size * M);
  layPicture(writer, { width, height, depth }, look);
  if (node.size[1] <= FLAT_MM) return;
  writer.use({ layer: "plaster" });
  const put = ([x, y]: Spot, up: number) => [(x - 0.5) * width, up, (y - 0.5) * depth] as const;
  look.outline.forEach((loop, index) => raiseSides(writer, loop.map((spot) => put(spot, 0)), look.tints[index], height));
  layLid(writer, look, (spot) => put(spot, height - Math.min(LID_DROP, height / 4)));
}

function layPicture(writer: MeshWriter, { width, height, depth }: { width: number; height: number; depth: number }, { layer, corner, share }: PictureLook) {
  /// Півполя довкола рамки: край силуету обрізає прозорість, а не геометрія.
  const over = RIM_SHARE / 2 / (1 - RIM_SHARE * 2);
  const [x, z, from, to] = [width * (0.5 + over), depth * (0.5 + over), -over, 1 + over];
  const pick = (u: number, v: number): [number, number] => [corner[0] + u * share, corner[1] + v * share];
  writer.usePicture(layer).quad([-x, height, z], [x, height, z], [x, height, -z], [-x, height, -z], { uvs: [pick(from, to), pick(to, to), pick(to, from), pick(from, from)] });
}

type Point = readonly [x: number, y: number, z: number];

function raiseSides(writer: MeshWriter, foot: readonly Point[], tints: readonly Tint[], height: number) {
  const count = foot.length;
  const faces = foot.map(([x, , z], index): Point => {
    const [nextX, , nextZ] = foot[(index + 1) % count];
    const length = Math.hypot(nextX - x, nextZ - z) || 1;
    return [(nextZ - z) / length, 0, (x - nextX) / length];
  });
  /// Пологий злам світиться плавно, кут лишається кутом.
  const soften = (own: Point, other: Point): Point => {
    if (own[0] * other[0] + own[2] * other[2] < 0.6) return own;
    const length = Math.hypot(own[0] + other[0], own[2] + other[2]);
    return [(own[0] + other[0]) / length, 0, (own[2] + other[2]) / length];
  };
  const sides = tints.map(liftBlack);
  let along = 0;
  foot.forEach(([x, , z], index) => {
    const next = (index + 1) % count;
    const [nextX, , nextZ] = foot[next];
    const [start, end] = [soften(faces[index], faces[(index + count - 1) % count]), soften(faces[index], faces[next])];
    const far = along + Math.hypot(nextX - x, nextZ - z);
    writer.quad([nextX, 0, nextZ], [x, 0, z], [x, height, z], [nextX, height, nextZ], {
      normals: [end, start, start, end], uvs: [[far, 0], [along, 0], [along, height], [far, height]],
      tints: [dyePlaster(sides[next], FOOT_TONE), dyePlaster(sides[index], FOOT_TONE), dyePlaster(sides[index], RIM_TONE), dyePlaster(sides[next], RIM_TONE)],
    });
    along = far;
  });
}

function layLid(writer: MeshWriter, { outline, tints }: PictureLook, put: (spot: Spot) => Point) {
  const loops = outline.map((loop, index) => ({ loop, tints: tints[index] }));
  const holes = loops.filter(({ loop }) => findArea(loop) < 0);
  for (const body of loops.filter(({ loop }) => findArea(loop) > 0)) {
    const inside = holes.filter(({ loop }) => isInside(loop[0], body.loop));
    const spots = [body, ...inside].flatMap(({ loop, tints: own }) => loop.map((spot, index) => ({ spot, tint: own[index] })));
    const toVectors = (loop: readonly Spot[]) => loop.map(([x, y]) => new Vector2(x, y));
    for (const corners of ShapeUtils.triangulateShape(toVectors(body.loop), inside.map(({ loop }) => toVectors(loop)))) {
      const ordered = findArea(corners.map((corner) => spots[corner].spot)) > 0 ? [...corners].reverse() : corners;
      for (const corner of ordered) {
        const point = put(spots[corner].spot);
        writer.vertex(point, [0, 1, 0], point[2], point[0], dyePlaster(spots[corner].tint, RIM_TONE));
      }
    }
  }
}

const isInside = ([x, y]: Spot, loop: readonly Spot[]) => loop.reduce((isIn, [ax, ay], index) => {
  const [bx, by] = loop[(index + 1) % loop.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !isIn : isIn;
}, false);
