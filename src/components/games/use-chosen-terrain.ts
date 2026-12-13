"use client";

import { useRef, useState } from "react";
import type { MapFrame } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import { snapWallPoint, type SceneWallView } from "@/rules/game-walls";
import { createTerrainId, findNextLevel, TERRAIN_LIMITS, type TerrainEdit, type TerrainItem } from "@/rules/map-terrain";
import { findOpeningsOnItem } from "@/rules/map-terrain-geometry";
import { findTerrainItemAt } from "@/rules/map-terrain-lookup";
import { findRoomAt, listRoomStrokes, tieStroke } from "@/rules/map-terrain-rooms";
import { buildTravel, isWithinReach, moveItem, type Place, type Travel } from "@/rules/map-terrain-transform";
import { DEFAULT_TOKEN_TRANSFORM, type TokenTransform } from "@/rules/token-transform";
import type { TerrainChangeKind } from "./use-map-terrain";
import { joinUndoSteps } from "./map-history";

type Point = { clientX: number; clientY: number };
type Options = {
  sceneId: number | null;
  items: TerrainItem[] | null;
  isActive: boolean;
  aspect: number | null;
  cellShare: number;
  snapFrame: MapFrame | null;
  toShare: (point: Point) => TokenPosition | null;
  snap: (at: TokenPosition, skippedId?: string) => TokenPosition;
  readShown: () => TerrainItem[];
  change: (edit: TerrainEdit, kind: TerrainChangeKind) => void;
  openings: SceneWallView[];
  placeOpenings: (openings: SceneWallView[], place: Place) => void;
};
type Edited = { item: TerrainItem; timer: number; travel: Travel | null };

const STYLE_SAVE_DELAY_MS = 400;

const buildShift = (from: TokenPosition, to: TokenPosition): Travel => ({ place: (point) => ({ x: point.x + to.x - from.x, y: point.y + to.y - from.y }), scale: 1 });
const followBy = (first: Travel, second: Travel): Travel => ({ place: (point) => second.place(first.place(point)), scale: first.scale * second.scale });

