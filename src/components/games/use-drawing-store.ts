"use client";

import { useRef } from "react";
import { changeSceneDrawingsAction, removeSceneDrawingsAction, saveSceneDrawingsAction } from "@/lib/actions/game-scene-tools";
import { canEditDrawing, type DrawingEdit, type DrawingStroke, type SceneDrawingView } from "@/rules/game-drawings";
import type { GameSessionView } from "@/server/db/game-sessions";
import { createIdChain } from "./id-chain";
import { holdValueBefore, pushUndoStep, rememberUndo } from "./map-history";
import { readOptimistic, sendOptimistic, showOptimistic, useOptimisticReader } from "./optimistic-values";

const { findCurrentId, takeTempId, link } = createIdChain();
/// Частинами: 300 довгих ліній одним запитом перевищують ліміт тіла server action (1 МБ).
const CHUNK = 50;

export const toStroke = ({ shape, isFilled, fillOpacity, color, width, points, label, rotation, sortOrder, isHidden, widthScale, effect }: DrawingStroke): DrawingStroke => ({ shape, isFilled, fillOpacity, color, width, points, label, rotation, sortOrder, isHidden, widthScale, effect });
const splitInChunks = <T,>(list: T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, index) => list.slice(index * CHUNK, (index + 1) * CHUNK));
/// Незмінений малюнок лишається тим самим обʼєктом, інакше шар перемальовував би всі лінії.
const arrange = (drawings: SceneDrawingView[]) => drawings.map((drawing) => (findCurrentId(drawing.id) === drawing.id ? drawing : { ...drawing, id: findCurrentId(drawing.id) })).sort((left, right) => left.sortOrder - right.sortOrder);

export function useDrawingStore(view: GameSessionView) {
  const read = useOptimisticReader();
  const sceneId = view.viewedSceneId;
  const key = `drawings:${sceneId}`;
  const latestDrawings = useRef(view.drawings);
  latestDrawings.current = view.drawings;
  const readShown = () => arrange(readOptimistic(key, latestDrawings.current));
  const findShown = (id: number) => readShown().find((drawing) => drawing.id === findCurrentId(id)) ?? null;

  const save = async (strokes: DrawingStroke[], replacedIds: number[] = []): Promise<number[]> => {
    if (sceneId === null) return [];
    const added = strokes.map((stroke): SceneDrawingView => ({ ...stroke, id: takeTempId(), userId: view.myUserId }));
    replacedIds.forEach((id, index) => link(findCurrentId(id), added[index].id));
    const result = await sendOptimistic(key, [...readShown(), ...added], () => saveSceneDrawingsAction(view.id, sceneId, strokes));
    if (!result.ok) return [];
    result.value.ids.forEach((id, index) => link(added[index].id, id));
    return result.value.ids;
  };

  const restore = async (strokes: DrawingStroke[], replacedIds: number[]) => {
    const idChunks = splitInChunks(replacedIds);
    const ids: number[] = [];
    for (const [index, chunk] of splitInChunks(strokes).entries()) ids.push(...(await save(chunk, idChunks[index])));
    return ids;
  };

  const remove = (target: number[] | "all") => {
    const ids = target === "all" ? target : target.map(findCurrentId).filter((id) => id > 0);
    const shown = readShown();
    const removed = shown.filter((drawing) => (ids === "all" ? canEditDrawing(drawing, view.myUserId, view.myRole === "GM") : ids.includes(drawing.id)));
    if (sceneId === null || !removed.length) return [];
    void sendOptimistic(key, shown.filter((drawing) => !removed.includes(drawing)), () => removeSceneDrawingsAction(view.id, sceneId, ids));
    return removed;
  };

  /// Повтор зберігає малюнок наново з новим id, тож крок памʼятає останнє збереження.
  const draw = (strokes: DrawingStroke[]) => {
    if (sceneId === null || !strokes.length) return;
    let saving = restore(strokes, []);
    pushUndoStep(sceneId, {
      undo: async () => void remove(await saving),
      redo: () => {
        saving = saving.then((ids) => restore(strokes, ids));
        return saving;
      },
    });
  };

  const erase = (target: number[] | "all") => {
    const removed = remove(target);
    if (sceneId === null || !removed.length) return;
    let restoring: Promise<number[]> = Promise.resolve([]);
    pushUndoStep(sceneId, {
      undo: () => {
        restoring = restore(removed.map(toStroke), removed.map((drawing) => drawing.id));
        return restoring;
      },
      redo: async () => void remove(await restoring),
    });
  };

  const showChanged = (edits: DrawingEdit[]) => {
    const strokeById = new Map(edits.map(({ id, stroke }) => [findCurrentId(id), stroke]));
    return readShown().map((drawing) => (strokeById.has(drawing.id) ? { ...drawing, ...strokeById.get(drawing.id) } : drawing));
  };
  const send = (edits: DrawingEdit[]) => {
    if (sceneId === null) return;
    const current = edits.map(({ id, stroke }) => ({ id: findCurrentId(id), stroke }));
    return sendOptimistic(key, showChanged(current), async () => {
      const [first, ...rest] = splitInChunks(current);
      let result = await changeSceneDrawingsAction(view.id, sceneId, first);
      for (const chunk of rest) if (result.ok) result = await changeSceneDrawingsAction(view.id, sceneId, chunk);
      return result;
    });
  };

  const changeMany = (edits: DrawingEdit[]) => {
    const before = edits.flatMap(({ id }): DrawingEdit[] => {
      const current = findShown(id);
      return current ? [{ id, stroke: toStroke(current) }] : [];
    });
    if (sceneId === null || !edits.length || before.length < edits.length) return;
    pushUndoStep(sceneId, { undo: () => send(before), redo: () => send(edits) });
    void send(edits);
  };
  const change = (id: number, stroke: DrawingStroke) => {
    const current = findShown(id);
    if (!current) return;
    rememberUndo(sceneId, `drawing:${id}`, toStroke(current), stroke, (value) => send([{ id, stroke: value }]));
    void send([{ id, stroke }]);
  };
  const preview = (id: number, stroke: DrawingStroke) => {
    const current = findShown(id);
    if (!current) return;
    holdValueBefore(`drawing:${id}`, toStroke(current));
    showOptimistic(key, showChanged([{ id, stroke }]));
  };

  return { saved: arrange(read(key, view.drawings)), draw, erase, change, changeMany, preview };
}

export type DrawingStore = ReturnType<typeof useDrawingStore>;
