"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { MAP_VIEW_WIDTH, toViewPoint } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import type { SceneWallView, WallLine } from "@/rules/game-walls";
import { buildStrokePath } from "@/rules/map-strokes";
import { listTileKeys, type TerrainItem } from "@/rules/map-terrain";
import { buildTerrainWallLines, buildTerrainWalls, findItemOutline, type ViewPoint } from "@/rules/map-terrain-geometry";
import { createStrokeBounds, isWholeMap } from "@/rules/map-terrain-rooms";
import { findSharpMapPart, type MapSharpPart } from "./map-viewport-paint";
import { MapHandle, MapSvg } from "./MapOverlay";
import type { RasterOverlay } from "./MapRaster";
import { COUNTER_ZOOM } from "./MapTokenSlot";
import { TokenTransformHandles } from "./TokenTransformControls";
import { useAfterMapMove } from "./use-after-map-move";
import { buildSharpSurface, buildTerrainSurface, createTerrainPainter, type TerrainPainter, type TerrainWalls } from "./terrain-canvas";
import { createCanvas, loadTiles } from "./terrain-textures";
import { buildWaterScene, drawWaterFrame, hasFlowingTiles, type WaterScene } from "./terrain-water";
import { findItemCenter } from "./use-chosen-terrain";
import { hasVertexHandles, type MapTerrain } from "./use-map-terrain";

const NO_WALLS: TerrainWalls = { chains: [], gaps: [] };
const NO_LINES: WallLine[] = [];
const WATER_FRAME_MS = 1000 / 24;
/// Густіше за два пікселі на точку око різниці не бачить, а памʼять телефона витрачається.
const SHARP_PIXEL_RATIO = 2;
const findEdge = (onPhone: number, onDesktop: number) => (window.matchMedia?.("(pointer: coarse)").matches ? onPhone : onDesktop);

export function useTerrainWalls(items: TerrainItem[] | null, openings: SceneWallView[], aspect: number | null): { walls: TerrainWalls; lines: WallLine[] } {
  const cuts = JSON.stringify(openings.filter((wall) => wall.kind !== "wall" || wall.isOpen));
  return useMemo(() => {
    if (!items?.length || !aspect) return { walls: NO_WALLS, lines: NO_LINES };
    const walls = buildTerrainWalls(items, JSON.parse(cuts) as SceneWallView[], aspect);
    return { walls, lines: buildTerrainWallLines(walls.chains, aspect) };
  }, [aspect, cuts, items]);
}

/// Один малюнок місцевості на всю мапу: майстер бачить його шаром, а гравцю його обрізає та сама маска, що й мапу.
export function useTerrainPicture(items: TerrainItem[] | null, walls: TerrainWalls, aspect: number | null, cellUnits: number): RasterOverlay | null {
  const [picture, setPicture] = useState<RasterOverlay | null>(null);
  const drawing = useRef<{ key: string; canvas: HTMLCanvasElement; painter: TerrainPainter; sharpen: ReturnType<typeof createSharpener> } | null>(null);
  const hasTerrain = Boolean(items?.length && aspect);
  useEffect(() => {
    if (!items?.length || !aspect) {
      drawing.current = null;
      return;
    }
    let isCurrent = true;
    void loadTiles(listTileKeys(items)).then(() => {
      if (!isCurrent) return;
      const key = `${aspect}:${cellUnits}`;
      if (drawing.current?.key !== key) {
        const canvas = createCanvas(1, 1);
        drawing.current = { key, canvas, painter: createTerrainPainter(canvas, buildTerrainSurface(aspect, cellUnits, findEdge(2048, 3072))), sharpen: createSharpener(aspect, cellUnits) };
      }
      const { canvas, painter, sharpen } = drawing.current;
      painter.draw(items, walls);
      setPicture({ canvas, drawSharp: (part) => sharpen(part, canvas.width, items, walls) });
    });
    return () => {
      isCurrent = false;
    };
  }, [aspect, cellUnits, items, walls]);
  return hasTerrain ? picture : null;
}

/// Одне полотно на всі зуми: нове на кожен рух вичерпало б памʼять телефона.
function createSharpener(aspect: number, cellUnits: number) {
  let canvas: HTMLCanvasElement | null = null;
  let painter: TerrainPainter | null = null;
  return (part: MapSharpPart, baseWidth: number, items: readonly TerrainItem[], walls: TerrainWalls) => {
    const share = Math.min(1, SHARP_PIXEL_RATIO / window.devicePixelRatio);
    const surface = buildSharpSurface(aspect, cellUnits, { ...part, pixelWidth: Math.round(part.pixelWidth * share), pixelHeight: Math.round(part.pixelHeight * share) });
    if (surface.width <= baseWidth) return null;
    canvas ??= createCanvas(1, 1);
    painter ??= createTerrainPainter(canvas, surface);
    painter.aim(surface);
    painter.draw(items, walls);
    return canvas;
  };
}

