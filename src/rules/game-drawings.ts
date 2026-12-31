import { MAP_VIEW_WIDTH, toViewPoint } from "./game-grid";
import { OFF_MAP_REACH, type TokenPosition } from "./game-map";
import { addRotation, turnAroundPivot, type GroupTurn } from "./map-group";
import { isRotation, isSortOrder } from "./game-objects";
import { parseHexColor } from "./map-colors";
import { buildRectOutline, fromStoredPoints, isPointNearStroke, isSamePoint, parseStrokePoints, roundShare, toStoredPoints } from "./map-strokes";
import { isPointInPolygon } from "./map-visibility";
import { STRETCH_RANGE, type StretchAxis } from "./token-transform";

/// Нові лінії мають колір #rrggbb зі спектру; назви — від ліній, намальованих до 22.11.
export const LEGACY_DRAWING_COLORS: Record<string, string> = {
  red: "#f87171", orange: "#fb923c", amber: "#fcd34d", emerald: "#34d399", teal: "#5eead4", sky: "#38bdf8",
  blue: "#3b82f6", violet: "#a78bfa", pink: "#f472b6", stone: "#a8a29e", white: "#ffffff", black: "#000000",
};
export const findDrawingHex = (color: string) => LEGACY_DRAWING_COLORS[color] ?? color;
/// Товщина — частка ширини мапи, як і в пензля туману: лінія не тоншає, коли мапу віддаляють.
export const DRAWING_WIDTHS = { fine: 0.0025, thin: 0.004, medium: 0.007, bold: 0.011, heavy: 0.018 } as const;
export type DrawingWidth = keyof typeof DRAWING_WIDTHS;

/// Крок між точками лінії не дрібніший за тонку (інакше тонка лінія швидко впреться в ліміт точок) і не крупніший за товсту.
export const findDrawingPointGap = (width: DrawingWidth) => Math.min(DRAWING_WIDTHS.bold, Math.max(DRAWING_WIDTHS.thin, DRAWING_WIDTHS[width]));
/// line — від руки, rect — два протилежні кути, circle — центр і точка на колі, polygon — вершини ламаної,
/// text — лівий верхній кут і точка під ним на висоту рядка: так рух і зміна розміру однакові для всіх фігур.
export const DRAWING_SHAPES = ["line", "rect", "circle", "polygon", "text"] as const;
export type DrawingShape = (typeof DRAWING_SHAPES)[number];
export const DRAWING_FONTS = ["plain", "antique", "hand", "ornate"] as const;
export type DrawingFont = (typeof DRAWING_FONTS)[number];
export const TEXT_EFFECTS = ["none", "outline", "shadow", "glow"] as const;
export type TextEffect = (typeof TEXT_EFFECTS)[number];
/// Розмір — тисячні частки ширини мапи: у тексту це висота рядка, у решти — більша сторона рамки.
export const DRAWING_TEXT_SIZE = { min: 10, max: 200, step: 5, initial: 40 } as const;
export const DRAWING_SIZE_RANGE = { min: 5, max: 1000 } as const;
export type DrawingLabel = { text: string; font: DrawingFont; effect: TextEffect };
/// Ефект фігури лежить у колонці text: у самого тексту вона зайнята написом, тож ефектом він не буває.
export const MAP_EFFECTS = ["fire", "lightning", "fog", "ice", "acid", "darkness", "glow"] as const;
export type MapEffect = (typeof MAP_EFFECTS)[number];
/// isHidden — нотатка лише для майстра; widthScale — розтяг кола в еліпс і тексту вшир, решта фігур розтягується самими точками.
export type DrawingStroke = { shape: DrawingShape; isFilled: boolean; fillOpacity: number; color: string; width: DrawingWidth; points: TokenPosition[]; label: DrawingLabel | null; rotation: number; sortOrder: number; isHidden: boolean; widthScale: number; effect?: MapEffect | null };
export type SceneDrawingView = DrawingStroke & { id: number; userId: number };
export type DrawingEdit = { id: number; stroke: DrawingStroke };

