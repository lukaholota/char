import { METERS_PER_FOOT } from "@/rules/cast-show";
import { FEET_PER_CELL } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import { PAINT_LAYERS, type PaintLayer } from "./painting";

export type StageHosts = Record<PaintLayer, HTMLElement>;
/// Видима частина мапи: частки від лівого верхнього кута й ширина всієї мапи в пікселях екрана.
export interface SeenPart { left: number; top: number; right: number; bottom: number; boardPx: number }
type ToShare = (point: { clientX: number; clientY: number }) => TokenPosition | null;

const LARGEST_RATIO = 1.5;
const clampShare = (share: number) => Math.min(1, Math.max(0, share));

const PLAIN_TOKEN_METERS = 1.5;

/// Без сітки масштабу немає, тож за мірку править звичайна фігура.
export function measureMetersWide(columns: number | null, boardPx: number, plainTokenPx: number): number {
  return columns ? columns * FEET_PER_CELL * METERS_PER_FOOT : boardPx / plainTokenPx * PLAIN_TOKEN_METERS;
}

/// null — мапи зараз не видно. Кути рахує сама мапа, тож повернута на чверть вона міряється так само.
export function findSeenPart(board: HTMLElement, viewport: HTMLElement, toShare: ToShare): SeenPart | null {
  const rect = board.getBoundingClientRect(), frame = viewport.getBoundingClientRect();
  const edges = { left: Math.max(0, frame.left), top: Math.max(0, frame.top), right: Math.min(window.innerWidth, frame.right), bottom: Math.min(window.innerHeight, frame.bottom) };
  const near = toShare({ clientX: edges.left, clientY: edges.top }), far = toShare({ clientX: edges.right, clientY: edges.bottom });
  if (!near || !far || edges.right <= edges.left || edges.bottom <= edges.top) return null;
  const [left, right] = [near.x, far.x].map(clampShare).toSorted((a, b) => a - b), [top, bottom] = [near.y, far.y].map(clampShare).toSorted((a, b) => a - b);
  const zoom = Math.sqrt(rect.width * rect.height / (board.offsetWidth * board.offsetHeight));
  return left < right && top < bottom ? { left, top, right, bottom, boardPx: board.offsetWidth * zoom } : null;
}

/// Полотна живуть лише поки є що малювати й займають лише видиму частину мапи.
export function createStageCanvases(hosts: StageHosts, largestRatio = LARGEST_RATIO) {
  const canvases = new Map<PaintLayer, HTMLCanvasElement>();
  const drop = (layer: PaintLayer) => {
    canvases.get(layer)?.remove();
    canvases.delete(layer);
  };
  return {
    drop,
    clear: () => PAINT_LAYERS.forEach(drop),
    /// Чисте полотно в метрах мапи; `metersWide` — ширина всієї мапи.
    open: (layer: PaintLayer, { left, top, right, bottom, boardPx }: SeenPart, aspect: number) => {
      const canvas = canvases.get(layer) ?? hosts[layer].appendChild(document.createElement("canvas"));
      canvases.set(layer, canvas);
      const ratio = Math.min(largestRatio, window.devicePixelRatio || 1), boardHeight = boardPx / aspect;
      const width = Math.ceil((right - left) * boardPx * ratio), height = Math.ceil((bottom - top) * boardHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
      Object.assign(canvas.style, { position: "absolute", left: `${left * 100}%`, top: `${top * 100}%`, width: `${width / ratio / boardPx * 100}%`, height: `${height / ratio / boardHeight * 100}%` });
      const ctx = canvas.getContext("2d");
      ctx?.setTransform(1, 0, 0, 1, 0, 0);
      ctx?.clearRect(0, 0, width, height);
      const setMeters = (metersWide: number) => {
        const scale = boardPx * ratio / metersWide;
        ctx?.setTransform(scale, 0, 0, scale, -left * boardPx * ratio, -top * boardHeight * ratio);
      };
      return ctx && { ctx, setMeters };
    },
  };
}