export function MapTerrainImage({ picture }: { picture: RasterOverlay }) {
  const slot = useRef<HTMLDivElement>(null);
  const draw = useCallback(() => {
    const board = slot.current?.closest<HTMLElement>("[data-map-board]");
    const part = board ? findSharpMapPart(board, Infinity, window.devicePixelRatio) : null;
    const sharp = part && picture.drawSharp(part);
    picture.canvas.style.clipPath = sharp ? buildHole(part) : "";
    if (sharp) Object.assign(sharp.style, { position: "absolute", left: `${part.left * 100}%`, top: `${part.top * 100}%`, width: `${part.width * 100}%`, height: `${part.height * 100}%` });
    slot.current?.replaceChildren(...(sharp ? [picture.canvas, sharp] : [picture.canvas]));
  }, [picture]);
  useEffect(draw, [draw]);
  useAfterMapMove(slot, true, draw);
  return <div ref={slot} data-map-terrain aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl [&>canvas]:h-full [&>canvas]:w-full" />;
}

/// Напівпрозора плитка під різкою ділянкою наклалася б двічі.
function buildHole({ left, top, width, height }: MapSharpPart): string {
  const corners = [[left, top], [left + width, top], [left + width, top + height], [left, top + height], [left, top]];
  return `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${corners.map(([x, y]) => `${x * 100}% ${y * 100}%`).join(", ")})`;
}

type WaterProps = { items: TerrainItem[]; walls: TerrainWalls; aspect: number; cellUnits: number; isMasked: boolean; seenMaskRef: RefObject<HTMLCanvasElement | null> };

export function MapWaterLayer(props: WaterProps) {
  const isStill = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return isStill || !hasFlowingTiles(props.items) ? null : <FlowingWater {...props} />;
}

function FlowingWater({ items, walls, aspect, cellUnits, isMasked, seenMaskRef }: WaterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const out = canvasRef.current;
    if (!out?.getContext("2d")) return;
    const surface = buildTerrainSurface(aspect, cellUnits, findEdge(768, 1024));
    if (out.width !== surface.width || out.height !== surface.height) Object.assign(out, { width: surface.width, height: surface.height });
    let scene: WaterScene | null = null;
    let isCurrent = true;
    let [frame, drawnAt] = [0, 0];
    void loadTiles(listTileKeys(items)).then(() => {
      if (!isCurrent) return;
      const painter = createTerrainPainter(createCanvas(1, 1), surface);
      painter.draw(items, walls);
      scene = buildWaterScene(items, painter, surface);
    });
    const drawNext = (now: number) => {
      frame = window.requestAnimationFrame(drawNext);
      /// Мапа під повноекранним вікном схована за aria-hidden — малювати її дарма.
      if (!scene || now - drawnAt < WATER_FRAME_MS || out.parentElement?.closest('[aria-hidden="true"]')) return;
      drawnAt = now;
      const seenMask = isMasked ? seenMaskRef.current : null;
      /// Поки маски видимого немає, вода показала б гравцю закриту частину мапи.
      if (isMasked && !seenMask) out.getContext("2d")?.clearRect(0, 0, out.width, out.height);
      else drawWaterFrame(out, scene, now / 1000, seenMask);
    };
    frame = window.requestAnimationFrame(drawNext);
    return () => {
      isCurrent = false;
      window.cancelAnimationFrame(frame);
    };
  }, [aspect, cellUnits, isMasked, items, seenMaskRef, walls]);
  return <canvas ref={canvasRef} data-map-water aria-hidden className="pointer-events-none absolute inset-0 h-full w-full rounded-xl" />;
}

const buildOutlinePath = (points: ViewPoint[]) => `M${points.map(({ x, y }) => `${x} ${y}`).join("L")}Z`;
const isVisibleWall = (item: TerrainItem | null) => item?.kind === "wall" && item.wall.look !== null;
const isErasing = (item: TerrainItem) => item.kind === "erase" || (item.kind === "stroke" && item.look === null);

