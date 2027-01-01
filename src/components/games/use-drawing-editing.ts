"use client";

import { useRef, useState, type PointerEvent } from "react";
import { canEditDrawing, findDrawingCentre, findDrawingSize, findEditableDrawingAt, moveDrawingPoints, resizeDrawing, stretchDrawing, turnDrawingWithGroup, type DrawingStroke, type SceneDrawingView } from "@/rules/game-drawings";
import { findPastePosition, OFF_MAP_REACH, type TokenPosition } from "@/rules/game-map";
import type { GroupTurn } from "@/rules/map-group";
import { findBackSortOrder, findFrontSortOrder } from "@/rules/game-objects";
import type { StretchAxis, TokenTransform } from "@/rules/token-transform";
import type { GameSessionView } from "@/server/db/game-sessions";
import { toStroke, type DrawingStore } from "./use-drawing-store";
import type { GroupItem, MapGroup } from "./use-map-group";
import { useTokenDrag } from "./use-token-drag";

type Options = {
  view: GameSessionView;
  store: DrawingStore;
  aspect: number | null;
  toShare: (point: { clientX: number; clientY: number }) => TokenPosition | null;
  isActive: boolean;
  isEditingAll: boolean;
  isEditingText: boolean;
  group: MapGroup;
  onChoose: () => void;
};

const DRAWING_KEY = "drawing-";
export const findDrawingKey = (id: number) => `${DRAWING_KEY}${id}`;
export const isDrawingKey = (key: string) => key.startsWith(DRAWING_KEY);

