import { listItemLooks, type TerrainItem, type TileFlow, type TileLook } from "@/rules/map-terrain";
import { createStrokeBounds } from "@/rules/map-terrain-rooms";
import { clearCanvas, drawStrokeMask, fillOutline, stampStroke, type TerrainPainter, type TerrainSurface } from "./terrain-canvas";
import { buildTileFill, createCanvas, getContext } from "./terrain-textures";

const SLICE = 4;
type WaterLayer = { look: TileLook; flow: TileFlow; mask: HTMLCanvasElement };
export type WaterScene = { layers: WaterLayer[]; surface: TerrainSurface; waved: HTMLCanvasElement; still: HTMLCanvasElement };

const isFlowing = (look: TileLook | null): look is TileLook & { flow: TileFlow } => Boolean(look?.flow && Object.entries(look.flow).some(([name, value]) => name !== "waveLength" && value !== 0));
export const hasFlowingTiles = (items: readonly TerrainItem[]) => items.some((item) => item.kind !== "wall" && listItemLooks(item).some(isFlowing));

/// Рухається лише те, що видно: стіни, сушу й мазки поверх води вирізаємо з маски один раз, а не щокадру.
export function buildWaterScene(items: readonly TerrainItem[], painter: TerrainPainter, surface: TerrainSurface): WaterScene {
  const createLayer = () => createCanvas(surface.width, surface.height);
  const scratch = createLayer();
  const findBounds = createStrokeBounds(items, surface.aspect);
  const [floorMasks, strokeMasks] = [new Map<string, WaterLayer>(), new Map<string, WaterLayer>()];
  const findMask = (masks: Map<string, WaterLayer>, look: TileLook & { flow: TileFlow }) => {
    const key = JSON.stringify(look);
    const layer = masks.get(key) ?? { look, flow: look.flow, mask: createLayer() };
    masks.set(key, layer);
    return getContext(layer.mask);
  };
  const cutAll = (masks: Map<string, WaterLayer>, cut: (context: CanvasRenderingContext2D) => void) => masks.forEach((layer) => cut(getContext(layer.mask)));

  for (const item of items) {
    if (item.kind === "stroke") {
      const box = drawStrokeMask(item, scratch, surface, findBounds(item));
      if (!box) continue;
      cutAll(strokeMasks, (context) => stampStroke(context, scratch, box, surface.view, item.opacity, "destination-out"));
      if (isFlowing(item.look)) stampStroke(findMask(strokeMasks, item.look), scratch, box, surface.view, item.opacity, "source-over");
    } else if ((item.kind === "room" && item.floor) || (item.kind === "erase" && item.target !== "walls")) {
      for (const masks of [floorMasks, strokeMasks]) cutAll(masks, (context) => fillOutline(context, item, surface, "#000", "destination-out"));
      if (item.kind === "room" && isFlowing(item.floor)) fillOutline(findMask(floorMasks, item.floor), item, surface, "#000", "source-over");
    }
  }
  const punch = (context: CanvasRenderingContext2D, layer: HTMLCanvasElement) => {
    context.globalCompositeOperation = "destination-out";
    context.drawImage(layer, 0, 0, surface.width, surface.height);
    context.globalCompositeOperation = "source-over";
  };
  cutAll(floorMasks, (context) => punch(context, painter.paint));
  for (const masks of [floorMasks, strokeMasks]) cutAll(masks, (context) => punch(context, painter.walls));
  return { layers: [...floorMasks.values(), ...strokeMasks.values()], surface, waved: createLayer(), still: scratch };
}

export function drawWaterFrame(out: HTMLCanvasElement, { layers, surface, waved, still }: WaterScene, seconds: number, seenMask: HTMLCanvasElement | null) {
  const context = getContext(out);
  clearCanvas(out);
  for (const { look, flow, mask } of layers) {
    drawDrift(getContext(still), look, flow, surface, seconds);
    bendSlices(getContext(waved), still, surface, flow.waveX * surface.cell, flow, seconds, "rows");
    bendSlices(getContext(still), waved, surface, flow.waveY * surface.cell, flow, seconds * 0.83 + 2, "columns");
    const bent = getContext(still);
    bent.globalCompositeOperation = "destination-in";
    bent.drawImage(mask, 0, 0);
    bent.globalCompositeOperation = "source-over";
    context.drawImage(still, 0, 0);
  }
  if (!seenMask) return;
  context.globalCompositeOperation = "destination-in";
  context.drawImage(seenMask, 0, 0, out.width, out.height);
  context.globalCompositeOperation = "source-over";
}

function drawDrift(context: CanvasRenderingContext2D, look: TileLook, flow: TileFlow, { width, height, cell }: TerrainSurface, seconds: number) {
  const [x, y] = [flow.driftX * cell * seconds, flow.driftY * cell * seconds];
  context.save();
  context.fillStyle = buildTileFill(context, look, cell);
  context.translate(x, y);
  context.fillRect(-x, -y, width, height);
  context.restore();
}

/// Хвиля — зсув тонких смужок за синусом; на краю мапи зсунута смужка притискається, щоб не лишити щілини.
function bendSlices(context: CanvasRenderingContext2D, source: HTMLCanvasElement, { width, height, cell }: TerrainSurface, reach: number, { waveLength, waveSpeed }: TileFlow, seconds: number, direction: "rows" | "columns") {
  context.clearRect(0, 0, width, height);
  const isRows = direction === "rows";
  const along = isRows ? height : width;
  for (let at = 0; at < along; at += SLICE) {
    const shift = Math.sin((at / (waveLength * cell) + seconds * waveSpeed) * Math.PI * 2) * reach;
    const slice = Math.min(SLICE, along - at);
    const [from, stretch] = [reach + shift, 2 * reach];
    if (isRows) context.drawImage(source, from, at, width - stretch, slice, 0, at, width, slice);
    else context.drawImage(source, at, from, slice, height - stretch, at, 0, slice, height);
  }
}
