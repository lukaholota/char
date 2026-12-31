"use client";

import { useRef, useState } from "react";
import { buildTextPoints, canEditDrawing, DRAWING_LIMITS, DRAWING_TEXT_SIZE, findDrawingPointGap, parseDrawingStroke, SEE_THROUGH_FILL, SOLID_FILL, type DrawingLabel, type DrawingShape, type DrawingStroke, type DrawingWidth } from "@/rules/game-drawings";
import { snapToHalfCell, type MapFrame } from "@/rules/game-grid";
import { isOnMap, OFF_MAP_REACH, type TokenPosition } from "@/rules/game-map";
import { createLastingEffect, type LastingEffect, type LastingEffectKind } from "@/rules/lasting-effects";
import { appendStrokePoint, isPointNearStroke } from "@/rules/map-strokes";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useDraftUndo } from "./map-history";
import { useDrawingStore } from "./use-drawing-store";
import { buildDragGesture } from "./use-map-tools";

type Point = { clientX: number; clientY: number };
type ToShare = (point: Point) => TokenPosition | null;
export type DrawingFill = "outline" | "solid" | "see-through";
export type DrawingLook = { fill: DrawingFill; color: string; width: DrawingWidth };
export type DrawnShape = Exclude<DrawingShape, "text">;
export type DrawnLookKey = "plain" | LastingEffectKind;

const START_LOOKS: Record<DrawnLookKey, DrawingLook> = {
  plain: { fill: "outline", color: "#ef4444", width: "thin" },
  fire: { fill: "solid", color: "#f97316", width: "bold" },
  lightning: { fill: "solid", color: "#38bdf8", width: "bold" },
};
const START_EFFECTS: Record<LastingEffectKind, LastingEffect> = { fire: createLastingEffect("fire"), lightning: createLastingEffect("lightning") };

export const buildFillFields = (fill: DrawingFill) => ({ isFilled: fill !== "outline", fillOpacity: fill === "see-through" ? SEE_THROUGH_FILL : SOLID_FILL });
export const findFill = ({ isFilled, fillOpacity }: DrawingStroke): DrawingFill => (!isFilled ? "outline" : fillOpacity < SOLID_FILL ? "see-through" : "solid");