/// Намальоване й текст вибирають, тягнуть, повертають і складають шарами, як обʼєкти. Гравцю доступне лише своє — без інструмента або текст в інструменті «Текст».
export function useDrawingEditing({ view, store, aspect, toShare, isActive, isEditingAll, isEditingText, group, onChoose }: Options) {
  const [chosenId, setChosenId] = useState<number | null>(null);
  if (chosenId !== null && !isActive) setChosenId(null);
  const dragStart = useRef<TokenPosition | null>(null);
  const beforeTransform = useRef<SceneDrawingView | null>(null);
  const isGm = view.myRole === "GM";
  const reach = isGm ? OFF_MAP_REACH : 0;
  const canTouch = aspect !== null && !view.isArchived;
  const editable = canTouch ? store.saved.filter((drawing) => drawing.id > 0 && canEditDrawing(drawing, view.myUserId, isGm)) : [];
  const findEditable = (id: number) => editable.find((drawing) => drawing.id === id) ?? null;
  const chosen = chosenId !== null && isActive ? findEditable(chosenId) : null;
  const findCentre = (drawing: DrawingStroke) => findDrawingCentre(drawing, aspect ?? 1);

  const choose = (id: number | null) => {
    if (id !== null) onChoose();
    setChosenId(id);
  };
  /// Під заливкою часто стоїть обʼєкт: він важливіший за її середину, але не за лінію чи текст.
  const chooseAt = (at: TokenPosition | null, chooseBelow: () => boolean = () => false): boolean => {
    if (!at || !aspect) return chooseBelow();
    const findAt = (drawings: SceneDrawingView[]) => findEditableDrawingAt(at, drawings, aspect, view.myUserId, isGm);
    const above = findAt(editable.filter((drawing) => !drawing.isFilled));
    if (!above && chooseBelow()) return true;
    const hit = above ?? findAt(editable);
    if (hit) choose(hit.id);
    return hit !== null;
  };

  const findDragged = (point: { clientX: number; clientY: number }) => {
    const [start, at] = [dragStart.current, toShare(point)];
    return start && at ? { start, at } : null;
  };
  const drop = (id: number, point: { clientX: number; clientY: number }) => {
    const drawing = findEditable(id);
    const moved = drawing && findDragged(point);
    if (!moved) return;
    const { start, at } = moved;
    const centre = findCentre(drawing);
    if (group.moveWith(findDrawingKey(id), { x: centre.x + at.x - start.x, y: centre.y + at.y - start.y })) return;
    choose(id);
    store.change(id, { ...toStroke(drawing), points: moveDrawingPoints(drawing.points, start, at, reach) });
  };
  const tap = (id: number) => {
    if (isEditingAll && group.pickWithKey(findDrawingKey(id))) return;
    group.clear();
    choose(chosen?.id === id ? null : id);
  };
  const { ghost, bindToken } = useTokenDrag<number>(drop, () => true, tap);
  const bindDrawing = (id: number) => {
    const { onPointerDown } = isEditingAll ? group.withGrab(findDrawingKey(id), bindToken(id)) : bindToken(id);
    return {
      onPointerDown: (event: PointerEvent<Element>) => {
        dragStart.current = toShare(event);
        onPointerDown(event);
      },
      onActivate: () => tap(id),
    };
  };
  const showDragged = (drawing: SceneDrawingView) => {
    const moved = ghost?.id === drawing.id ? findDragged(ghost) : null;
    return moved ? { ...drawing, points: moveDrawingPoints(drawing.points, moved.start, moved.at, reach) } : drawing;
  };

  /// Кожен крок ручки рахуємо від фігури до початку руху, інакше округлення точок накопичується.
  const applyTransform = (drawing: SceneDrawingView, { scale, rotation }: TokenTransform): DrawingStroke => {
    beforeTransform.current ??= drawing;
    const before = beforeTransform.current;
    const resized = scale === findDrawingSize(before, aspect ?? 1) ? before : (resizeDrawing(before, scale, aspect ?? 1, reach) ?? drawing);
    return { ...toStroke(resized), rotation };
  };
  const applyStretch = (drawing: SceneDrawingView, axis: StretchAxis, factor: number): DrawingStroke => {
    beforeTransform.current ??= drawing;
    return toStroke(stretchDrawing(beforeTransform.current, axis, factor, aspect ?? 1, reach) ?? drawing);
  };
  const changeChosen = (next: Partial<DrawingStroke>) => chosen && store.change(chosen.id, { ...toStroke(chosen), ...next });
  const previewChosen = (next: Partial<DrawingStroke>) => chosen && store.preview(chosen.id, { ...toStroke(chosen), ...next });
  const findOthers = () => store.saved.filter((drawing) => drawing.id !== chosen?.id);

  return {
    shown: ghost ? store.saved.map(showDragged) : store.saved,
    interactive: isEditingAll ? editable.map(showDragged) : isEditingText ? editable.filter((drawing) => drawing.label).map(showDragged) : chosen ? [showDragged(chosen)] : [],
    chosen: chosen && showDragged(chosen),
    choose,
    dropChoice: () => {
      if (!chosen) return false;
      choose(null);
      return true;
    },
    chooseAt,
    bindDrawing,
    transform: chosen && { scale: findDrawingSize(chosen, aspect ?? 1), rotation: chosen.rotation },
    previewTransform: (transform: TokenTransform) => {
      if (!chosen) return;
      store.preview(chosen.id, applyTransform(chosen, transform));
      const before = beforeTransform.current;
      const isBackAtStart = before?.rotation === transform.rotation && findDrawingSize(before, aspect ?? 1) === transform.scale;
      if (isBackAtStart) beforeTransform.current = null;
    },
    changeTransform: (transform: TokenTransform) => {
      if (chosen) store.change(chosen.id, applyTransform(chosen, transform));
      beforeTransform.current = null;
    },
    previewStretch: (axis: StretchAxis, factor: number) => {
      if (!chosen) return;
      store.preview(chosen.id, applyStretch(chosen, axis, factor));
      if (factor === 1) beforeTransform.current = null;
    },
    changeStretch: (axis: StretchAxis, factor: number) => {
      if (chosen) store.change(chosen.id, applyStretch(chosen, axis, factor));
      beforeTransform.current = null;
    },
    changeChosen,
    previewChosen,
    raise: () => changeChosen({ sortOrder: findFrontSortOrder(findOthers()) }),
    lower: () => changeChosen({ sortOrder: findBackSortOrder(findOthers()) }),
    copy: () => {
      if (!chosen) return;
      const centre = findCentre(chosen);
      store.draw([{ ...toStroke(chosen), points: moveDrawingPoints(chosen.points, centre, findPastePosition(centre, 1, reach), reach), sortOrder: findFrontSortOrder(store.saved) }]);
    },
    remove: () => {
      if (chosen) store.erase([chosen.id]);
      setChosenId(null);
    },
    findCentre,
    groupItems: editable.map((drawing): GroupItem => ({ key: findDrawingKey(drawing.id), position: findCentre(drawing) })),
    moveMany: (moves: Array<{ id: number; from: TokenPosition; at: TokenPosition }>) =>
      store.changeMany(moves.flatMap(({ id, from, at }) => {
        const drawing = findEditable(id);
        return drawing ? [{ id, stroke: { ...toStroke(drawing), points: moveDrawingPoints(drawing.points, from, at, reach) } }] : [];
      })),
    turnMany: (ids: number[], pivot: TokenPosition, turn: GroupTurn) => {
      const turned = editable.filter((drawing) => ids.includes(drawing.id));
      if (turned.length) store.changeMany(turned.map((drawing) => ({ id: drawing.id, stroke: toStroke(turnDrawingWithGroup(drawing, pivot, turn, aspect ?? 1, reach)) })));
    },
    eraseMany: store.erase,
    paste: store.draw,
  };
}

export type DrawingEditing = ReturnType<typeof useDrawingEditing>;
