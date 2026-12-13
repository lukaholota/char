"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { MAP_VIEW_WIDTH } from "@/rules/game-grid";
import { findSharpMapPart, type MapSharpPart } from "./map-viewport-paint";
import { useAfterMapMove } from "./use-after-map-move";

/// Малюнок поверх мапи, обрізаний тією самою маскою; новий обʼєкт означає, що полотно перемалювали.
/// drawSharp малює лише видиму ділянку на все полотно; null — основне полотно й так досить густе.
export type RasterOverlay = { canvas: HTMLCanvasElement; drawSharp: (part: MapSharpPart) => HTMLCanvasElement | null };

const MAP_RASTER_EDGE = 1536;
const SEEN_MASK_EDGE = 512;

type Props = { aspect: number; className?: string; children: ReactNode; mapSrc?: string; overlay?: RasterOverlay | null; seenMaskRef?: RefObject<HTMLCanvasElement | null> };
type Layers = { mask: HTMLImageElement; map: HTMLImageElement | undefined; overlay: RasterOverlay | null | undefined };
type Part = { left: number; top: number; width: number; height: number };

const WHOLE_MAP: Part = { left: 0, top: 0, width: 1, height: 1 };

function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function clearCanvas(canvas: HTMLCanvasElement | null) {
  canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
}

function drawPart(canvas: HTMLCanvasElement, { mask, map, overlay }: Layers, { left, top, width, height }: Part, sharpOverlay: HTMLCanvasElement | null = null) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const drawShare = (image: CanvasImageSource, fullWidth: number, fullHeight: number) => context.drawImage(image, left * fullWidth, top * fullHeight, width * fullWidth, height * fullHeight, 0, 0, canvas.width, canvas.height);
  const drawImage = (image: HTMLImageElement) => drawShare(image, image.naturalWidth, image.naturalHeight);
  clearCanvas(canvas);
  drawImage(mask);
  if (!map) return;
  context.globalCompositeOperation = "source-in";
  drawImage(map);
  if (overlay) {
    context.globalCompositeOperation = "source-atop";
    if (sharpOverlay) context.drawImage(sharpOverlay, 0, 0, canvas.width, canvas.height);
    else drawShare(overlay.canvas, overlay.canvas.width, overlay.canvas.height);
  }
  context.globalCompositeOperation = "source-over";
}

function drawSharpPart(canvas: HTMLCanvasElement, layers: Layers): Part | null {
  const board = canvas.closest<HTMLElement>("[data-map-board]");
  const part = board && layers.map ? findSharpMapPart(board, layers.overlay ? Infinity : layers.map.naturalWidth, window.devicePixelRatio) : null;
  if (!part) {
    clearCanvas(canvas);
    return null;
  }
  canvas.width = part.pixelWidth;
  canvas.height = part.pixelHeight;
  Object.assign(canvas.style, { left: `${part.left * 100}%`, top: `${part.top * 100}%`, width: `${part.width * 100}%`, height: `${part.height * 100}%` });
  drawPart(canvas, layers, part, layers.overlay?.drawSharp(part));
  return part;
}

/// Напівпрозорі краї туману не мають накластися двічі: під різкою ділянкою нижній шар порожній, крім пікселя на стику.
function cutPart(canvas: HTMLCanvasElement, { left, top, width, height }: Part) {
  const [x, y] = [Math.ceil(left * canvas.width) + 1, Math.ceil(top * canvas.height) + 1];
  const [right, bottom] = [Math.floor((left + width) * canvas.width) - 1, Math.floor((top + height) * canvas.height) - 1];
  canvas.getContext("2d")?.clearRect(x, y, Math.max(0, right - x), Math.max(0, bottom - y));
}

function drawLayers(canvas: HTMLCanvasElement, sharpCanvas: HTMLCanvasElement | null, layers: Layers) {
  drawPart(canvas, layers, WHOLE_MAP);
  const sharpPart = sharpCanvas && drawSharpPart(sharpCanvas, layers);
  if (sharpPart) cutPart(canvas, sharpPart);
}

function copyMask(mask: HTMLImageElement, aspect: number): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = SEEN_MASK_EDGE;
  copy.height = Math.max(1, Math.round(SEEN_MASK_EDGE / aspect));
  copy.getContext("2d")?.drawImage(mask, 0, 0, copy.width, copy.height);
  return copy;
}

export function MapRaster({ aspect, className, children, mapSrc, overlay, seenMaskRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sharpRef = useRef<HTMLCanvasElement>(null);
  const templateRef = useRef<SVGSVGElement>(null);
  const currentMap = useRef<{ src: string; image: Promise<HTMLImageElement> } | null>(null);
  const drawnLayers = useRef<Layers | null>(null);
  const width = Math.max(1, Math.round(MAP_RASTER_EDGE * Math.min(1, aspect)));
  const height = Math.max(1, Math.round(MAP_RASTER_EDGE / Math.max(1, aspect)));

  useEffect(() => {
    const canvas = canvasRef.current;
    const template = templateRef.current;
    if (!canvas?.getContext("2d") || !template) return;

    let isCurrent = true;
    const clear = () => {
      drawnLayers.current = null;
      if (seenMaskRef) seenMaskRef.current = null;
      clearCanvas(canvas);
      clearCanvas(sharpRef.current);
    };
    if (mapSrc && currentMap.current?.src !== mapSrc) {
      clear();
      currentMap.current = { src: mapSrc, image: loadImage(mapSrc) };
    }
    const markup = new XMLSerializer().serializeToString(template);
    const loadingMask = loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
    void Promise.all([loadingMask, mapSrc ? currentMap.current?.image : undefined]).then(([mask, map]) => {
      if (!isCurrent) return;
      const layers = { mask, map, overlay };
      if (seenMaskRef) seenMaskRef.current = copyMask(mask, aspect);
      drawLayers(canvas, sharpRef.current, layers);
      drawnLayers.current = layers;
    }).catch(() => {
      if (isCurrent) clear();
    });
    return () => { isCurrent = false; };
  }, [aspect, children, height, mapSrc, overlay, seenMaskRef, width]);

  useAfterMapMove(sharpRef, mapSrc !== undefined, () => {
    if (canvasRef.current && drawnLayers.current) drawLayers(canvasRef.current, sharpRef.current, drawnLayers.current);
  });

  return (
    <>
      <canvas ref={canvasRef} data-map-raster={mapSrc ? "seen" : "overlay"} aria-hidden width={width} height={height} className={cn("pointer-events-none absolute inset-0 h-full w-full", className)} />
      <div hidden>
        <svg ref={templateRef} width={width} height={height} viewBox={`0 0 ${MAP_VIEW_WIDTH} ${MAP_VIEW_WIDTH / aspect}`} preserveAspectRatio="none">
          {children}
        </svg>
      </div>
      {mapSrc ? <canvas ref={sharpRef} data-map-raster="seen-sharp" aria-hidden className={cn("pointer-events-none absolute", className)} /> : null}
    </>
  );
}
