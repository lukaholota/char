"use client";

import { useEffect, useRef, useState } from "react";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import type { MapFrame } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import { CELLS_ACROSS_MAP_WITHOUT_GRID } from "@/rules/game-objects";
import { buildWall, snapWallPoint, type SceneWallView } from "@/rules/game-walls";
import { buildRectOutline, appendStrokePoint, isSamePoint, STROKE_POINT_LIMIT } from "@/rules/map-strokes";
import { createTerrainId, findNextLevel, TERRAIN_LIMITS, type EraseTarget, type TerrainEdit, type TerrainItem, type TerrainStroke, type TileLook } from "@/rules/map-terrain";
import { buildShapePoints, type RoomShape } from "@/rules/map-terrain-geometry";
import { findLookAt } from "@/rules/map-terrain-lookup";
import { findRoomAt, isWholeMap } from "@/rules/map-terrain-rooms";
import type { Place } from "@/rules/map-terrain-transform";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useDraftUndo } from "./map-history";
import { changeTerrain, readShownTerrain, useSceneTerrain } from "./scene-terrain-store";
import { buildRoomParts, buildStartBrush, buildStartRoomStyle, buildStartWallStyle, buildStrokeParts, buildWallParts } from "./terrain-style";
import { useChosenTerrain } from "./use-chosen-terrain";
import { buildDragGesture, clampShare } from "./use-map-tools";
import { useTilePicker } from "./use-tile-picker";

type Point = { clientX: number; clientY: number };
type Options = { view: GameSessionView; toShare: (point: Point) => TokenPosition | null; frame: MapFrame | null; aspect: number | null; isEditing: boolean; openings: SceneWallView[]; placeOpenings: (openings: SceneWallView[], place: Place) => void };
type Line = { points: TokenPosition[]; gap: number };
type Span = { from: TokenPosition; to: TokenPosition };
export type TerrainChangeKind = Parameters<typeof captureGameEvent<"game_terrain_changed">>[1]["kind"];
export type TerrainMode = "room" | "wall" | "brush" | "erase" | "edit";
export type TerrainShape = RoomShape | "polygon" | "freehand";

const LINE_DRAG_SHARE = 0.01;
/// Коло чи арка мають десятки вершин — ручки на кожній закрили б саму фігуру.
const HANDLE_LIMIT = 16;
const SHARP_SHAPES: readonly TerrainShape[] = ["rect", "octagon", "cross", "polygon"];
const MIN_STROKE_GAP = 0.002;

const isLineDrag = (from: TokenPosition, at: TokenPosition) => Math.hypot(at.x - from.x, at.y - from.y) >= LINE_DRAG_SHARE;

/// Довга лінія не обривається: на межі точок лишаємо кожну другу, а нові беремо вдвічі рідше.
function extendLine({ points, gap }: Line, at: TokenPosition, limit: number, aspect: number): Line {
  if (points.length < limit) return { points: appendStrokePoint(points, at, gap, aspect), gap };
  return { points: appendStrokePoint(points.filter((_point, index) => index % 2 === 0), at, gap * 2, aspect), gap: gap * 2 };
}

export const hasVertexHandles = (item: TerrainItem) => item.kind !== "stroke" && item.points.length <= HANDLE_LIMIT;