/// perSave дорівнює perScene: скасоване «Стерти все» повертає всі лінії одним запитом.
export const DRAWING_LIMITS = { perScene: 300, perSave: 300, eraserReach: 0.015, polygonPoints: 40, textLength: 200, textLines: 6 } as const;
export const SOLID_FILL = 1;
export const SEE_THROUGH_FILL = 0.4;
const TEXT_CHAR_WIDTH = 0.6;
const TEXT_LINE_HEIGHT = 1.2;

const parseDrawingColor = (value: unknown) => (typeof value === "string" && Object.hasOwn(LEGACY_DRAWING_COLORS, value) ? value : parseHexColor(value));
const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T => list.includes(value as T);
const parseFillOpacity = (value: unknown) => (typeof value === "number" && value >= 0.1 && value <= 1 ? Math.round(value * 100) / 100 : null);
const isDrawingWidth = (value: unknown): value is DrawingWidth => typeof value === "string" && Object.hasOwn(DRAWING_WIDTHS, value);
const isWidthScale = (value: unknown): value is number => typeof value === "number" && value >= STRETCH_RANGE.min && value <= STRETCH_RANGE.max;
const hasWidthScale = (shape: DrawingShape) => shape === "circle" || shape === "text";

function hasShapePoints(shape: DrawingShape, points: TokenPosition[]): boolean {
  if (shape === "line") return true;
  if (shape === "polygon") return points.length >= 3 && points.length <= DRAWING_LIMITS.polygonPoints;
  if (shape === "text") return points.length === 2 && points[1].y > points[0].y;
  if (points.length !== 2) return false;
  const [from, to] = points;
  return shape === "circle" ? !isSamePoint(from, to) : from.x !== to.x && from.y !== to.y;
}

function parseDrawingLabel(raw: unknown): DrawingLabel | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { text, font, effect } = raw as Record<string, unknown>;
  if (typeof text !== "string" || !isOneOf(DRAWING_FONTS, font) || !isOneOf(TEXT_EFFECTS, effect)) return null;
  const trimmed = text.replace(/\r\n?/g, "\n").trim();
  if (!trimmed || trimmed.length > DRAWING_LIMITS.textLength || trimmed.split("\n").length > DRAWING_LIMITS.textLines) return null;
  return { text: trimmed, font, effect };
}

export function parseDrawingStroke(raw: unknown): DrawingStroke | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { shape = "line", isFilled = false, fillOpacity = SOLID_FILL, color, width, points, label = null, rotation = 0, sortOrder = 0, isHidden = false, widthScale = 1, effect = null } = raw as Record<string, unknown>;
  const [parsedColor, parsedOpacity, parsedLabel] = [parseDrawingColor(color), parseFillOpacity(fillOpacity), parseDrawingLabel(label)];
  if (!isOneOf(DRAWING_SHAPES, shape) || typeof isFilled !== "boolean" || !parsedColor || parsedOpacity === null || !isDrawingWidth(width)) return null;
  if ((shape === "text") !== (parsedLabel !== null) || !isRotation(rotation) || !isSortOrder(sortOrder)) return null;
  if (typeof isHidden !== "boolean" || !isWidthScale(widthScale)) return null;
  const parsedEffect = isOneOf(MAP_EFFECTS, effect) ? effect : null;
  if ((effect !== null && !parsedEffect) || (parsedEffect && shape === "text")) return null;
  const parsed = parseStrokePoints(points, OFF_MAP_REACH);
  if (!parsed || !hasShapePoints(shape, parsed)) return null;
  const isArea = shape !== "line" && shape !== "text";
  return { shape, isFilled: isArea && (isFilled || parsedEffect !== null), fillOpacity: parsedOpacity, color: parsedColor, width, points: parsed, label: parsedLabel, rotation, sortOrder, isHidden, widthScale: hasWidthScale(shape) ? Math.round(widthScale * 100) / 100 : 1, ...(parsedEffect ? { effect: parsedEffect } : {}) };
}

export function parseDrawingStrokes(raw: unknown): DrawingStroke[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > DRAWING_LIMITS.perSave) return null;
  const parsed = raw.map(parseDrawingStroke);
  return parsed.every((stroke) => stroke !== null) ? (parsed as DrawingStroke[]) : null;
}

