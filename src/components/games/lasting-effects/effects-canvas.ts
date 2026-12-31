import type { SceneDrawingView } from "@/rules/game-drawings";
import { MAP_VIEW_WIDTH } from "@/rules/game-grid";
import type { LastingEffectKind } from "@/rules/lasting-effects";
import { MAP_VIEW_CHANGE_EVENT } from "../map-viewport-paint";
import { prepareEffect, type PaintEffect, type PreparedEffect } from "./effect-look";
import { paintFire, putOutFire } from "./paint-fire";
import { paintLightning } from "./paint-lightning";

/// Новий вид ефекту — назва в `lasting-effects.ts` і його функція малювання тут.
const PAINTERS: Record<LastingEffectKind, PaintEffect> = { fire: paintFire, lightning: paintLightning };

const FRAME_MS = 1000 / 16;
/// Поки мапу рухають, готове полотно їде й масштабується разом із нею, тож перемальовуємо рідше.
const MOVING_FRAME_MS = 110;
/// Пауза кінчається посеред кадру екрана: ціле віднімання малювало б 20 разів на секунду замість 16.
const HALF_SCREEN_FRAME_MS = 1000 / 120;
const STILL_MS = 1700;
const MOST_PIXELS = 1_800_000;
const SHARPEST = 2;
const SIZE_STEP = 64;
/// Стільки ефектів малюємо на повну; далі вони ділять ту саму роботу й памʼять, тож усі вогні разом не важать понад 16 МБ.
const FULL_DETAIL_EFFECTS = 16;

type Rect = { left: number; top: number; right: number; bottom: number };
type DrawnEffect = { drawing: SceneDrawingView; prepared: PreparedEffect; box: Rect; aspect: number };

const overlap = (first: Rect, second: Rect): Rect => ({ left: Math.max(first.left, second.left), top: Math.max(first.top, second.top), right: Math.min(first.right, second.right), bottom: Math.min(first.bottom, second.bottom) });
const isEmpty = (rect: Rect) => rect.right <= rect.left || rect.bottom <= rect.top;
const join = (rects: Rect[]): Rect => ({ left: Math.min(...rects.map((rect) => rect.left)), top: Math.min(...rects.map((rect) => rect.top)), right: Math.max(...rects.map((rect) => rect.right)), bottom: Math.max(...rects.map((rect) => rect.bottom)) });

/// Дим та іскри вилітають за контур фігури, тож межі ефекту ширші за неї.
function findEffectBox({ ground: { outline, marks, band } }: PreparedEffect): Rect {
  const [xs, ys, spill] = [outline.map((point) => point.x), outline.map((point) => point.y), Math.max(band, ...marks.map((mark) => mark.size)) * 6];
  return { left: Math.min(...xs) - spill, top: Math.min(...ys) - spill, right: Math.max(...xs) + spill, bottom: Math.max(...ys) + spill };
}

/// Кожна зміна в кімнаті приносить ті самі малюнки новими обʼєктами; без звірки всі вогні гасли б і займалися наново.
export function listDrawnEffects(drawings: SceneDrawingView[], aspect: number, shown: DrawnEffect[]): DrawnEffect[] {
  return drawings.flatMap((drawing) => {
    if (!drawing.effect) return [];
    const known = shown.find((each) => each.aspect === aspect && each.drawing.id === drawing.id);
    if (known && (known.drawing === drawing || JSON.stringify(known.drawing) === JSON.stringify(drawing))) {
      known.drawing = drawing;
      return [known];
    }
    const prepared = prepareEffect(drawing, drawing.effect, aspect);
    return [{ drawing, prepared, box: findEffectBox(prepared), aspect }];
  });
}

/// Видима частина мапи в її одиницях і скільки пікселів екрана в одній такій одиниці.
function readView(board: HTMLElement, viewport: HTMLElement): { seen: Rect; unitPx: number; zoom: number } | null {
  if (!board.offsetWidth || !viewport.clientWidth) return null;
  const { a: zoom, e: shiftX, f: shiftY } = new DOMMatrix(board.style.transform);
  const unitPx = (board.offsetWidth / MAP_VIEW_WIDTH) * zoom;
  const [left, top] = [-(board.offsetLeft + shiftX) / unitPx, -(board.offsetTop + shiftY) / unitPx];
  return { seen: { left, top, right: left + viewport.clientWidth / unitPx, bottom: top + viewport.clientHeight / unitPx }, unitPx, zoom };
}

/// Мапу перекрило вікно на весь екран або її прогорнули геть.
function isOutOfSight(viewport: HTMLElement): boolean {
  const { top, bottom, left, right } = viewport.getBoundingClientRect();
  return viewport.closest('[aria-hidden="true"]') !== null || bottom <= 0 || right <= 0 || top >= window.innerHeight || left >= window.innerWidth;
}