export function useMapDrawings(view: GameSessionView, toShare: ToShare, aspect: number | null, frame: MapFrame | null, dropsChosenText: () => boolean) {
  const store = useDrawingStore(view);
  const sceneId = view.viewedSceneId;
  const isGm = view.myRole === "GM";
  const reach = isGm ? OFF_MAP_REACH : 0;
  const clampShare = (at: TokenPosition) => ({ x: Math.min(1 + reach, Math.max(-reach, at.x)), y: Math.min(1 + reach, Math.max(-reach, at.y)) });
  const [isTextHidden, setIsTextHidden] = useState(false);
  const [looks, setLooks] = useState(START_LOOKS);
  const [effects, setEffects] = useState(START_EFFECTS);
  const [lookKey, setLookKey] = useState<DrawnLookKey>("plain");
  const [look, effect] = [looks[lookKey], lookKey === "plain" ? null : effects[lookKey]];
  const [shape, setShapeState] = useState<DrawnShape>("line");
  const [label, setLabel] = useState<DrawingLabel>({ text: "", font: "plain", effect: "outline" });
  const [textSize, setTextSize] = useState<number>(DRAWING_TEXT_SIZE.initial);
  const [isSnapOff, setIsSnapOff] = useState(false);
  const [textSpot, setTextSpot] = useState<TokenPosition | null>(null);
  const textFieldRef = useRef<HTMLTextAreaElement>(null);
  const [corners, setCorners] = useState<TokenPosition[]>([]);
  const cornersRef = useRef<TokenPosition[]>([]);
  const [line, setLine] = useState<DrawingStroke | null>(null);
  const lineRef = useRef<DrawingStroke | null>(null);

  /// Нове лягає поверх намальованого раніше, навіть якщо щось підняли кнопкою «Наперед».
  const draw = (stroke: DrawingStroke) => store.draw([{ ...stroke, sortOrder: Math.max(0, ...store.saved.map((drawing) => drawing.sortOrder)) }]);
  const buildPlainStroke = (points: TokenPosition[], strokeShape: DrawingShape, { fill, color, width }: DrawingLook): DrawingStroke => ({ shape: strokeShape, ...buildFillFields(fill), color, width, points, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1 });
  const buildStroke = (points: TokenPosition[], strokeShape: DrawnShape = shape): DrawingStroke => ({ ...buildPlainStroke(points, strokeShape, look), ...(effect ? { effect } : {}) });
  const snap = (at: TokenPosition) => (frame && !isSnapOff && isOnMap(at) ? snapToHalfCell(at, frame) : clampShare(at));
  const isNear = (at: TokenPosition, point: TokenPosition | undefined) => Boolean(point && aspect && isPointNearStroke(at, [point], DRAWING_LIMITS.eraserReach, aspect));
  const drawIfValid = (stroke: DrawingStroke) => {
    const parsed = parseDrawingStroke(stroke);
    if (parsed) draw(parsed);
  };

  const showCorners = (points: TokenPosition[]) => {
    cornersRef.current = points;
    setCorners(points);
  };
  /// Менше трьох вершин — не фігура, просто відкидаємо.
  const finishPolygon = (points = cornersRef.current) => {
    showCorners([]);
    drawIfValid(buildStroke(points, "polygon"));
  };
  /// Дотик у першу чи повторно в останню вершину замикає багатокутник.
  const addCorner = (at: TokenPosition) => {
    const points = cornersRef.current;
    if (points.length >= 3 && (isNear(at, points[0]) || isNear(at, points.at(-1)))) return finishPolygon();
    const next = [...points, at];
    if (next.length >= DRAWING_LIMITS.polygonPoints) finishPolygon(next);
    else showCorners(next);
  };
  useDraftUndo(corners.length ? () => showCorners(cornersRef.current.slice(0, -1)) : null);

  const showLine = (next: DrawingStroke | null) => {
    lineRef.current = next;
    setLine(next);
  };
  const extendLine = (at: TokenPosition) => {
    const current = lineRef.current;
    if (current && aspect) showLine({ ...current, points: appendStrokePoint(current.points, clampShare(at), findDrawingPointGap(current.width), aspect) });
  };
  const penGesture = buildDragGesture(toShare, {
    start: (at) => showLine(buildStroke([clampShare(at)])),
    move: (_from, at) => extendLine(at),
    end: (_from, at) => {
      extendLine(at);
      const stroke = lineRef.current;
      showLine(null);
      if (stroke) drawIfValid(stroke);
    },
    cancel: () => showLine(null),
  });
  const shapeGesture = buildDragGesture(toShare, {
    start: () => showLine(null),
    move: (from, at) => showLine(buildStroke([snap(from), snap(at)])),
    end: (from, at) => {
      showLine(null);
      drawIfValid(buildStroke([snap(from), snap(at)]));
    },
    cancel: () => showLine(null),
  });
  const polygonGesture = buildDragGesture(toShare, { start: () => {}, move: () => {}, end: (_from, at) => addCorner(snap(at)), cancel: () => {} });
  const buildText = (at: TokenPosition, text: string) => (aspect ? parseDrawingStroke({ ...buildPlainStroke(buildTextPoints(at, textSize, aspect, reach), "text", looks.plain), label: { ...label, text }, isHidden: isGm && isTextHidden }) : null);
  const placeText = (at: TokenPosition | null) => {
    const stroke = at && label.text.trim() ? buildText(at, label.text) : null;
    if (!stroke) return false;
    draw(stroke);
    setLabel({ ...label, text: "" });
    setTextSpot(null);
    return true;
  };
  /// Дотик ставить уже написаний текст; без тексту — запамʼятовує місце й відкриває клавіатуру, а наступний дотик ставить написане там.
  const tapText = (at: TokenPosition) => {
    if (dropsChosenText() || placeText(textSpot ?? clampShare(at))) return;
    setTextSpot(clampShare(at));
    textFieldRef.current?.focus();
  };
  const textGesture = buildDragGesture(toShare, { start: () => {}, move: () => {}, end: (_from, at) => tapText(at), cancel: () => {} });
  const reset = () => {
    finishPolygon();
    showLine(null);
    placeText(textSpot);
    setTextSpot(null);
  };

  const preview = line ?? (corners.length ? buildPlainStroke(corners, "line", effect ? { ...look, width: "thin" } : look) : textSpot && buildText(textSpot, label.text.trim() || "Текст"));
  const drawGesture = shape === "line" ? penGesture : shape === "polygon" ? polygonGesture : shapeGesture;
  const canDraw = sceneId !== null && aspect !== null && !view.isArchived;
  return {
    store,
    preview: preview && { ...preview, id: 0, userId: view.myUserId },
    shape,
    setShape: (next: DrawnShape) => {
      reset();
      setShapeState(next);
    },
    lookKey,
    setLookKey: (next: DrawnLookKey) => {
      reset();
      setLookKey(next);
    },
    look,
    changeLook: (next: Partial<DrawingLook>) => setLooks({ ...looks, [lookKey]: { ...look, ...next } }),
    effect,
    changeEffect: (next: LastingEffect) => setEffects({ ...effects, [next.kind]: next }),
    textLook: looks.plain,
    changeTextLook: (next: Partial<DrawingLook>) => setLooks({ ...looks, plain: { ...looks.plain, ...next } }),
    label,
    changeLabel: (next: Partial<DrawingLabel>) => setLabel({ ...label, ...next }),
    textSize,
    setTextSize,
    isTextHidden,
    setIsTextHidden,
    isSnapOff,
    setIsSnapOff,
    hasGrid: frame !== null,
    cornerCount: corners.length,
    finishPolygon: () => finishPolygon(),
    dropPolygon: () => showCorners([]),
    reset,
    hasErasable: store.saved.some((drawing) => canEditDrawing(drawing, view.myUserId, isGm)),
    eraseAll: () => store.erase("all"),
    gesture: canDraw ? drawGesture : null,
    textGesture: canDraw ? textGesture : null,
    textFieldRef,
    hasTextSpot: textSpot !== null,
    placeTextAtSpot: () => placeText(textSpot),
  };
}

export type MapDrawings = ReturnType<typeof useMapDrawings>;