export function parseDrawingEdits(raw: unknown): DrawingEdit[] | null {
  if (!Array.isArray(raw)) return null;
  const strokes = parseDrawingStrokes(raw.map((edit) => edit?.stroke));
  const ids = raw.map((edit) => edit?.id);
  if (!strokes || !ids.every((id) => Number.isInteger(id) && id > 0) || new Set(ids).size !== ids.length) return null;
  return strokes.map((stroke, index) => ({ id: ids[index], stroke }));
}

type DrawingRow = { id: number; userId: number; shape: string; isFilled: boolean; fillOpacity: number; color: string; width: string; points: unknown; text: string | null; font: string | null; textEffect: string | null; rotation: number; sortOrder: number; isHidden: boolean; widthScale: number };

export function buildDrawingView(row: DrawingRow): SceneDrawingView[] {
  const label = row.text === null || row.shape !== "text" ? null : { text: row.text, font: row.font, effect: row.textEffect };
  const effect = row.shape !== "text" && isOneOf(MAP_EFFECTS, row.text) ? row.text : null;
  const stroke = parseDrawingStroke({ shape: row.shape, isFilled: row.isFilled, fillOpacity: row.fillOpacity, color: row.color, width: row.width, points: fromStoredPoints(row.points), label, rotation: row.rotation, sortOrder: row.sortOrder, isHidden: row.isHidden, widthScale: row.widthScale, effect });
  return stroke ? [{ ...stroke, id: row.id, userId: row.userId }] : [];
}

/// Нотатка майстра й малюнок у чорному полі поза мапою гравцю не віддаються зовсім: у відповіді сервера їх немає.
export function buildDrawingViews(rows: DrawingRow[], isGm: boolean): SceneDrawingView[] {
  const views = rows.flatMap(buildDrawingView);
  return isGm ? views : views.filter((drawing) => !drawing.isHidden && isDrawingOnMap(drawing));
}

/// shortcut: сервер не знає пропорцій мапи, тож межі тексту й кола рахуємо як для квадратної; якщо текст біля краю зникатиме в гравців — зберігати пропорції сцени.
function isDrawingOnMap(drawing: DrawingStroke): boolean {
  const { from, to } = findDrawingBounds(drawing, 1);
  return from.x <= 1 && to.x >= 0 && from.y <= 1 && to.y >= 0;
}

export const toDrawingColumns = ({ label, points, effect, ...stroke }: DrawingStroke) => ({ ...stroke, points: toStoredPoints(points), text: label?.text ?? effect ?? null, font: label?.font ?? null, textEffect: label?.effect ?? null });

/// Кожен стирає й рухає свої лінії; майстер — будь-які.
export const canEditDrawing = (drawing: { userId: number }, userId: number, isGm: boolean) => isGm || drawing.userId === userId;

const CIRCLE_STEPS = 48;

const toSharePoint = (view: { x: number; y: number }, aspect: number): TokenPosition => ({ x: view.x / MAP_VIEW_WIDTH, y: (view.y * aspect) / MAP_VIEW_WIDTH });

export const findTextFontSize = ([top, bottom]: TokenPosition[], aspect: number) => toViewPoint(bottom, aspect).y - toViewPoint(top, aspect).y;

/// Ширину тексту оцінюємо за кількістю літер: сервер і гумка не знають, як шрифт ляже в браузері.
function buildTextOutline(points: TokenPosition[], text: string, widthScale: number, aspect: number): TokenPosition[] {
  const size = findTextFontSize(points, aspect);
  const lines = text.split("\n");
  const corner = toViewPoint(points[0], aspect);
  const far = { x: corner.x + Math.max(...lines.map((line) => line.length)) * TEXT_CHAR_WIDTH * size * widthScale, y: corner.y + lines.length * TEXT_LINE_HEIGHT * size };
  return buildRectOutline(points[0], toSharePoint(far, aspect));
}

export function buildTextPoints(at: TokenPosition, size: number, aspect: number, reach = 0): TokenPosition[] {
  const height = (size / 1000) * aspect;
  const top = Math.max(-reach, Math.min(at.y, 1 + reach - height));
  return [{ x: roundShare(at.x, reach), y: roundShare(top, reach) }, { x: roundShare(at.x, reach), y: roundShare(top + height, reach) }];
}

