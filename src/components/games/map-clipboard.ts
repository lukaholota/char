"use client";

import { useEffect, useRef, type RefObject } from "react";
import { toast } from "sonner";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { duplicateMapCreatureAction, moveMapTokensAction, removeMapCreaturesAction } from "@/lib/actions/game-sessions";
import { findPastePosition, findShiftToPoint, shiftTokenPosition, type TokenPosition } from "@/rules/game-map";
import { placeObjectCopy, toObjectPlacement, type ObjectPlacement } from "@/rules/game-objects";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import type { GameSessionView } from "@/server/db/game-sessions";
import { pushUndoStep } from "./map-history";
import { findIdInGroupKey, type GroupMove } from "@/rules/map-group";
import type { GroupItem, MapGroup } from "./use-map-group";
import type { SelectedToken } from "./TokenTransformControls";
import { toDraft, type LightDraft, type MapLights } from "./use-map-lights";
import type { MapObjects } from "./use-map-objects";

export type MapClipboardItem = { kind: "object"; imageKey: string; placement: ObjectPlacement } | { kind: "light"; light: LightDraft } | { kind: "creature"; creatureId: number; at: TokenPosition | null } | { kind: "hero"; heroId: number; at: TokenPosition; sceneId: number };
type KeyPress = { code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean };
type Point = { clientX: number; clientY: number };
type Options = { view: GameSessionView; canEdit: boolean; scope: RefObject<Element | null>; toShare: (point: Point) => TokenPosition | null; objects: MapObjects; lights: MapLights; token: SelectedToken | null; group: MapGroup };

/// Буфер живе поза Reactом: скопійоване на одній сцені вставляється на іншій.
let copied: MapClipboardItem[] = [];
let pasteCount = 0;

/// event.code — фізична клавіша, тож Ctrl+C працює й на українській розкладці. Shift+V кидає обʼєкти з іншим розміром і поворотом — для каміння й кущів.
export function findClipboardAction(press: KeyPress): "copy" | "paste" | "paste-scattered" | null {
  if (!(press.ctrlKey || press.metaKey) || press.altKey) return null;
  if (press.code === "KeyV") return press.shiftKey ? "paste-scattered" : "paste";
  return press.code === "KeyC" && !press.shiftKey ? "copy" : null;
}

