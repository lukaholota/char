"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { moveMapTokensAction } from "@/lib/actions/game-sessions";
import { setMapGroupAction } from "@/lib/actions/game-scene-tools";
import { OFF_MAP_REACH, type TokenPosition } from "@/rules/game-map";
import { changeGroupKeys, changeMapGroups, collectKeysInRect, findIdInGroupKey, shiftGroup, type GroupMove, type GroupPick, type PositionMove, type ShareRect } from "@/rules/map-group";
import type { GameSessionView } from "@/server/db/game-sessions";
import { findHeroPositionKey } from "./HeroTokens";
import { findCreaturePositionKey } from "./MapCreatureTokens";
import type { TokenDrag } from "./MapTokenSlot";
import type { TokenSelection } from "./TokenTransformControls";
import { joinUndoSteps, pushUndoStep } from "./map-history";
import { sendOptimistic, sendOptimisticMany, useOptimistic } from "./optimistic-values";
import { findDrawingKey, isDrawingKey, type DrawingEditing } from "./use-drawing-editing";
import type { MapObjects } from "./use-map-objects";
import { buildDragGesture, toRect } from "./use-map-tools";

type Point = { clientX: number; clientY: number };
export type GroupItem = { key: string; position: TokenPosition };
export type GroupShift = { key: string; from: TokenPosition; to: TokenPosition | null };

type GroupOptions = {
  toShare: (point: Point) => TokenPosition | null;
  collectItems: () => GroupItem[];
  findPickedKey: () => string | null;
  onPickOne: (key: string | null) => void;
  onMove: (shifts: GroupShift[]) => void;
  findMates?: (key: string) => string[];
  reach?: number;
};

export type MapGroup = ReturnType<typeof useMapGroup>;

/// Рамка мишею збирає групу; одна влучена річ стає звичайним вибором, порожня рамка знімає вибір.
/// З Shift рамка й клік додають до вибору, з Ctrl чи ⌘ — знімають з нього.
export function useMapGroup({ toShare, collectItems, findPickedKey, onPickOne, onMove, findMates = () => [], reach = 0 }: GroupOptions) {
  const [keys, setKeys] = useState<string[]>([]);
  const [rect, setRect] = useState<ShareRect | null>(null);
  const pickRef = useGroupPickKey();
  const grabbedRef = useRef<string | null>(null);
  const findMembers = () => collectItems().filter((item) => keys.includes(item.key));
  const addMates = (hits: string[]) => [...new Set(hits.flatMap((key) => [key, ...findMates(key)]))];

  const pick = (hits: string[]) => {
    const picked = findPickedKey();
    const current = keys.length ? keys : picked ? [picked] : [];
    const next = changeGroupKeys(current, addMates(hits), pickRef.current);
    setKeys(next.length > 1 ? next : []);
    onPickOne(next.length === 1 ? next[0] : null);
  };
  const pickInRect = (from: TokenPosition, to: TokenPosition) => pick(collectKeysInRect(collectItems(), toRect(from, to)));
  const boxGesture = buildDragGesture(toShare, {
    start: (at) => setRect(toRect(at, at)),
    move: (from, at) => setRect(toRect(from, at)),
    end: (from, at) => {
      setRect(null);
      pickInRect(from, at);
    },
    cancel: () => setRect(null),
  });

  /// Тягнуть один токен групи — решта зсувається на той самий крок після відпускання.
  const moveWith = (key: string, to: TokenPosition): boolean => {
    const members = findMembers();
    const anchor = members.find((item) => item.key === key);
    grabbedRef.current = null;
    if (!anchor || members.length < 2) return false;
    const step = { x: to.x - anchor.position.x, y: to.y - anchor.position.y };
    onMove(shiftGroup(members, step, reach).map((item) => ({ key: item.key, from: item.position, to: item.next })));
    return true;
  };

  /// Натиск на учасника сталої групи одразу вибирає її всю, тож потягнути можна будь-кого. Окремо вибраного учасника тягнуть самого.
  const grab = (key: string) => {
    grabbedRef.current = null;
    const mates = findMates(key);
    if (pickRef.current || keys.includes(key) || findPickedKey() === key || mates.length < 2) return;
    grabbedRef.current = key;
    setKeys(mates);
    onPickOne(null);
  };
  const withGrab = <T extends { onPointerDown: (event: ReactPointerEvent<Element>) => void }>(key: string, binding: T): T => ({
    ...binding,
    onPointerDown: (event: ReactPointerEvent<Element>) => {
      if (event.button === 0) grab(key);
      binding.onPointerDown(event);
    },
  });

  /// Клік із Shift, Ctrl чи ⌘ змінює групу; без клавіші повертає false — тоді це звичайний вибір.
  /// Дотик до вже вибраної сталої групи вибирає одного учасника — так його правлять окремо.
  const pickWithKey = (key: string): boolean => {
    if (grabbedRef.current === key) {
      grabbedRef.current = null;
      return true;
    }
    if (!pickRef.current) return false;
    pick([key]);
    return true;
  };

  return { rect, boxGesture, findMembers, isGrouped: (key: string) => keys.includes(key), moveWith, pickWithKey, withGrab, clear: () => setKeys([]) };
}