/// Замкнений контур фігури в частках мапи — його малюємо і по ньому ж стирає гумка.
export function findShapeOutline({ shape, points, label, widthScale = 1 }: Pick<DrawingStroke, "shape" | "points"> & { label?: DrawingLabel | null; widthScale?: number }, aspect: number): TokenPosition[] {
  const [first, second] = points;
  if (shape === "text" && label && second) return buildTextOutline(points, label.text, widthScale, aspect);
  if (shape === "line" || !second) return points;
  if (shape === "polygon") return [...points, first];
  if (shape === "rect") return buildRectOutline(first, second);
  const [centre, edge] = [toViewPoint(first, aspect), toViewPoint(second, aspect)];
  const radius = Math.hypot(edge.x - centre.x, edge.y - centre.y);
  return Array.from({ length: CIRCLE_STEPS + 1 }, (_, step) => {
    const angle = (step / CIRCLE_STEPS) * Math.PI * 2;
    return toSharePoint({ x: centre.x + radius * widthScale * Math.cos(angle), y: centre.y + radius * Math.sin(angle) }, aspect);
  });
}

/// Точка, куди потрапив би дотик, якби фігуру не повертали.
function turnBack(point: TokenPosition, drawing: DrawingStroke, aspect: number): TokenPosition {
  if (!drawing.rotation) return point;
  const [view, centre] = [toViewPoint(point, aspect), toViewPoint(findDrawingCentre(drawing, aspect), aspect)];
  const angle = (-drawing.rotation * Math.PI) / 180;
  const [dx, dy] = [view.x - centre.x, view.y - centre.y];
  return toSharePoint({ x: centre.x + dx * Math.cos(angle) - dy * Math.sin(angle), y: centre.y + dx * Math.sin(angle) + dy * Math.cos(angle) }, aspect);
}

function isPointOnDrawing(touched: TokenPosition, drawing: DrawingStroke, aspect: number): boolean {
  const point = turnBack(touched, drawing, aspect);
  const outline = findShapeOutline(drawing, aspect);
  if (isPointNearStroke(point, outline, DRAWING_WIDTHS[drawing.width] / 2 + DRAWING_LIMITS.eraserReach, aspect)) return true;
  return (drawing.isFilled || drawing.shape === "text") && isPointInPolygon(toViewPoint(point, aspect), outline.map((each) => toViewPoint(each, aspect)));
}

/// Список уже впорядкований за шарами: верхня — остання.
export function findEditableDrawingAt(point: TokenPosition, drawings: SceneDrawingView[], aspect: number, userId: number, isGm: boolean): SceneDrawingView | null {
  return drawings.findLast((drawing) => canEditDrawing(drawing, userId, isGm) && isPointOnDrawing(point, drawing, aspect)) ?? null;
}

export function findDrawingBounds(drawing: DrawingStroke, aspect: number): { from: TokenPosition; to: TokenPosition } {
  const outline = findShapeOutline(drawing, aspect);
  const [xs, ys] = [outline.map((point) => point.x), outline.map((point) => point.y)];
  return { from: { x: Math.min(...xs), y: Math.min(...ys) }, to: { x: Math.max(...xs), y: Math.max(...ys) } };
}

/// Зсув обмежений так, щоб жодна точка не вийшла за мапу (у майстра — за чорне поле, reach): фігура впирається в край, а не сплющується.
export function moveDrawingPoints(points: TokenPosition[], from: TokenPosition, at: TokenPosition, reach = 0): TokenPosition[] {
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
  const dx = Math.min(1 + reach - Math.max(...xs), Math.max(-reach - Math.min(...xs), at.x - from.x));
  const dy = Math.min(1 + reach - Math.max(...ys), Math.max(-reach - Math.min(...ys), at.y - from.y));
  return points.map((point) => ({ x: roundShare(point.x + dx, reach), y: roundShare(point.y + dy, reach) }));
}

export function findDrawingCentre(drawing: DrawingStroke, aspect: number): TokenPosition {
  const { from, to } = findDrawingBounds(drawing, aspect);
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
}