export function useMapTerrain({ view, toShare, frame, aspect, isEditing, openings, placeOpenings }: Options) {
  const sceneId = view.viewedSceneId;
  const items = useSceneTerrain(view.id, sceneId, view.terrainRevision);
  const [mode, setModeState] = useState<TerrainMode>("room");
  const [shape, setShapeState] = useState<TerrainShape>("rect");
  const [eraseShape, setEraseShapeState] = useState<TerrainShape>("rect");
  const [eraseTarget, setEraseTarget] = useState<EraseTarget>("both");
  const [roomStyle, setRoomStyle] = useState(buildStartRoomStyle);
  const [wallStyle, setWallStyle] = useState(buildStartWallStyle);
  const [brush, setBrush] = useState(buildStartBrush);
  const [rounding, setRounding] = useState(0);
  const [isSnapOff, setIsSnapOff] = useState(false);
  const [vertices, setVerticesState] = useState<TokenPosition[]>([]);
  const verticesRef = useRef<TokenPosition[]>([]);
  const [pointer, setPointer] = useState<TokenPosition | null>(null);
  const [dragStart, setDragStart] = useState<TokenPosition | null>(null);
  const [span, setSpan] = useState<Span | null>(null);
  const [stroke, setStrokeState] = useState<TerrainStroke | null>(null);
  const strokeRef = useRef<{ stroke: TerrainStroke; gap: number } | null>(null);
  const [outline, setOutlineState] = useState<Line | null>(null);
  const outlineRef = useRef<Line | null>(null);
  const picker = useTilePicker();

  const cellShare = 1 / (frame?.grid.columns ?? CELLS_ACROSS_MAP_WITHOUT_GRID);
  const snapFrame = isSnapOff ? null : frame;
  const areaShape = mode === "erase" ? eraseShape : shape;
  const isPolygon = (mode === "room" && shape === "polygon") || (mode === "erase" && eraseShape === "polygon");
  const readShown = () => (sceneId === null ? [] : readShownTerrain(sceneId));

  const change = (edit: TerrainEdit, kind: TerrainChangeKind) => {
    if (sceneId === null || !edit.removedIds.length && !edit.put.length) return;
    changeTerrain({ sessionId: view.id, sceneId }, edit);
    captureGameEvent("game_terrain_changed", { kind, item_count: readShown().length });
  };
  const add = (item: TerrainItem, kind: TerrainChangeKind) => change({ removedIds: [], put: [item] }, kind);

  const snap = (at: TokenPosition, skippedId?: string) => {
    if (!aspect) return clampShare(at);
    const outlines = isSnapOff ? [] : readShown().flatMap((item) => (item.id === skippedId || (item.kind !== "room" && item.kind !== "wall") || isWholeMap(item) ? [] : [buildWall(item.kind === "room" ? [...item.points, item.points[0]] : item.points)]));
    const draftStart = verticesRef.current.length >= 2 ? [buildWall(verticesRef.current.slice(0, 1))] : [];
    return snapWallPoint(clampShare(at), [...outlines, ...draftStart], snapFrame, aspect);
  };

  const buildBase = () => ({ id: createTerrainId(), z: findNextLevel(readShown()) });
  /// Контур від руки завжди згладжуємо: інакше видно, з яких відрізків він складений.
  const findCorners = (points: TokenPosition[], roomShape: TerrainShape) => {
    const cells = roomShape === "freehand" ? Math.max(1, rounding) : SHARP_SHAPES.includes(roomShape) ? rounding : 0;
    return cells ? points.map(() => cells * cellShare) : [];
  };
  const buildRoom = (points: TokenPosition[], roomShape: TerrainShape): TerrainItem => ({ ...buildBase(), kind: "room", points, corners: findCorners(points, roomShape), ...buildRoomParts(roomStyle, cellShare) });
  const buildArea = (points: TokenPosition[]): TerrainItem => (mode === "erase" ? { ...buildBase(), kind: "erase", points, target: eraseTarget } : buildRoom(points, areaShape));
  const buildOutlinedArea = (line: Line | null) => (line && line.points.length >= 3 ? buildArea(line.points) : null);
  const buildShape = ({ from, to }: Span): TerrainItem | null => {
    if (!aspect || areaShape === "polygon" || areaShape === "freehand" || from.x === to.x || from.y === to.y) return null;
    return buildArea(buildShapePoints(areaShape, from, to, aspect));
  };
  const addArea = (item: TerrainItem | null) => item && add(item, item.kind === "erase" ? "erase" : "room");
  const buildWallItem = (points: TokenPosition[]): TerrainItem => ({ ...buildBase(), kind: "wall", points, ...buildWallParts(wallStyle, cellShare) });

  const showVertices = (points: TokenPosition[]) => {
    verticesRef.current = points;
    setVerticesState(points);
  };
  const finishDraft = (points = verticesRef.current) => {
    showVertices([]);
    if (isPolygon && points.length >= 3) addArea(buildArea(points));
    if (mode === "wall" && points.length >= 2) add(buildWallItem(points), "wall");
  };
  const addVertex = (at: TokenPosition) => {
    const points = verticesRef.current;
    const last = points.at(-1);
    if (last && isSamePoint(last, at)) return;
    if (points.length >= 3 && isSamePoint(points[0], at)) return finishDraft(isPolygon ? points : [...points, at]);
    const next = [...points, at];
    if (next.length >= TERRAIN_LIMITS.shapePoints) finishDraft(next);
    else showVertices(next);
  };
  useDraftUndo(isEditing && vertices.length ? () => showVertices(verticesRef.current.slice(0, -1)) : null);

  const chosenTerrain = useChosenTerrain({ sceneId, items, isActive: isEditing && mode === "edit", aspect, cellShare, snapFrame, toShare, snap, readShown, change, openings, placeOpenings });
  const reset = () => {
    finishDraft();
    chosenTerrain.choose(null);
    showStroke(null);
    showOutline(null);
    setSpan(null);
    stopLine();
    picker.stop();
  };

  const finishOnLeaveRef = useRef(() => {});
  useEffect(() => {
    finishOnLeaveRef.current = () => {
      finishDraft();
      chosenTerrain.saveEdited();
    };
  });
  useEffect(() => () => finishOnLeaveRef.current(), [sceneId]);

  const showStroke = (next: { stroke: TerrainStroke; gap: number } | null) => {
    strokeRef.current = next;
    setStrokeState(next?.stroke ?? null);
  };
  const showOutline = (next: Line | null) => {
    outlineRef.current = next;
    setOutlineState(next);
  };
  const extendOutline = (at: TokenPosition) => outlineRef.current && aspect && showOutline(extendLine(outlineRef.current, clampShare(at), TERRAIN_LIMITS.shapePoints, aspect));
  const extendStroke = (at: TokenPosition) => {
    const current = strokeRef.current;
    if (!current || !aspect) return;
    const { points, gap } = extendLine({ points: current.stroke.points, gap: current.gap }, clampShare(at), STROKE_POINT_LIMIT, aspect);
    if (points !== current.stroke.points) showStroke({ stroke: { ...current.stroke, points }, gap });
  };

  const shapeGesture = buildDragGesture(toShare, {
    start: () => setSpan(null),
    move: (from, at) => setSpan({ from: snap(from), to: snap(at) }),
    end: (from, at) => {
      setSpan(null);
      addArea(buildShape({ from: snap(from), to: snap(at) }));
    },
    cancel: () => setSpan(null),
  });
  const outlineGesture = buildDragGesture(toShare, {
    start: (at) => showOutline({ points: [clampShare(at)], gap: cellShare / 4 }),
    move: (_from, at) => extendOutline(at),
    end: (_from, at) => {
      extendOutline(at);
      const drawn = outlineRef.current;
      showOutline(null);
      addArea(buildOutlinedArea(drawn));
    },
    cancel: () => showOutline(null),
  });
  const stopLine = () => {
    setPointer(null);
    setDragStart(null);
  };
  const lineGesture = buildDragGesture(toShare, {
    start: (at) => setPointer(snap(at)),
    move: (from, at) => {
      setPointer(snap(at));
      setDragStart(isLineDrag(from, at) && !verticesRef.current.length ? snap(from) : null);
    },
    end: (from, at) => {
      stopLine();
      if (isLineDrag(from, at) && !verticesRef.current.length) addVertex(snap(from));
      addVertex(snap(at));
      if (mode === "wall" && isLineDrag(from, at)) finishDraft();
    },
    cancel: stopLine,
  });
  const brushGesture = buildDragGesture(toShare, {
    start: (at) => {
      const parts = buildStrokeParts(brush, cellShare);
      const start = clampShare(at);
      const roomId = brush.isInRoom && aspect ? (findRoomAt(readShown(), start, aspect)?.id ?? null) : null;
      showStroke({ stroke: { ...buildBase(), kind: "stroke", points: [start], roomId, ...parts }, gap: Math.max(MIN_STROKE_GAP, parts.size / 8) });
    },
    move: (_from, at) => extendStroke(at),
    end: (_from, at) => {
      extendStroke(at);
      const drawn = strokeRef.current?.stroke;
      showStroke(null);
      if (drawn) add(drawn, "stroke");
    },
    cancel: () => showStroke(null),
  });

  const placedCorners = dragStart ? [dragStart] : vertices;
  const draftLine = pointer && !placedCorners.slice(-1).some((last) => isSamePoint(last, pointer)) ? [...placedCorners, pointer] : placedCorners;
  const draftWall = mode === "wall" && draftLine.length >= 2 ? buildWallItem(draftLine) : null;

  const isFull = (items?.length ?? 0) >= TERRAIN_LIMITS.items;
  const canDraw = isEditing && aspect !== null && sceneId !== null && items !== null && !isFull;
  const findGesture = () => {
    if (!canDraw || mode === "edit" || picker.fieldId) return null;
    if (mode === "brush") return brushGesture;
    if (mode === "wall" || isPolygon) return lineGesture;
    return areaShape === "freehand" ? outlineGesture : shapeGesture;
  };
  const withReset = <T,>(apply: (value: T) => void) => (value: T) => {
    reset();
    apply(value);
  };

  /// Дотик до мапи без малювання: піпетка бере плитку, «Правка» — вибирає намальоване.
  const tap = (point: Point) => {
    const at = toShare(point);
    if (!at || !aspect) return;
    if (picker.fieldId) return picker.take(findLookAt(readShown(), openings, clampShare(at), aspect));
    if (mode === "edit") chosenTerrain.chooseAt(clampShare(at));
  };

  return {
    ...chosenTerrain,
    picker,
    tap,
    items,
    isFull,
    cellShare,
    hasGrid: frame !== null,
    mode,
    setMode: withReset(setModeState),
    shape,
    setShape: withReset(setShapeState),
    eraseShape,
    setEraseShape: withReset(setEraseShapeState),
    eraseTarget,
    setEraseTarget,
    roomStyle,
    setRoomStyle,
    wallStyle,
    setWallStyle,
    brush,
    setBrush,
    rounding,
    setRounding,
    isSnapOff,
    setIsSnapOff,
    gesture: findGesture(),
    reset,
    draftItem: stroke ?? buildOutlinedArea(outline) ?? (span ? buildShape(span) : null) ?? draftWall,
    vertices,
    draftLine,
    isPolygon,
    minVertices: isPolygon ? 3 : 2,
    finishDraft: () => finishDraft(),
    dropDraft: () => showVertices([]),
    fillMap: (look: TileLook) => {
      const shown = readShown();
      const old = shown.find(isWholeMap);
      const { id, z } = old ?? { id: createTerrainId(), z: (shown[0]?.z ?? 1) - 1 };
      add({ id, z, kind: "room", points: buildRectOutline({ x: 0, y: 0 }, { x: 1, y: 1 }).slice(0, 4), corners: [], floor: look, wall: null, isMerged: false, blocksSight: false }, "fill");
    },
    clearAll: () => change({ removedIds: readShown().map((item) => item.id), put: [] }, "clear"),
  };
}

export type MapTerrain = ReturnType<typeof useMapTerrain>;
