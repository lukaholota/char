"use client";

import type { TokenLightTarget } from "./use-map-lights";
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from "react";
import { Flame } from "lucide-react";
import { useLiveTokenDrags } from "@/lib/components/game/live-token-drags";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { THUMBNAIL_PX } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import { findTokenArrowStep, snapToGrid, type MapFrame } from "@/rules/game-grid";
import { isOnMap, OFF_MAP_REACH, type TokenPosition } from "@/rules/game-map";
import type { TokenConditions } from "@/rules/token-conditions";
import type { TokenTransform } from "@/rules/token-transform";
import type { TokenRef } from "./use-token-conditions";
import type { MapGroup } from "./use-map-group";
import type { MapFloors } from "./use-map-floors";
import type { TokenElevations } from "./TokenElevation";
import type { TokenShadow } from "@/rules/token-shadow";
import type { ShadowScene } from "@/rules/object-shadow";
import { SMALLEST_SCALE_WITH_NAMES, TOKEN_SIZE_PX } from "./use-token-scale";

const SMALLEST_TOKEN_ON_SCREEN_PX = 28;
const SMALLEST_TOKEN_WITH_NAMES_PX = 24;
export const COUNTER_ZOOM = "scale(calc(1 / var(--map-zoom, 1)))";

/// cellPx — ширина клітинки на незбільшеній мапі; без сітки токен тримає сталий розмір на екрані за будь-якого масштабу.
export type TokenLayout = {
  hasLight?: (target: TokenLightTarget) => boolean;
  cellPx: number | null;
  boardPx: number | null;
  elevations: TokenElevations;
  shadowScene?: ShadowScene | null;
  scale: number;
  zoom: number;
  frame: MapFrame | null;
  isSnappedToGrid: boolean;
  isHidden: (position: TokenPosition, cells: number) => boolean;
  revealClassName?: string;
  isHighlighted: (position: TokenPosition, cells: number) => boolean;
  isCutoutOutlined: boolean;
  findFreeSpot: () => TokenPosition;
  floors: MapFloors;
};
/// Токен з іншого поверху майстер бачить блідим, щоб не загубити; гравцям видно лише блідих героїв.
export const OFF_FLOOR_CLASS = "opacity-40";

export type TokenOnBoard = { screenPx: number; labelWidth: number; isHighlighted: boolean; isOutlined: boolean; rotation: number; shadow?: TokenShadow | null };
export type TokenDrag = { key: string; from: TokenPosition | null; to: TokenPosition | null; at: TokenPosition | null; cells: number; ghostPx: number; isBlocked?: boolean };

/// Зі службовою клавішею стрілки лишаються браузеру: ⌘ чи Alt зі стрілкою — це «назад».
export function findArrowKeyStep(event: KeyboardEvent, frame: MapFrame | null, isTurned: boolean) {
  return event.altKey || event.ctrlKey || event.metaKey ? null : findTokenArrowStep(event.key, frame, isTurned);
}

/// Перетягування гасить фокус від миші, а без фокуса стрілки не мають кого рухати.
/// Під час вибору цілей фокус не беремо: Enter має кидати, а не перемикати токен.
export function focusOnMousePress<T extends { onPointerDown: (event: PointerEvent<Element>) => void }>(binding: T): T {
  return {
    ...binding,
    onPointerDown: (event: PointerEvent<Element>) => {
      binding.onPointerDown(event);
      const isMousePress = event.pointerType === "mouse" && event.button === 0 && !useMapTargetingStore.getState().targeting;
      if (isMousePress && event.currentTarget instanceof HTMLElement) event.currentTarget.focus({ preventScroll: true });
    },
  };
}

export type TokenGroupBinding = Pick<MapGroup, "isGrouped" | "moveWith" | "findMembers" | "withGrab">;
export type GroupTokenLook = { token: TokenRef; conditions: TokenConditions; transform: TokenTransform; showTransform: (transform: TokenTransform) => void; sendTransform: (transform: TokenTransform) => void };
export type PlacedToken = { key: string; name: string; position: TokenPosition; cells: number; size: string; screenPx: number; elevationFeet: number; creatureId?: number; persId?: number };