/// Поки тягнуть учасника групи, решта показує той самий крок ще до відпускання.
export function buildGroupShiftStyle(group: MapGroup, drag: TokenDrag | null): CSSProperties | undefined {
  if (!drag?.from || !drag.to || !group.isGrouped(drag.key)) return undefined;
  return { "--group-dx": drag.to.x - drag.from.x, "--group-dy": drag.to.y - drag.from.y } as CSSProperties;
}


type BoardGroupOptions = {
  view: GameSessionView;
  toShare: GroupOptions["toShare"];
  selection: TokenSelection;
  isEditingObjects: boolean;
  findObjects: () => MapObjects;
  findDrawings: () => DrawingEditing;
  findTokens: () => GroupItem[];
};

/// З інструментом «Предмети» рамка збирає предмети й намальоване, без інструмента — токени героїв та істот.
export function useBoardGroup({ view, toShare, selection, isEditingObjects, findObjects, findDrawings, findTokens }: BoardGroupOptions) {
  const moveTokenGroup = useTokenGroupMoves(view);
  const collectItems = (): GroupItem[] =>
    isEditingObjects ? [...findObjects().shown.filter((object) => object.id > 0).map((object) => ({ key: `object-${object.id}`, position: object.at })), ...findDrawings().groupItems] : findTokens();
  const moveObjectsAndDrawings = (shifts: GroupShift[]) => {
    const toMoves = (isWanted: (key: string) => boolean) => shifts.flatMap(({ key, from, to }) => (to && isWanted(key) ? [{ id: findIdInGroupKey(key), from, at: to }] : []));
    const [drawings, objects] = [toMoves(isDrawingKey), toMoves((key) => !isDrawingKey(key))];
    joinUndoSteps(view.viewedSceneId, () => {
      if (objects.length) findObjects().moveMany(objects);
      if (drawings.length) findDrawings().moveMany(drawings);
    });
  };
  const onMove = (shifts: GroupShift[]) => (isEditingObjects ? moveObjectsAndDrawings(shifts) : moveTokenGroup(shifts));
  const onPickOne = (key: string | null) => {
    if (!isEditingObjects) return selection.select(key);
    const id = key ? findIdInGroupKey(key) : null;
    const isDrawing = key !== null && isDrawingKey(key);
    findObjects().choose(isDrawing ? null : id);
    findDrawings().choose(isDrawing ? id : null);
  };
  const findPickedKey = () => {
    if (!isEditingObjects) return selection.key;
    const chosen = findObjects().chosen;
    if (chosen) return `object-${chosen.id}`;
    const drawing = findDrawings().chosen;
    return drawing ? findDrawingKey(drawing.id) : null;
  };
  const reach = view.myRole === "GM" ? OFF_MAP_REACH : 0;
  const saved = useSavedGroups(view);
  const group = useMapGroup({ toShare, collectItems, findPickedKey, onPickOne, onMove, findMates: saved.findMates, reach });
  const canGroup = view.myRole === "GM" && !view.isArchived && !isEditingObjects;
  const tap = (key: string, open: () => void) => {
    if (canGroup && group.pickWithKey(key)) return;
    group.clear();
    selection.tap(key, open);
  };
  const tokenSelection = { ...selection, tap };
  return { group, moveTokenGroup, tokenSelection, findGrouping: () => saved.findGrouping(group.findMembers().map((item) => item.key)) };
}