export function findItemCenter({ points }: Pick<TerrainItem, "points">): TokenPosition {
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/// Вибране в «Правці». Мазки, привʼязані до кімнати, їдуть, копіюються й зникають разом із нею.
export function useChosenTerrain({ sceneId, items, isActive, aspect, cellShare, snapFrame, toShare, snap, readShown, change, openings, placeOpenings }: Options) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [corner, setCorner] = useState<number | null>(null);
  const [edited, setEditedState] = useState<TerrainItem | null>(null);
  const editedRef = useRef<Edited | null>(null);
  const [transform, setTransform] = useState<TokenTransform | null>(null);

  const stored = chosenId === null ? null : (items?.find((item) => item.id === chosenId) ?? null);
  const chosen = isActive && stored ? (edited?.id === stored.id ? edited : stored) : null;
  const put = (changed: TerrainItem[], kind: TerrainChangeKind) => change({ removedIds: [], put: changed }, kind);
  const listGroup = (item: TerrainItem) => [item, ...listRoomStrokes(readShown(), item.id)].toSorted((left, right) => left.z - right.z);

  const forgetEdited = () => {
    const current = editedRef.current;
    window.clearTimeout(current?.timer);
    editedRef.current = null;
    setEditedState(null);
    setTransform(null);
    return current;
  };
  const saveEdited = () => {
    const current = forgetEdited();
    if (!current) return;
    const { item, travel } = current;
    const before = readShown().find(({ id }) => id === item.id);
    if (!before || !travel || !aspect) return put([item], "edit");
    const isTied = item.kind === "stroke" && item.roomId !== null;
    const strokes = listRoomStrokes(readShown(), item.id).map((stroke) => moveItem(stroke, travel));
    joinUndoSteps(sceneId, () => {
      put([isTied ? tieStroke(item, readShown(), aspect) : item, ...strokes], "edit");
      placeOpenings(findOpeningsOnItem(before, openings, aspect), travel.place);
    });
  };
  const showEdited = (item: TerrainItem, saveDelay: number | null, travel: Travel | null = editedRef.current?.travel ?? null) => {
    window.clearTimeout(editedRef.current?.timer);
    editedRef.current = { item, timer: saveDelay === null ? 0 : window.setTimeout(saveEdited, saveDelay), travel };
    setEditedState(item);
  };
  const choose = (id: string | null) => {
    saveEdited();
    setChosenId(id);
    setCorner(null);
  };

  /// Рух рахуємо від збереженого; щойно змінений вигляд спершу зберігаємо, щоб рух його не загубив.
  const findStill = () => {
    if (editedRef.current && !editedRef.current.travel) saveEdited();
    return (chosen && readShown().find(({ id }) => id === chosen.id)) ?? null;
  };
  const showTravel = (still: TerrainItem, travel: Travel) => {
    const moved = moveItem(still, travel);
    if (!isWithinReach(moved)) return false;
    showEdited(moved, null, travel);
    return true;
  };
  const snapFirst = (item: TerrainItem, first: TokenPosition) => (item.kind === "stroke" || !snapFrame || !aspect ? first : snapWallPoint(first, [], snapFrame, aspect));
  const moveVertex = (index: number, point: Point) => {
    const at = toShare(point);
    if (chosen && at) showEdited({ ...chosen, points: chosen.points.with(index, snap(at, chosen.id)) }, null);
  };
  const moveChosen = (point: Point) => {
    const [at, still] = [toShare(point), findStill()];
    if (!at || !still) return;
    const [first] = still.points;
    const center = findItemCenter(still);
    showTravel(still, buildShift(first, snapFirst(still, { x: first.x + at.x - center.x, y: first.y + at.y - center.y })));
  };
  const turnChosen = () => {
    const still = findStill();
    if (!still || !aspect) return;
    const turn = buildTravel(still.points, { rotation: 90, scale: 100 }, aspect);
    const first = turn.place(still.points[0]);
    showTravel(still, followBy(turn, buildShift(first, snapFirst(still, first))));
    saveEdited();
  };
  const previewTransform = (next: TokenTransform) => {
    const still = findStill();
    if (still && aspect && showTravel(still, buildTravel(still.points, next, aspect))) setTransform(next);
  };
  const changeTransform = (next: TokenTransform) => {
    previewTransform(next);
    saveEdited();
  };

  /// Копія стає впритул праворуч, а біля краю мапи — ліворуч: поверх оригіналу її не було б видно.
  const copyChosen = () => {
    const still = findStill();
    if (!still || !aspect) return;
    const xs = still.points.map((point) => point.x);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const width = Math.max(cellShare, right - left);
    const shift = buildShift({ x: 0, y: 0 }, { x: right + width <= 1 ? width : -width, y: 0 });
    const [copyId, level] = [createTerrainId(), findNextLevel(readShown())];
    const copies = listGroup(still).map((item, index): TerrainItem => {
      const copy = { ...moveItem(item, shift), id: item.id === still.id ? copyId : createTerrainId(), z: level + index };
      if (copy.kind !== "stroke" || copy.roomId === null) return copy;
      return copy.roomId === still.id ? { ...copy, roomId: copyId } : tieStroke(copy, readShown(), aspect);
    });
    put(copies, "copy");
    choose(copyId);
  };
  const raiseChosen = (isUp: boolean) => {
    const still = findStill();
    if (!still) return;
    const [group, shown] = [listGroup(still), readShown()];
    const lowest = isUp ? findNextLevel(shown) : shown[0].z - group.length;
    put(group.map((item, index) => ({ ...item, z: lowest + index })), "edit");
  };
  const removeChosen = () => {
    if (!chosen) return;
    forgetEdited();
    change({ removedIds: listGroup(chosen).map(({ id }) => id), put: [] }, "remove");
    choose(null);
  };
  const changeChosen = (item: TerrainItem) => showEdited(item, STYLE_SAVE_DELAY_MS);
  const changeChosenRounding = (cells: number) => {
    if (chosen?.kind !== "room") return;
    const radius = cells * cellShare;
    changeChosen({ ...chosen, corners: chosen.points.map((_point, index) => (corner === null || corner === index ? radius : (chosen.corners[index] ?? 0))) });
  };

  const findFrame = () => {
    if (!chosen || !stored || !aspect) return null;
    if (!transform) return { points: chosen.points, transform: DEFAULT_TOKEN_TRANSFORM };
    return { points: stored.points.map(buildTravel(stored.points, { ...transform, rotation: 0 }, aspect).place), transform };
  };

  return {
    chosen,
    /// Кімната, за яку вибраний мазок може не виходити.
    roomUnderChosen: chosen?.kind === "stroke" && aspect ? (findRoomAt(items ?? [], chosen.points[0], aspect)?.id ?? null) : null,
    isMoving: edited !== null && edited.id === chosen?.id,
    frame: findFrame(),
    previewTransform,
    changeTransform,
    corner,
    setCorner,
    choose,
    chooseAt: (at: TokenPosition) => choose(aspect ? (findTerrainItemAt(readShown(), at, aspect)?.id ?? null) : null),
    changeChosen,
    changeChosenRounding,
    moveVertex,
    moveChosen,
    turnChosen,
    copyChosen,
    canCopy: chosen !== null && (items?.length ?? 0) + 1 + listRoomStrokes(items ?? [], chosen.id).length <= TERRAIN_LIMITS.items,
    saveEdited,
    raiseChosen,
    removeChosen,
  };
}