/// Найменший розмір на екрані теж ділиться, інакше на дрібній мапі маленька істота зрівнялася б із середньою.
const findSmallestTokenPx = (cells: number) => SMALLEST_TOKEN_ON_SCREEN_PX * Math.min(1, cells);

export function findBoardTokenSize(layout: TokenLayout, cells: number, sizeScale: number): string {
  if (layout.cellPx) return `max(calc(${(layout.cellPx * cells).toFixed(2)}px * var(--map-zoom, 1)), ${findSmallestTokenPx(cells)}px)`;
  return `${Math.round(TOKEN_SIZE_PX * layout.scale * sizeScale)}px`;
}

export function findGhostTokenSize(layout: TokenLayout, cells: number, sizeScale: number): number {
  if (layout.cellPx) return Math.round(Math.max(findSmallestTokenPx(cells), layout.cellPx * cells * layout.zoom));
  return Math.round(TOKEN_SIZE_PX * layout.scale * sizeScale);
}

export const buildTokenSizeStyle = (size: string | number): CSSProperties => ({ width: size, height: size, "--token-size": typeof size === "number" ? `${size}px` : size }) as CSSProperties;

/// Мініатюра має THUMBNAIL_PX фізичних пікселів; більший токен на екрані з нею розмився б.
export const isAboveThumbnail = (screenPx: number) => screenPx * (typeof window === "undefined" ? 1 : window.devicePixelRatio) > THUMBNAIL_PX;

export function findLabelWidth(layout: TokenLayout, sizeScale: number): number {
  return layout.cellPx ? TOKEN_SIZE_PX : Math.round(TOKEN_SIZE_PX * layout.scale * sizeScale);
}

/// На сітці імʼя має сенс під токеном, видимим на екрані: велика істота підписана й на дрібній клітинці.
export function hasTokenNames(layout: TokenLayout, cells = 1): boolean {
  return layout.cellPx ? layout.cellPx * cells * layout.zoom >= SMALLEST_TOKEN_WITH_NAMES_PX : layout.scale >= SMALLEST_SCALE_WITH_NAMES;
}

/// Велика істота стає кутами на перетини ліній, середня — у центр клітинки. У чорному полі сітки немає.
export function snapTokenPosition(position: TokenPosition, layout: TokenLayout, cells: number): TokenPosition {
  return layout.frame && layout.isSnappedToGrid && isOnMap(position) ? snapToGrid(position, layout.frame, Math.max(1, Math.round(cells))) : position;
}

/// Поки інструмент мапи забирає дотики собі, токени для них прозорі, тож вибраний дотиком токен шукаємо за рамкою кнопки.
const SMALLEST_TAP_AREA_PX = 24;
type ScreenPoint = { clientX: number; clientY: number };
const isPointInRect = (point: ScreenPoint, rect: DOMRect) => point.clientX >= rect.left && point.clientX <= rect.right && point.clientY >= rect.top && point.clientY <= rect.bottom;

function isPointOnToken(point: ScreenPoint, rect: DOMRect): boolean {
  const reach = Math.max(SMALLEST_TAP_AREA_PX, rect.width) / 2;
  return Math.abs(point.clientX - (rect.left + rect.right) / 2) <= reach && Math.abs(point.clientY - (rect.top + rect.bottom) / 2) <= reach;
}

export function findTappedTokenKey(board: HTMLElement | null, point: ScreenPoint): string | null {
  const buttons = [...(board?.querySelectorAll<HTMLElement>("[data-token-tap]") ?? [])];
  return buttons.findLast((button) => isPointOnToken(point, button.getBoundingClientRect()))?.dataset.tokenTap ?? null;
}