/// Половинними кроками, щоб поява ще одного ефекту не перераховувала решту.
const findDetail = (count: number) => 1 / 2 ** Math.ceil(Math.log2(Math.max(1, count / FULL_DETAIL_EFFECTS)));

/// Одне полотно й один цикл на всі ефекти мапи. Полотно накриває лише видиме місце, де щось діється, а без видимих ефектів цикл стоїть.
export function runEffectsCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const board = canvas.closest<HTMLElement>("[data-map-board]");
  const viewport = board?.parentElement;
  if (!ctx || !board || !viewport) return null;
  const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");
  let effects: DrawnEffect[] = [];
  let mapBox: Rect | null = null;
  let [frame, pause, movedAt] = [0, 0, -Infinity];

  const placeCanvas = (area: Rect, unitPx: number, zoom: number): number => {
    const [width, height] = [(area.right - area.left) * unitPx, (area.bottom - area.top) * unitPx];
    const density = Math.min(window.devicePixelRatio || 1, SHARPEST, Math.sqrt(MOST_PIXELS / (width * height)));
    const [pixelWidth, pixelHeight] = [width, height].map((length) => Math.ceil((length * density) / SIZE_STEP) * SIZE_STEP);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const boardUnitPx = unitPx / zoom;
    Object.assign(canvas.style, { left: `${area.left * boardUnitPx}px`, top: `${area.top * boardUnitPx}px`, width: `${pixelWidth / density / zoom}px`, height: `${pixelHeight / density / zoom}px` });
    return density;
  };

  /// false — показувати нічого, цикл може спинитися до наступної зміни.
  const paint = (ms: number): boolean => {
    const view = readView(board, viewport);
    const seen = view && (mapBox ? overlap(view.seen, mapBox) : view.seen);
    const visible = seen ? effects.filter(({ box }) => !isEmpty(overlap(box, seen))) : [];
    canvas.hidden = !visible.length;
    if (!view || !seen || !visible.length) return false;
    const area = overlap(join(visible.map(({ box }) => box)), seen);
    const density = placeCanvas(area, view.unitPx, view.zoom);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scale = view.unitPx * density;
    ctx.setTransform(scale, 0, 0, scale, -area.left * scale, -area.top * scale);
    const detail = findDetail(visible.length);
    if (effects.length > FULL_DETAIL_EFFECTS) effects.filter((effect) => !visible.includes(effect)).forEach(({ prepared }) => putOutFire(prepared));
    let mayPrepare = true;
    for (const { prepared } of visible) {
      ctx.globalAlpha = prepared.alpha;
      const hasPrepared = PAINTERS[prepared.effect.kind](ctx, prepared, ms + prepared.seed * 137, detail, mayPrepare || stillness.matches);
      if (hasPrepared) mayPrepare = false;
    }
    ctx.globalAlpha = 1;
    return true;
  };

  const step = (now: number) => {
    frame = 0;
    if (stillness.matches) return void paint(STILL_MS);
    if (isOutOfSight(viewport) || paint(now)) pause = window.setTimeout(rest, (now - movedAt < MOVING_FRAME_MS ? MOVING_FRAME_MS : FRAME_MS) - HALF_SCREEN_FRAME_MS);
  };
  const wake = () => {
    if (!frame && !pause) frame = requestAnimationFrame(step);
  };
  const rest = () => {
    pause = 0;
    wake();
  };
  const followMap = () => {
    movedAt = performance.now();
    wake();
  };
  const resizing = new ResizeObserver(wake);
  resizing.observe(viewport);
  resizing.observe(board);
  board.addEventListener(MAP_VIEW_CHANGE_EVENT, followMap);
  stillness.addEventListener("change", wake);

  return {
    show: (drawings: SceneDrawingView[], aspect: number, isClipped: boolean) => {
      const next = listDrawnEffects(drawings, aspect, effects);
      if (next.length === effects.length && next.every((effect, index) => effect === effects[index]) && Boolean(mapBox) === isClipped) return;
      mapBox = isClipped ? { left: 0, top: 0, right: MAP_VIEW_WIDTH, bottom: MAP_VIEW_WIDTH / aspect } : null;
      effects = next;
      wake();
    },
    stop: () => {
      cancelAnimationFrame(frame);
      clearTimeout(pause);
      effects.forEach(({ prepared }) => putOutFire(prepared));
      resizing.disconnect();
      board.removeEventListener(MAP_VIEW_CHANGE_EVENT, followMap);
      stillness.removeEventListener("change", wake);
    },
  };
}
