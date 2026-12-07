"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { MAP_VIEW_WIDTH } from "@/rules/game-grid";

const MAP_RASTER_EDGE = 1536;

type Props = { aspect: number; className?: string; children: ReactNode; mapSrc?: string };

function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

export function MapRaster({ aspect, className, children, mapSrc }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const templateRef = useRef<SVGSVGElement>(null);
  const currentMap = useRef<{ src: string; image: Promise<HTMLImageElement> } | null>(null);
  const width = Math.max(1, Math.round(MAP_RASTER_EDGE * Math.min(1, aspect)));
  const height = Math.max(1, Math.round(MAP_RASTER_EDGE / Math.max(1, aspect)));

  useEffect(() => {
    const canvas = canvasRef.current;
    const template = templateRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !template || !context) return;

    let isCurrent = true;
    if (mapSrc && currentMap.current?.src !== mapSrc) {
      context.clearRect(0, 0, width, height);
      currentMap.current = { src: mapSrc, image: loadImage(mapSrc) };
    }
    const markup = new XMLSerializer().serializeToString(template);
    const mask = loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`);
    const map = mapSrc ? currentMap.current?.image : undefined;
    void Promise.all([mask, map]).then(([image, mapImage]) => {
      if (!isCurrent) return;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      if (mapImage) {
        context.globalCompositeOperation = "source-in";
        context.drawImage(mapImage, 0, 0, width, height);
        context.globalCompositeOperation = "source-over";
      }
    }).catch(() => {
      if (isCurrent) context.clearRect(0, 0, width, height);
    });
    return () => { isCurrent = false; };
  }, [children, height, mapSrc, width]);

  return (
    <>
      <canvas ref={canvasRef} data-map-raster={mapSrc ? "seen" : "overlay"} aria-hidden width={width} height={height} className={cn("pointer-events-none absolute inset-0 h-full w-full", className)} />
      <div hidden>
        <svg ref={templateRef} width={width} height={height} viewBox={`0 0 ${MAP_VIEW_WIDTH} ${MAP_VIEW_WIDTH / aspect}`} preserveAspectRatio="none">
          {children}
        </svg>
      </div>
    </>
  );
}
