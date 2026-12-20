"use client";

import { useEffect, useId, useRef, useState, type PointerEvent } from "react";
import { Reorder, useDragControls, useReducedMotion } from "framer-motion";
import { GripVertical } from "lucide-react";
import type { Swiper } from "swiper";
import type { CharacterFeatureItem } from "@/lib/actions/pers";
import { moveInStoredOrder, sortByStoredOrder } from "@/rules/feature-order";
import { getFeatureDisplayName } from "@/lib/utils/features";

export function FeatureOrderList({ items, title, onCommit }: {
  items: readonly CharacterFeatureItem[];
  title: string;
  onCommit: (keys: string[]) => void;
}) {
  const instructionsId = useId();
  const [draft, setDraft] = useState<string[] | null>(null);
  const draftRef = useRef<string[] | null>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const orderedItems = draft ? sortByStoredOrder(items, draft) : items;
  const keys = orderedItems.map(({ key }) => key);
  const originalKeys = items.map(({ key }) => key);

  const updateDraft = (next: string[]) => {
    draftRef.current = next;
    setDraft(next);
  };

  const commit = (next: string[], key: string) => {
    if (next.length !== originalKeys.length || next.every((value, index) => value === originalKeys[index])) return;
    onCommit(next);
    const item = items.find((entry) => entry.key === key);
    if (item) setAnnouncement(`${getFeatureDisplayName(item.name, item.source)}: позиція ${next.indexOf(key) + 1} з ${next.length}`);
  };

  const finishDrag = (key: string, cancelled: boolean) => {
    const next = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    setDraggedKey(null);
    if (!cancelled && next) commit(next, key);
  };

  return (
    <>
      <p id={instructionsId} className="sr-only">Перетягніть за ручку або натискайте стрілки вгору й униз, щоб змінити позицію.</p>
      <Reorder.Group as="ul" axis="y" values={keys} onReorder={updateDraft} className="flex flex-col gap-2" aria-label={title}>
        {orderedItems.map((item) => (
          <FeatureOrderItem
            key={item.key}
            item={item}
            canMove={keys.length > 1}
            isDragging={draggedKey === item.key}
            instructionsId={instructionsId}
            onDragStart={() => {
              updateDraft(keys);
              setDraggedKey(item.key);
            }}
            onDragFinish={(cancelled) => finishDrag(item.key, cancelled)}
            onKeyboardMove={(step) => {
              const index = keys.indexOf(item.key);
              if (draggedKey || index + step < 0 || index + step >= keys.length) return;
              commit(moveInStoredOrder([], keys, item.key, step), item.key);
            }}
          />
        ))}
      </Reorder.Group>
      <p className="sr-only" role="status">{announcement}</p>
    </>
  );
}

function FeatureOrderItem({ item, canMove, isDragging, instructionsId, onDragStart, onDragFinish, onKeyboardMove }: {
  item: CharacterFeatureItem;
  canMove: boolean;
  isDragging: boolean;
  instructionsId: string;
  onDragStart: () => void;
  onDragFinish: (cancelled: boolean) => void;
  onKeyboardMove: (step: -1 | 1) => void;
}) {
  const controls = useDragControls();
  const reducedMotion = useReducedMotion();
  const releaseRef = useRef<(() => void) | null>(null);
  const name = getFeatureDisplayName(item.name, item.source);

  useEffect(() => () => releaseRef.current?.(), []);

  const startDrag = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    releaseRef.current?.();
    const pointerId = event.pointerId;
    const swiper = event.currentTarget.closest<HTMLElement & { swiper?: Swiper }>(".swiper")?.swiper;
    const previousTouchMove = swiper?.allowTouchMove;
    const previousTouchMoveParam = swiper?.params.allowTouchMove;
    const lock = () => {
      if (!swiper) return;
      swiper.allowTouchMove = false;
      swiper.params.allowTouchMove = false;
    };
    lock();
    const release = () => {
      if (swiper && previousTouchMove !== undefined) swiper.allowTouchMove = previousTouchMove;
      if (swiper && previousTouchMoveParam !== undefined) swiper.params.allowTouchMove = previousTouchMoveParam;
      window.removeEventListener("pointermove", handleMove, true);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      window.removeEventListener("blur", handleBlur);
      releaseRef.current = null;
    };
    const handleMove = (move: globalThis.PointerEvent) => {
      if (move.pointerId === pointerId) lock();
    };
    const handleEnd = (end: globalThis.PointerEvent) => {
      if (end.pointerId === pointerId) release();
    };
    const handleBlur = () => {
      controls.cancel();
      release();
      onDragFinish(true);
    };
    releaseRef.current = release;
    window.addEventListener("pointermove", handleMove, true);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    window.addEventListener("blur", handleBlur);
    controls.start(event);
  };

  return (
    <Reorder.Item
      as="li"
      value={item.key}
      drag={canMove ? "y" : false}
      dragListener={false}
      dragControls={controls}
      dragMomentum={false}
      dragElastic={0}
      layout="position"
      transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 550, damping: 40, mass: 0.7 }}
      whileDrag={{ scale: reducedMotion ? 1 : 1.015 }}
      onDragStart={onDragStart}
      onDragEnd={(event) => onDragFinish(event.type === "pointercancel")}
      className={`relative flex min-h-11 items-center gap-2 rounded-lg border px-3 py-1 ${isDragging ? "border-arcane-300/70 bg-slate-900 shadow-xl shadow-black/40" : "border-white/10 bg-slate-900/65"}`}
    >
      <span className="min-w-0 flex-1 break-words text-sm font-semibold text-slate-100">{name}</span>
      {canMove && (
        <button
          type="button"
          aria-label={`Змінити порядок: ${name}`}
          aria-describedby={instructionsId}
          className="flex h-10 w-10 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-slate-400 hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          onPointerDown={startDrag}
          onKeyDown={(event) => {
            if (event.key === "ArrowUp" || event.key === "ArrowDown") {
              event.preventDefault();
              onKeyboardMove(event.key === "ArrowUp" ? -1 : 1);
            } else if (event.key === "Escape" && isDragging) {
              event.preventDefault();
              controls.cancel();
              releaseRef.current?.();
              onDragFinish(true);
            }
          }}
        >
          <GripVertical aria-hidden className="h-5 w-5" />
        </button>
      )}
    </Reorder.Item>
  );
}