export function useMapClipboard(options: Options) {
  const router = useModeRouter();
  const latest = useRef(options);
  latest.current = options;
  const cursor = useRef<Point | null>(null);

  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const { scope } = latest.current;
      cursor.current = event.pointerType === "mouse" && event.target instanceof Node && scope.current?.contains(event.target) ? { clientX: event.clientX, clientY: event.clientY } : null;
    };
    window.addEventListener("pointermove", onPointerMove);
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  useEffect(() => {
    const findCursorShare = () => (cursor.current ? latest.current.toShare(cursor.current) : null);
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const action = findClipboardAction(event);
      const { canEdit, scope } = latest.current;
      if (!action || !canEdit || event.defaultPrevented || !scope.current || scope.current.closest('[aria-hidden="true"]')) return;
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
      if (action === "copy" ? !copyChosen(latest.current) : !pasteCopied(latest.current, () => router.refresh(), { isScattered: action === "paste-scattered", cursor: findCursorShare() })) return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return { duplicateChosen: () => copyChosen(latest.current) && pasteCopied(latest.current, () => router.refresh()) };
}

function buildPastePlacer(cursor: TokenPosition | null, step: number): (at: TokenPosition) => TokenPosition {
  if (!cursor) return (at) => findPastePosition(at, step);
  const points = copied.flatMap((item) => (item.kind === "object" ? [item.placement.at] : item.kind === "light" ? [item.light.at] : item.at ? [item.at] : []));
  const shift = findShiftToPoint(points, cursor);
  return (at) => shiftTokenPosition(at, shift);
}

/// Режим розкиду живе на пристрої майстра й діє і на Ctrl+V, і на кнопку «Копія»; Ctrl+Shift+V розкидає разово.
/// Героя не копіюють, а лише переносять на іншу сцену, тож група з самих героїв кнопкою не копіюється.
export const hasCopyableMembers = (group: MapGroup) => group.findMembers().some((member) => !member.key.startsWith("hero-"));

function copyChosen({ view, objects, lights, token, group }: Options): boolean {
  if (window.getSelection()?.isCollapsed === false) return false;
  const members = group.findMembers();
  const single = members.length > 1 ? null : findChosenItem(objects, lights, token);
  const items = single ? [single] : members.flatMap((member) => findGroupItem(objects, member, view.viewedSceneId) ?? []);
  if (!items.length) return false;
  copied = items;
  pasteCount = 0;
  return true;
}

function findChosenItem(objects: MapObjects, lights: MapLights, token: SelectedToken | null): MapClipboardItem | null {
  if (objects.chosen) return { kind: "object", imageKey: objects.chosen.imageKey, placement: toObjectPlacement(objects.chosen) };
  if (lights.chosen) return { kind: "light", light: toDraft(lights.chosen) };
  if (token?.lightTarget.kind === "creature") return { kind: "creature", creatureId: token.lightTarget.creature.id, at: token.lightTarget.creature.token };
  return null;
}

function findGroupItem(objects: MapObjects, { key, position }: GroupItem, sceneId: number | null): MapClipboardItem | null {
  const id = findIdInGroupKey(key);
  if (key.startsWith("creature-")) return { kind: "creature", creatureId: id, at: position };
  if (key.startsWith("hero-")) return sceneId === null ? null : { kind: "hero", heroId: id, at: position, sceneId };
  const object = key.startsWith("object-") ? objects.shown.find((shown) => shown.id === id) : undefined;
  return object ? { kind: "object", imageKey: object.imageKey, placement: toObjectPlacement(object) } : null;
}

/// Під курсором мишки копія лягає серединою під нього, група — цілою; без курсора (кнопка, дотик) — зсувом вниз-праворуч.
function pasteCopied({ view, objects, lights }: Options, refresh: () => void, { isScattered = false, cursor = null }: { isScattered?: boolean; cursor?: TokenPosition | null } = {}): boolean {
  if (!copied.length) return false;
  pasteCount += 1;
  const step = pasteCount;
  const place = buildPastePlacer(cursor, step);
  const copiedObjects = copied.flatMap((item) => (item.kind === "object" ? [item] : []));
  const creatures = copied.flatMap((item) => (item.kind === "creature" ? [{ id: item.creatureId, at: cursor ? (item.at ? place(item.at) : cursor) : null }] : []));
  const [only] = copied;
  const { objectScatter } = useGameSessionStore.getState();
  const placeCopy = (placement: ObjectPlacement) => placeObjectCopy(placement, place(placement.at), objectScatter, isScattered);
  if (copied.length === 1 && only.kind === "object") objects.pasteCopy(only.imageKey, placeCopy(only.placement));
  else if (copiedObjects.length) void objects.pasteMany(copiedObjects.map((item) => ({ imageKey: item.imageKey, placement: placeCopy(item.placement) })));
  if (copied.length === 1 && only.kind === "light") void lights.place({ ...only.light, at: place(only.light.at) });
  if (creatures.length) void pasteCreatures(view, creatures, step, refresh);
  const heroes = copied.flatMap((item) => (item.kind === "hero" && item.sceneId !== view.viewedSceneId ? [{ id: item.heroId, at: place(item.at) }] : []));
  if (heroes.length) void moveHeroesHere(view, heroes, refresh);
  return true;
}

/// Герой не має копій: на іншій сцені він переходить із лотка поза мапою туди, де лягла група. Скасування повертає його туди, де він був на цій сцені.
async function moveHeroesHere(view: GameSessionView, heroes: GroupMove[], refresh: () => void) {
  const sceneId = view.viewedSceneId;
  if (sceneId === null) return;
  const before = heroes.map(({ id }) => ({ id, at: view.members.find((member) => member.heroId === id)?.token ?? null }));
  const move = async (moves: GroupMove[]) => {
    const result = await moveMapTokensAction(view.id, sceneId, { heroes: moves, creatures: [] }).catch(() => null);
    if (!result?.ok) toast.error(result?.error ?? "Немає звʼязку — героїв не перенесено");
    refresh();
    return Boolean(result?.ok);
  };
  if (!(await move(heroes))) return;
  pushUndoStep(sceneId, { undo: () => move(before), redo: () => move(heroes) });
}

/// Копії створює сервер (номер, хіти) на сцені, відкритій зараз, — так істота переходить на іншу карту. Тож скасування прибирає ті істоти, які він повернув, — одним кроком.
async function pasteCreatures(view: GameSessionView, creatures: { id: number; at: TokenPosition | null }[], step: number, refresh: () => void) {
  const sceneId = view.viewedSceneId;
  if (sceneId === null) return;
  const duplicateAll = async () => {
    const results = await Promise.all(creatures.map(({ id, at }) => duplicateMapCreatureAction(view.id, id, step, sceneId, at).catch(() => ({ ok: false as const, error: "Немає звʼязку — копію не додано" }))));
    const failed = results.find((result) => !result.ok);
    if (failed && !failed.ok) toast.error(failed.error);
    refresh();
    return results.flatMap((result) => (result.ok ? [result.value.id] : []));
  };
  let copyIds = await duplicateAll();
  if (!copyIds.length) return;
  pushUndoStep(sceneId, {
    undo: async () => {
      await Promise.all(copyIds.map((id) => removeMapCreaturesAction(view.id, id)));
      refresh();
    },
    redo: async () => {
      copyIds = await duplicateAll();
    },
  });
}
