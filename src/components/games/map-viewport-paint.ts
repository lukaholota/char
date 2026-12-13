type MapDimensions = { width: number; height: number };
type MapOffset = { x: number; y: number };

export function findVisibleMapRect(board: MapDimensions, viewport: MapDimensions, offset: MapOffset, zoom: number) {
  const x = Math.min(board.width, Math.max(0, -offset.x / zoom));
  const y = Math.min(board.height, Math.max(0, -offset.y / zoom));
  const right = Math.max(x, Math.min(board.width, (viewport.width - offset.x) / zoom));
  const bottom = Math.max(y, Math.min(board.height, (viewport.height - offset.y) / zoom));
  return { x, y, width: right - x, height: bottom - y };
}

export function updateMapViewportPaint(board: HTMLDivElement, viewport: HTMLDivElement, zoom: number, shift: MapOffset) {
  if (!board.querySelector('[data-darkvision], [data-map-terrain], [data-map-raster="seen"]')) return;
  const width = board.offsetWidth;
  const height = board.offsetHeight;
  if (!width || !height) return;

  const rect = findVisibleMapRect({ width, height }, { width: viewport.clientWidth, height: viewport.clientHeight }, { x: board.offsetLeft + shift.x, y: board.offsetTop + shift.y }, zoom);
  const style = board.style;
  style.setProperty("--map-paint-left", `${rect.x / width * 100}%`);
  style.setProperty("--map-paint-top", `${rect.y / height * 100}%`);
  style.setProperty("--map-paint-width", `${rect.width / width * 100}%`);
  style.setProperty("--map-paint-height", `${rect.height / height * 100}%`);
  style.setProperty("--map-paint-mask-size", `${width}px ${height}px`);
  style.setProperty("--map-paint-mask-position", `${-rect.x}px ${-rect.y}px`);
}

export const MAP_VIEW_CHANGE_EVENT = "mapviewchange";

export type MapSharpPart = { left: number; top: number; width: number; height: number; pixelWidth: number; pixelHeight: number };

/// Видима ділянка в частках мапи й у пікселях екрана, але не густіше за саму картинку.
export function findSharpMapPart(board: HTMLElement, imageWidth: number, pixelRatio: number): MapSharpPart | null {
  const readShare = (name: string) => Number.parseFloat(board.style.getPropertyValue(name)) / 100;
  const [left, top, width, height] = ["--map-paint-left", "--map-paint-top", "--map-paint-width", "--map-paint-height"].map(readShare);
  if (!board.offsetWidth || !(width > 0) || !(height > 0)) return null;
  const zoom = Number(board.style.getPropertyValue("--map-zoom")) || 1;
  const density = Math.min(zoom * pixelRatio, imageWidth / board.offsetWidth);
  return { left, top, width, height, pixelWidth: Math.max(1, Math.round(width * board.offsetWidth * density)), pixelHeight: Math.max(1, Math.round(height * board.offsetHeight * density)) };
}