export type MapGrouping = { isOneGroup: boolean; toggle: () => void };

/// Сталі групи — лише в майстра; після натиску панель одразу показує нову групу, не чекаючи кімнати з сервера.
/// shortcut: скасування злиття груп розгруповує всіх, а не повертає старі групи; якщо злиття стане частим — зберігати попередні ключі.
function useSavedGroups(view: GameSessionView) {
  const optimisticKey = `map-groups-${view.viewedSceneId}`;
  const groups = useOptimistic(optimisticKey, view.mapGroups);
  const latest = useRef(groups);
  latest.current = groups;
  const canEdit = view.myRole === "GM" && !view.isArchived && view.viewedSceneId !== null;
  const findMates = (key: string) => (canEdit ? (groups.find((keys) => keys.includes(key)) ?? []) : []);
  const send = (sceneId: number, keys: string[], isGrouped: boolean) => sendOptimistic(`map-groups-${sceneId}`, changeMapGroups(latest.current, keys, isGrouped), () => setMapGroupAction(view.id, sceneId, keys, isGrouped));
  const setGrouped = (keys: string[], isGrouped: boolean) => {
    const sceneId = view.viewedSceneId;
    if (sceneId === null) return;
    pushUndoStep(sceneId, { undo: () => send(sceneId, keys, !isGrouped), redo: () => send(sceneId, keys, isGrouped) });
    void send(sceneId, keys, isGrouped);
  };
  const findGrouping = (keys: string[]): MapGrouping | null => {
    if (!canEdit || keys.length < 2 || keys.some((key) => key.startsWith("hero-"))) return null;
    const mates = findMates(keys[0]);
    const isOneGroup = mates.length === keys.length && keys.every((key) => mates.includes(key));
    return { isOneGroup, toggle: () => setGrouped(keys, !isOneGroup) };
  };
  return { findMates, findGrouping };
}

/// Дотик до токена й кінець рамки не несуть клавіш, тож запам'ятовуємо їх на початку натискання.
function useGroupPickKey() {
  const pickRef = useRef<GroupPick | null>(null);
  useEffect(() => {
    const remember = (event: PointerEvent) => {
      pickRef.current = event.ctrlKey || event.metaKey ? "remove" : event.shiftKey ? "add" : null;
    };
    window.addEventListener("pointerdown", remember, true);
    return () => window.removeEventListener("pointerdown", remember, true);
  }, []);
  return pickRef;
}

/// Група токенів іде одним запитом: поодинці вона швидко вичерпала б ліміт ходів, а скасування — один крок.
export function useTokenGroupMoves(view: GameSessionView) {
  const send = (sceneId: number, shifts: Array<{ key: string; at: TokenPosition | null }>) => {
    const heroes: GroupMove[] = [];
    const creatures: PositionMove[] = [];
    const shown: Record<string, TokenPosition | null> = {};
    for (const { key, at } of shifts) {
      const id = findIdInGroupKey(key);
      if (key.startsWith("hero-")) {
        heroes.push({ id, at });
        shown[findHeroPositionKey(sceneId, id)] = at;
      } else if (at) {
        creatures.push({ id, at });
        shown[findCreaturePositionKey(id)] = at;
      }
    }
    return sendOptimisticMany(shown, () => moveMapTokensAction(view.id, sceneId, { heroes, creatures }));
  };

  return (shifts: GroupShift[]) => {
    const sceneId = view.viewedSceneId;
    if (sceneId === null || !shifts.length) return;
    const before = shifts.map((shift) => ({ key: shift.key, at: shift.from }));
    const after = shifts.map((shift) => ({ key: shift.key, at: shift.to }));
    pushUndoStep(sceneId, { undo: () => send(sceneId, before), redo: () => send(sceneId, after) });
    void send(sceneId, after);
  };
}
