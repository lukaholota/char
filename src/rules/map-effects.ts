import { DRAWING_WIDTHS, findShapeOutline, isPointOnDrawing, type DrawingStroke } from "./game-drawings";
import { isFogStroke, isPointHidden, type SceneFog } from "./game-fog";
import { MAP_VIEW_WIDTH, toViewPoint } from "./game-grid";
import { isPointInPolygon } from "./map-visibility";

type ViewPoint = { x: number; y: number };
export type EffectMark = ViewPoint & { size: number; seed: number };
export type EffectGround = { outline: ViewPoint[]; marks: EffectMark[]; isStrip: boolean; band: number };

/// Смуга ефекту ширша за лінію тієї ж товщини: вогонь упоперек дороги має бути видно.
const STRIP_WIDENING = 3.5;
const MOST_MARKS = 80;
const AREA_SPACING = 0.75;

/// mulberry32: та сама фігура щоразу виглядає так само, тож ефект не стрибає між перемальовуваннями.
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

type EffectShape = Pick<DrawingStroke, "shape" | "points" | "width" | "widthScale" | "rotation" | "isFilled">;

export function buildEffectGround(drawing: EffectShape, aspect: number, seed: number): EffectGround {
  const outline = turnOutline(findShapeOutline(drawing, aspect).map((point) => toViewPoint(point, aspect)), drawing.rotation);
  const random = createRandom(seed);
  const isStrip = !drawing.isFilled;
  const band = DRAWING_WIDTHS[drawing.width] * MAP_VIEW_WIDTH * STRIP_WIDENING;
  return { outline, isStrip, band, marks: isStrip ? scatterAlong(outline, band, random) : scatterInside(outline, band, random) };
}

function findBox(points: ViewPoint[]) {
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

/// Повертаємо саму фігуру, а не полотно: полумʼя й дим на поверненій лінії так само тягнуться за вітром.
function turnOutline(outline: ViewPoint[], rotation: number): ViewPoint[] {
  if (!rotation) return outline;
  const { left, top, width, height } = findBox(outline);
  const [middleX, middleY, angle] = [left + width / 2, top + height / 2, (rotation * Math.PI) / 180];
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return outline.map(({ x, y }) => ({ x: middleX + (x - middleX) * cos - (y - middleY) * sin, y: middleY + (x - middleX) * sin + (y - middleY) * cos }));
}

/// Точки ламаної через рівний крок, кожна з напрямком поперек неї.
export function walkPolyline(points: ViewPoint[], step: number): Array<ViewPoint & { across: ViewPoint }> {
  const walked: Array<ViewPoint & { across: ViewPoint }> = [];
  let carried = 0;
  for (let index = 1; index < points.length; index += 1) {
    const [from, to] = [points[index - 1], points[index]];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    if (!length) continue;
    const across = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
    for (let at = carried; at < length; at += step) walked.push({ x: from.x + ((to.x - from.x) * at) / length, y: from.y + ((to.y - from.y) * at) / length, across });
    carried = (((carried - length) % step) + step) % step;
  }
  const last = points.at(-1);
  if (last) walked.push({ ...last, across: walked.at(-1)?.across ?? { x: 0, y: 1 } });
  return walked;
}

function measurePolyline(points: ViewPoint[]): number {
  return points.reduce((sum, point, index) => (index ? sum + Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) : 0), 0);
}

function scatterAlong(points: ViewPoint[], band: number, random: () => number): EffectMark[] {
  const step = Math.max(band * 0.55, measurePolyline(points) / MOST_MARKS);
  return walkPolyline(points, step).map(({ x, y, across }) => {
    const aside = (random() - 0.5) * band * 0.5;
    return { x: x + across.x * aside, y: y + across.y * aside, size: band * (0.75 + random() * 0.5), seed: Math.floor(random() * 1e9) };
  });
}

function scatterInside(outline: ViewPoint[], band: number, random: () => number): EffectMark[] {
  const { left, top, width, height } = findBox(outline);
  const spacing = Math.max(band * AREA_SPACING, Math.sqrt((width * height) / MOST_MARKS));
  const marks: EffectMark[] = [];
  for (let row = 0.5; row * spacing < height; row += 1) {
    for (let column = 0.5; column * spacing < width; column += 1) {
      const spot = { x: left + (column + (random() - 0.5) * 0.7) * spacing, y: top + (row + (random() - 0.5) * 0.7) * spacing };
      const mark = { ...spot, size: spacing * (0.8 + random() * 0.45), seed: Math.floor(random() * 1e9) };
      if (isPointInPolygon(spot, outline)) marks.push(mark);
    }
  }
  return marks.length ? marks : [{ x: left + width / 2, y: top + height / 2, size: Math.max(band * AREA_SPACING, Math.min(width, height)), seed: Math.floor(random() * 1e9) }];
}

/// Гравцю не віддаємо ефект, від якого він не бачить нічого: з відповіді сервера було б видно, що там горить.
/// shortcut: сервер не знає пропорцій мапи, тож край відкритого пензлем місця рахуємо як для квадратної; якщо ефект зникатиме біля такого краю — зберігати пропорції сцени.
export function dropFoggedEffects<T extends DrawingStroke>(drawings: T[], fog: SceneFog | null): T[] {
  if (!fog || !drawings.some((drawing) => drawing.effect)) return drawings;
  const openSpots = fog.areas.filter((area) => area.isRevealed).flatMap((area) => (isFogStroke(area) ? area.points : [{ x: area.x + area.width / 2, y: area.y + area.height / 2 }]));
  const isSeen = (drawing: T) => {
    const { outline, marks } = buildEffectGround(drawing, 1, 0);
    const spots = [...outline, ...marks].map(({ x, y }) => ({ x: x / MAP_VIEW_WIDTH, y: y / MAP_VIEW_WIDTH }));
    return [...spots, ...openSpots.filter((spot) => isPointOnDrawing(spot, drawing, 1))].some((spot) => !isPointHidden(spot, fog, 1));
  };
  return drawings.filter((drawing) => !drawing.effect || isSeen(drawing));
}
