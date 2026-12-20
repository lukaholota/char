import { findTokenPositionInRect } from "@/rules/game-map";

/// Ширину міряє контейнер мапи, а не екран: та сама розкладка працює в кімнаті, на весь екран і в повернутому діалозі.
/// Інструменти й масштаб лежать на правому краї мапи. Панель інструмента на компʼютері відкривається в бічній колонці кімнати;
/// де її нема — вузько під мапою, широко праворуч від неї. Стрічка бою — над мапою. Порожня доріжка не забирає місця в мапи.
export const MAP_BOARD_LAYOUT = {
  root: "grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] [@container(min-width:40rem)]:grid-cols-[minmax(0,1fr)_auto] [@container(min-width:40rem)]:grid-rows-[auto_minmax(0,1fr)]",
  stage: "relative row-start-2 min-h-0 min-w-0 [@container(min-width:40rem)]:col-start-1 [@container(min-width:40rem)]:m-2",
  side: "contents [@container(min-width:40rem)]:col-start-2 [@container(min-width:40rem)]:row-start-1 [@container(min-width:40rem)]:row-span-2 [@container(min-width:40rem)]:flex [@container(min-width:40rem)]:min-h-0 [@container(min-width:40rem)]:w-[17.5rem] [@container(min-width:40rem)]:flex-col [@container(min-width:40rem)]:gap-2 [@container(min-width:40rem)]:overflow-y-auto [@container(min-width:40rem)]:overscroll-contain [@container(min-width:40rem)]:py-2 [@container(min-width:40rem)]:pr-2",
  combat: "row-start-1 min-w-0 px-2 pt-2 empty:hidden [@container(min-width:40rem)]:col-start-1",
  panel: "row-start-3 max-h-[38dvh] overflow-y-auto overscroll-contain p-2 [@container(min-width:40rem)]:max-h-none [@container(min-width:40rem)]:overflow-visible [@container(min-width:40rem)]:p-0",
};

type Point = { clientX: number; clientY: number };
const isInsideRect = (point: Point, rect: DOMRect) => point.clientX >= rect.left && point.clientX <= rect.right && point.clientY >= rect.top && point.clientY <= rect.bottom;

export function findMapDropPosition(point: Point, board: HTMLElement | null, viewport: HTMLElement | null, tray: HTMLElement | null, isTurned: () => boolean, reach: number) {
  const viewportRect = viewport?.getBoundingClientRect();
  const rect = board?.getBoundingClientRect();
  if (!rect || (viewportRect && !isInsideRect(point, viewportRect))) return null;
  const trayRect = tray?.getBoundingClientRect();
  if (trayRect && isInsideRect(point, trayRect)) return null;
  return findTokenPositionInRect(point, rect, isTurned(), reach);
}