/// Обʼєкт ширший за пів мапи (план поверху, підлога) не ловить дотик — інакше будь-який дотик до мапи відкривав би обʼєкти.
export function findTappedObjectId(board: HTMLElement | null, point: ScreenPoint): number | null {
  if (!board) return null;
  const boardWidth = board.getBoundingClientRect().width;
  const objects = [...board.querySelectorAll<HTMLElement>("[data-object-tap]")].map((element) => ({ id: Number(element.dataset.objectTap), rect: element.getBoundingClientRect() }));
  return objects.findLast(({ rect }) => rect.width <= boardWidth / 2 && isPointInRect(point, rect))?.id ?? null;
}

/// size — розмір на екрані: слот знімає масштаб мапи навколо центру обличчя, тож рамки, бейджі й підписи не роздуваються.
/// Центр обличчя стоїть точно в позиції; імʼя і стани висять нижче й не зсувають його.
/// Учасник групи, поки тягнуть іншого, зсувається на крок із --group-dx/--group-dy, які ставить контейнер токенів.
/// motion — чужий хід доїжджає, а не стрибає: живі кадри лінійно й трохи довше за проміжок між ними, тож зливаються в один рух; свій хід миттєвий.
/// Живу позицію читає сам слот, тож кадр чужого перетягування перемальовує один токен, а не мапу з оглядом героїв.
type SlotMotion = { liveKey: string; isMovedLocally: boolean };

export function MapTokenSlot({ position: landed, size, isGroupFollower = false, motion, className, hasLight, zIndex, elevation, children }: { hasLight?: boolean; zIndex?: number; elevation?: string | null; position: TokenPosition; size: string; isGroupFollower?: boolean; motion?: SlotMotion; className?: string; children: ReactNode }) {
  const live = useLiveTokenDrags((drags) => (motion && !motion.isMovedLocally ? drags[motion.liveKey] : undefined));
  const position = live ?? landed;
  const isGliding = Boolean(motion) && !motion?.isMovedLocally && !isGroupFollower;
  const style: CSSProperties = {
    zIndex,
    left: isGroupFollower ? `clamp(${-OFF_MAP_REACH * 100}%, calc((${position.x} + var(--group-dx, 0)) * 100%), ${(1 + OFF_MAP_REACH) * 100}%)` : `${position.x * 100}%`,
    top: isGroupFollower ? `clamp(${-OFF_MAP_REACH * 100}%, calc((${position.y} + var(--group-dy, 0)) * 100%), ${(1 + OFF_MAP_REACH) * 100}%)` : `${position.y * 100}%`,
    transform: `translate(-50%, calc(${size} / -2)) ${COUNTER_ZOOM}`,
    transformOrigin: `50% calc(${size} / 2)`,
    ...(isGliding ? { transitionProperty: "left, top", transitionDuration: `${live ? LIVE_GLIDE_MS : MOVE_GLIDE_MS}ms`, transitionTimingFunction: live ? "linear" : "ease-out" } : {}),
  };
  return (
    <div className={cn("pointer-events-auto absolute", isGliding && "motion-reduce:!transition-none", className)} style={style}>
      {children}
      {hasLight ? <span role="img" aria-label="Несе джерело світла" className="pointer-events-none absolute -right-1 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full border border-amber-300/70 bg-amber-950 text-amber-200"><Flame aria-hidden className="size-3.5 fill-amber-400/50" /></span> : null}
      {elevation ? <span role="img" aria-label={`Висота ${elevation}`} style={{ left: `calc(50% + ${size} * 0.3)`, top: `calc(${size} * 0.12)` }} className="pointer-events-none absolute -translate-y-1/2 rounded-full bg-slate-950 px-1.5 text-xs leading-5 tabular-nums text-slate-100 ring-1 ring-white/40">{elevation}</span> : null}
    </div>
  );
}

const LIVE_GLIDE_MS = 120;
const MOVE_GLIDE_MS = 400;

export const HIGHLIGHT_RING_CLASS = "outline outline-2 outline-offset-2 outline-amber-300";
