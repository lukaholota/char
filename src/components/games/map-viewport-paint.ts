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
  if (!board.querySelector("[data-darkvision]")) return;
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
