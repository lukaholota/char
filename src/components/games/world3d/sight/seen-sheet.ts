import { FLOOR_TILE_PX, type FloorSide } from "@/rules/world3d/sight/floor";
import { readFloor, WorldRequestError, type FloorPicture, type WorldRef } from "../../world-client";
import type { PictureSource } from "../draw-underlay";
import { isWorthRetrying } from "./seen-keeper";

type Props = { world: WorldRef; heroId: number | null; side: FloorSide; show(picture: PictureSource): void };
type Tile = FloorPicture["tiles"][number];

const ASK_GAP_MS = 400;
const RETRY_MS = 15_000;
const TILES_AT_ONCE = 6;
/// Довша сторона копії, за якою трава знає, де картинки ще немає.
const INK_SIDE = 256;

/// Аркуш побаченого: сервер дає лише те, що бачили герої, решта прозора. Не відповів — лежить звичайна земля.
export class SeenSheet {
  private readonly off = new AbortController();
  private readonly canvas = document.createElement("canvas");
  private readonly drawn = new Map<string, Tile>();
  private look: string | null = null;
  private askedLook: string | null = null;
  private isTalking = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly props: Props) {}

  lookFrom(look: string) {
    this.look = look;
    if (!this.isTalking && !this.timer) void this.talk();
  }

  dispose() {
    this.off.abort();
    if (this.timer) clearTimeout(this.timer);
    this.canvas.width = this.canvas.height = 0;
  }

  private async talk() {
    if (this.look === this.askedLook) return;
    const { look } = this;
    this.isTalking = true;
    let restMs = ASK_GAP_MS;
    try {
      await this.bring();
      this.askedLook = look;
    } catch (error) {
      if (this.off.signal.aborted) return;
      if (!this.drawn.size) this.props.show(null);
      if (isWorthRetrying(error)) restMs = RETRY_MS;
      else this.askedLook = look;
    } finally {
      this.isTalking = false;
    }
    if (this.off.signal.aborted) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.talk();
    }, restMs);
  }

  private async bring() {
    const { props: { world, side, heroId }, off: { signal }, drawn } = this;
    const { frame, tiles } = await readFloor(world, side, heroId, signal);
    const isSameFrame = frame[0] === this.canvas.width && frame[1] === this.canvas.height;
    const changed = isSameFrame ? tiles.filter(({ at, url }) => drawn.get(String(at))?.url !== url) : tiles;
    const { images, failure } = await readTiles(changed, signal);
    signal.throwIfAborted();
    if (!isSameFrame) {
      [this.canvas.width, this.canvas.height] = frame;
      drawn.clear();
    }
    const left = new Set(tiles.map(({ at }) => String(at)));
    const gone = [...drawn.values()].filter(({ at }) => !left.has(String(at)));
    gone.forEach((tile) => this.wipe(tile));
    images.forEach(({ tile, image }) => this.draw(tile, image));
    if (images.length || gone.length || !drawn.size) await this.showSheet();
    if (failure) throw failure;
  }

  private wipe({ at }: Tile) {
    const [left, top] = at.map((step) => step * FLOOR_TILE_PX);
    this.canvas.getContext("2d")!.clearRect(left, top, FLOOR_TILE_PX, FLOOR_TILE_PX);
    this.drawn.delete(String(at));
  }

  private draw(tile: Tile, image: ImageBitmap) {
    this.wipe(tile);
    this.canvas.getContext("2d")!.drawImage(image, tile.at[0] * FLOOR_TILE_PX, tile.at[1] * FLOOR_TILE_PX);
    image.close();
    this.drawn.set(String(tile.at), tile);
  }

  /// shortcut: на відеокарту їде весь аркуш; якщо кадр під час руху помітно довшає — слати лише змінені шматки.
  private async showSheet() {
    const { canvas, drawn, props: { show }, off: { signal } } = this;
    if (!drawn.size) return show(null);
    const isInked = readInk(canvas);
    const image = await createImageBitmap(canvas, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    if (signal.aborted) image.close();
    else show({ image, isInked });
  }
}

/// По кілька водночас: сервер ріже кожен шматок окремо. Не приїхав один — решту однаково показуємо.
async function readTiles(tiles: readonly Tile[], signal: AbortSignal) {
  const waiting = [...tiles];
  const images: { tile: Tile; image: ImageBitmap }[] = [];
  let failure: unknown = null;
  await Promise.all(Array.from({ length: TILES_AT_ONCE }, async () => {
    for (let tile = waiting.shift(); tile; tile = waiting.shift()) {
      try {
        images.push({ tile, image: await readTile(tile.url, signal) });
      } catch (error) {
        failure = error;
      }
    }
  }));
  if (signal.aborted) images.forEach(({ image }) => image.close());
  return { images, failure };
}

async function readTile(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const answer = await fetch(url, { signal });
  if (!answer.ok) throw new WorldRequestError(answer.status);
  return createImageBitmap(await answer.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}

function readInk(canvas: HTMLCanvasElement): (u: number, v: number) => boolean {
  const share = Math.min(1, INK_SIDE / Math.max(canvas.width, canvas.height));
  const [width, height] = [canvas.width, canvas.height].map((side) => Math.max(1, Math.round(side * share)));
  const context = Object.assign(document.createElement("canvas"), { width, height }).getContext("2d", { willReadFrequently: true })!;
  context.drawImage(canvas, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const clamp = (share: number, side: number) => Math.max(0, Math.min(side - 1, Math.floor(share * side)));
  return (u, v) => data[(clamp(v, height) * width + clamp(u, width)) * 4 + 3] > 127;
}