export function MapTerrainEditor({ terrain, aspect }: { terrain: MapTerrain; aspect: number }) {
  const { draftItem, chosen, frame, draftLine, corner } = terrain;
  const isSeenAsDrawn = isVisibleWall(draftItem);
  return (
    <>
      <MapSvg aspect={aspect}>
        {draftItem && !isSeenAsDrawn && (draftItem.kind !== "stroke" || isErasing(draftItem)) ? <ItemOutline item={draftItem} aspect={aspect} /> : null}
        {chosen ? <ItemOutline item={chosen} aspect={aspect} /> : null}
        {draftLine.length > 1 && !isSeenAsDrawn ? <path d={buildStrokePath(draftLine, aspect)} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={3} strokeDasharray="6 4" className="stroke-amber-100" /> : null}
      </MapSvg>
      {draftLine.map((at, index) => (
        <span key={index} aria-hidden className="pointer-events-none absolute z-40 h-3 w-3 rounded-full border-2 border-slate-950 bg-amber-100" style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, transform: `translate(-50%, -50%) ${COUNTER_ZOOM}` }} />
      ))}
      {chosen && frame && !isWholeMap(chosen) ? (
        <div className="pointer-events-none absolute z-40" style={findFrameBox(frame.points)}>
          <TokenTransformHandles token={{ transform: frame.transform, onPreview: terrain.previewTransform, onChange: terrain.changeTransform, scaleRange: ITEM_SCALE_RANGE, growsWithMap: true }} onDeselect={() => terrain.choose(null)} />
        </div>
      ) : null}
      {chosen && hasVertexHandles(chosen) ? chosen.points.map((at, index) => (
        <MapHandle key={index} at={at} label={`Кут ${index + 1}`} variant={corner === index ? "move" : "aim"} onMove={(point) => terrain.moveVertex(index, point)} onEnd={() => {
          terrain.setCorner(index);
          terrain.saveEdited();
        }} />
      )) : null}
      {chosen ? <MapHandle at={findItemCenter(chosen)} label="Пересунути" onMove={terrain.moveChosen} onEnd={terrain.saveEdited} /> : null}
    </>
  );
}

const ITEM_SCALE_RANGE = { min: 10, max: 500 };

/// Рамка стоїть осторонь, щоб її ручки не закрили ручок кутів.
function findFrameBox(points: readonly TokenPosition[]): CSSProperties {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const gap = "28px / var(--map-zoom, 1)";
  return { left: `calc(${left * 100}% - ${gap})`, top: `calc(${top * 100}% - ${gap})`, width: `calc(${(Math.max(...xs) - left) * 100}% + 2 * ${gap})`, height: `calc(${(Math.max(...ys) - top) * 100}% + 2 * ${gap})` };
}

function ItemOutline({ item, aspect }: { item: TerrainItem; aspect: number }) {
  if (item.kind === "stroke") return <path d={buildStrokePath(item.points, aspect)} fill="none" strokeWidth={item.size * MAP_VIEW_WIDTH} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.35} className="stroke-amber-100" />;
  const path = item.kind === "wall" ? buildStrokePath(item.points, aspect) : buildOutlinePath(item.kind === "room" ? findItemOutline(item, aspect) : item.points.map((point) => toViewPoint(point, aspect)));
  return <path d={path} vectorEffect="non-scaling-stroke" strokeWidth={3} strokeDasharray="6 4" fillOpacity={item.kind === "erase" ? 0.25 : 0} className="fill-rose-300 stroke-amber-100" />;
}

/// Лежить під сіткою, як і готовий малюнок: інакше сітка зникала б під пензлем і поверталася після мазка.
export function MapTerrainDraft({ terrain: { draftItem, items }, aspect, cellUnits }: { terrain: MapTerrain; aspect: number; cellUnits: number }) {
  return draftItem && !isErasing(draftItem) ? <TerrainDraft item={draftItem} items={items} aspect={aspect} cellUnits={cellUnits} /> : null;
}

function TerrainDraft({ item, items, aspect, cellUnits }: { item: TerrainItem; items: TerrainItem[] | null; aspect: number; cellUnits: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const painterRef = useRef<TerrainPainter | null>(null);
  const findBounds = useMemo(() => createStrokeBounds(items ?? [], aspect), [aspect, items]);
  useEffect(() => {
    let isCurrent = true;
    void loadTiles(listTileKeys([item])).then(() => {
      if (!isCurrent || !canvasRef.current) return;
      painterRef.current ??= createTerrainPainter(canvasRef.current, buildTerrainSurface(aspect, cellUnits, findEdge(768, 1024)));
      painterRef.current.draw([item], buildTerrainWalls([item], [], aspect), findBounds);
    });
    return () => {
      isCurrent = false;
    };
  }, [aspect, cellUnits, findBounds, item]);
  return <canvas ref={canvasRef} data-terrain-draft aria-hidden className="pointer-events-none absolute inset-0 h-full w-full rounded-xl" />;
}