export function findDrawingSize(drawing: DrawingStroke, aspect: number): number {
  if (drawing.shape === "text") return Math.round(findTextFontSize(drawing.points, aspect) * 10);
  const bounds = findDrawingBounds(drawing, aspect);
  const [from, to] = [toViewPoint(bounds.from, aspect), toViewPoint(bounds.to, aspect)];
  return Math.round(Math.max(to.x - from.x, to.y - from.y) * 10);
}

/// Росте від середини; null — крапка або фігура, більша за мапу.
export function resizeDrawing<T extends DrawingStroke>(drawing: T, size: number, aspect: number, reach = 0): T | null {
  const current = findDrawingSize(drawing, aspect);
  if (!current) return null;
  const centre = toViewPoint(findDrawingCentre(drawing, aspect), aspect);
  const scaled = drawing.points.map((point) => {
    const view = toViewPoint(point, aspect);
    return toSharePoint({ x: centre.x + ((view.x - centre.x) * size) / current, y: centre.y + ((view.y - centre.y) * size) / current }, aspect);
  });
  return fitDrawing(drawing, scaled, drawing.widthScale, reach);
}

/// Розтяг уздовж однієї осі фігури, до повороту: килим стає доріжкою, коло — еліпсом. Текст росте вшир через widthScale, а у висоту — шрифтом, не міняючи ширини.
export function stretchDrawing<T extends DrawingStroke>(drawing: T, axis: StretchAxis, factor: number, aspect: number, reach = 0): T | null {
  const centre = toViewPoint(findDrawingCentre(drawing, aspect), aspect);
  const stretchAlongAxis = (point: TokenPosition) => {
    const view = toViewPoint(point, aspect);
    return toSharePoint(axis === "width" ? { x: centre.x + (view.x - centre.x) * factor, y: view.y } : { x: view.x, y: centre.y + (view.y - centre.y) * factor }, aspect);
  };
  if (!hasWidthScale(drawing.shape)) return fitDrawing(drawing, drawing.points.map(stretchAlongAxis), 1, reach);
  if (axis === "width") return fitDrawing(drawing, drawing.shape === "text" ? drawing.points.map(stretchAlongAxis) : drawing.points, drawing.widthScale * factor, reach);
  const grown = drawing.shape === "text" ? drawing.points.map(stretchAlongAxis) : growCircleEdge(drawing.points, factor, aspect);
  return fitDrawing(drawing, grown, drawing.widthScale / factor, reach);
}

function growCircleEdge([centre, edge]: TokenPosition[], factor: number, aspect: number): TokenPosition[] {
  const [middle, rim] = [toViewPoint(centre, aspect), toViewPoint(edge, aspect)];
  return [centre, toSharePoint({ x: middle.x + (rim.x - middle.x) * factor, y: middle.y + (rim.y - middle.y) * factor }, aspect)];
}

/// Малюнок у групі крутиться навколо її середини разом з обʼєктами; завеликий для мапи лишається свого розміру.
export function turnDrawingWithGroup<T extends DrawingStroke>(drawing: T, pivot: TokenPosition, turn: GroupTurn, aspect: number, reach = 0): T {
  const resized = turn.factor === 1 ? drawing : (resizeDrawing(drawing, findDrawingSize(drawing, aspect) * turn.factor, aspect, reach) ?? drawing);
  const target = turnAroundPivot(findDrawingCentre(drawing, aspect), pivot, turn, aspect);
  return { ...resized, points: moveDrawingPoints(resized.points, findDrawingCentre(resized, aspect), target, reach), rotation: addRotation(drawing.rotation, turn.degrees) };
}

/// null — фігура, більша за мапу, чи розтяг поза межами.
function fitDrawing<T extends DrawingStroke>(drawing: T, points: TokenPosition[], widthScale: number, reach: number): T | null {
  const isTooBig = (values: number[]) => Math.max(...values) - Math.min(...values) > 1;
  if (isTooBig(points.map((point) => point.x)) || isTooBig(points.map((point) => point.y)) || !isWidthScale(widthScale)) return null;
  const noShift = { x: 0, y: 0 };
  return { ...drawing, points: moveDrawingPoints(points, noShift, noShift, reach), widthScale: Math.round(widthScale * 100) / 100 };
}
