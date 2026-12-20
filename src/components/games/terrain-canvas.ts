import { MAP_VIEW_WIDTH, toViewPoint } from "@/rules/game-grid";
import type { BrushTip, TerrainItem, TerrainStroke } from "@/rules/map-terrain";
import { findItemOutline, type ViewPoint, type WallChain, type WallGap } from "@/rules/map-terrain-geometry";
import { createStrokeBounds, type StrokeBounds } from "@/rules/map-terrain-rooms";
import type { MapSharpPart } from "./map-viewport-paint";
import { buildStripFill, buildTileFill, createCanvas, createRandom, getContext, isStripTile } from "./terrain-textures";

type Box = { x: number; y: number; width: number; height: number };
/// Розміри — усієї мапи в пікселях; view — ділянка, яку вміщає саме полотно.
export type TerrainSurface = { aspect: number; width: number; height: number; cell: number; view: Box };
export type TerrainWalls = { chains: WallChain[]; gaps: WallGap[] };
export type TerrainPainter = ReturnType<typeof createTerrainPainter>;

const OUTER_SHADOW = { color: "rgba(0, 0, 0, 0.8)", cells: 0.6, spreadCells: 0.5 };
const SHADOW_SHIFT = 100_000;
const OUTLINE_COLOR = "#15110d";
const DOOR_COLOR = "#7a4f2a";
const GLASS_COLOR = "#b9d8e4";
const MITER_LIMIT = 3;

export function buildTerrainSurface(aspect: number, cellUnits: number, edge: number): TerrainSurface {
  const width = Math.round(edge * Math.min(1, aspect));
  const height = Math.round(width / aspect);
  return { aspect, width, height, cell: (cellUnits * width) / MAP_VIEW_WIDTH, view: { x: 0, y: 0, width, height } };
}

export function buildSharpSurface(aspect: number, cellUnits: number, part: MapSharpPart): TerrainSurface {
  const width = part.pixelWidth / part.width;
  const height = width / aspect;
  return { aspect, width, height, cell: (cellUnits * width) / MAP_VIEW_WIDTH, view: { x: Math.round(part.left * width), y: Math.round(part.top * height), width: part.pixelWidth, height: part.pixelHeight } };
}

export function clearCanvas(canvas: HTMLCanvasElement) {
  const context = getContext(canvas);
  context.save();
  context.resetTransform();
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.restore();
}

/// Підлоги й мазки — окремі шари: гумка пензля стирає дорогу, а підлога під нею лишається.
/// Нове зверху домальовуємо, не перемальовуючи решти; стіни малюємо щоразу, бо вони зливаються між собою.
export function createTerrainPainter(out: HTMLCanvasElement, start: TerrainSurface) {
  const [floors, paint, walls, scratch] = Array.from({ length: 4 }, () => createCanvas(1, 1));
  let surface = start;
  let drawn: readonly TerrainItem[] = [];

  /// Ті самі полотна під іншу ділянку мапи: памʼять на полотна в телефоні обмежена.
  function aim(next: TerrainSurface) {
    if (JSON.stringify(next) === JSON.stringify(surface)) return;
    resize(next);
  }

  function resize(next: TerrainSurface) {
    surface = next;
    drawn = [];
    const { x, y, width, height } = next.view;
    for (const canvas of [out, floors, paint, walls, scratch]) Object.assign(canvas, { width, height });
    for (const layer of [floors, paint, walls, scratch]) getContext(layer).translate(-x, -y);
  }

  function draw(items: readonly TerrainItem[], shape: TerrainWalls, findBounds: StrokeBounds = createStrokeBounds(items, surface.aspect)) {
    if (!drawn.every((item, index) => item === items[index]) || (drawn.some(isTied) && items.slice(drawn.length).some(isJoining))) {
      clearCanvas(floors);
      clearCanvas(paint);
      drawn = [];
    }
    items.slice(drawn.length).forEach((item) => drawItem(item, { floors, paint, scratch }, surface, findBounds));
    drawn = items;
    clearCanvas(walls);
    drawWalls(getContext(walls), shape, items.filter(hasVisibleWalls).map((room) => findPixelOutline(room, surface)), surface);
    clearCanvas(out);
    [floors, paint, walls].forEach((layer) => getContext(out).drawImage(layer, 0, 0));
  }

  resize(start);
  return { aim, draw, paint, walls };
}

/// Кімната, що злилася з чужою, розширює місце вже намальованих мазків.
const isTied = (item: TerrainItem) => item.kind === "stroke" && item.roomId !== null;
const isJoining = (item: TerrainItem) => item.kind === "room" && item.isMerged && item.wall !== null;
const hasVisibleWalls = (item: TerrainItem) => item.kind === "room" && Boolean(item.wall?.look);

function drawItem(item: TerrainItem, { floors, paint, scratch }: Record<"floors" | "paint" | "scratch", HTMLCanvasElement>, surface: TerrainSurface, findBounds: StrokeBounds) {
  if (item.kind === "stroke") return drawStroke(item, paint, scratch, surface, findBounds);
  if (item.kind === "wall" || (item.kind === "erase" && item.target === "walls") || (item.kind === "room" && !item.floor)) return;
  fillOutline(getContext(paint), item, surface, "#000", "destination-out");
  if (item.kind === "erase") fillOutline(getContext(floors), item, surface, "#000", "destination-out");
  else fillOutline(getContext(floors), item, surface, buildTileFill(getContext(floors), item.floor!, surface.cell), "source-over");
}

export function fillOutline(context: CanvasRenderingContext2D, item: TerrainItem, surface: TerrainSurface, fill: string | CanvasPattern, operation: GlobalCompositeOperation) {
  context.globalCompositeOperation = operation;
  context.fillStyle = fill;
  tracePath(context, findPixelOutline(item, surface), true);
  context.fill();
  context.globalCompositeOperation = "source-over";
}

const findPixelOutline = (item: TerrainItem, { aspect, width }: TerrainSurface) => findItemOutline(item, aspect).map((point) => toPixel(point, width));
const toPixel = (point: ViewPoint, width: number): ViewPoint => ({ x: (point.x * width) / MAP_VIEW_WIDTH, y: (point.y * width) / MAP_VIEW_WIDTH });

function tracePath(context: CanvasRenderingContext2D, points: readonly ViewPoint[], isClosed: boolean) {
  context.beginPath();
  addOutline(context, points, isClosed);
}

function addOutline(context: CanvasRenderingContext2D, points: readonly ViewPoint[], isClosed: boolean) {
  points.forEach((point, index) => (index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)));
  if (isClosed) context.closePath();
}

function drawStroke(stroke: TerrainStroke, paint: HTMLCanvasElement, scratch: HTMLCanvasElement, surface: TerrainSurface, findBounds: StrokeBounds) {
  const box = drawStrokeMask(stroke, scratch, surface, findBounds(stroke));
  if (!box) return;
  const mask = getContext(scratch);
  if (stroke.look) {
    mask.globalCompositeOperation = "source-in";
    mask.fillStyle = buildTileFill(mask, stroke.look, surface.cell);
    mask.fillRect(box.x, box.y, box.width, box.height);
    mask.globalCompositeOperation = "source-over";
  }
  stampStroke(getContext(paint), scratch, box, surface.view, stroke.opacity, stroke.look ? "source-over" : "destination-out");
}

export function stampStroke(context: CanvasRenderingContext2D, mask: HTMLCanvasElement, box: Box, view: Pick<Box, "x" | "y">, opacity: number, operation: GlobalCompositeOperation) {
  context.globalAlpha = opacity;
  context.globalCompositeOperation = operation;
  context.drawImage(mask, box.x - view.x, box.y - view.y, box.width, box.height, box.x, box.y, box.width, box.height);
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
}

/// Форма мазка чорним на прозорому; повертає ділянку, за межами якої нічого не змінилося.
export function drawStrokeMask(stroke: TerrainStroke, canvas: HTMLCanvasElement, surface: TerrainSurface, outlines: ViewPoint[][] | null): Box | null {
  const points = stroke.points.map((point) => toPixel(toViewPoint(point, surface.aspect), surface.width));
  const size = Math.max(1, stroke.size * surface.width);
  const box = findStrokeBox(points, size, surface);
  if (!box) return null;
  const context = getContext(canvas);
  context.clearRect(box.x, box.y, box.width, box.height);
  context.save();
  if (outlines) clipToOutlines(context, outlines, surface.width);
  Object.assign(context, { strokeStyle: "#000", fillStyle: "#000", lineCap: "round", lineJoin: "round" });
  if (stroke.tip === "soft") drawSoftLine(context, points, size, surface.width);
  else if (stroke.tip === "hard") drawLine(context, points, size);
  else drawStamps(context, points, size, stroke.id, STAMPS[stroke.tip]);
  context.restore();
  return box;
}

function clipToOutlines(context: CanvasRenderingContext2D, outlines: ViewPoint[][], width: number) {
  context.beginPath();
  outlines.forEach((outline) => addOutline(context, outline.map((point) => toPixel(point, width)), true));
  context.clip();
}

function findStrokeBox(points: ViewPoint[], size: number, { view }: TerrainSurface): Box | null {
  const reach = size * 0.8 + 2;
  const [xs, ys] = [points.map((point) => point.x), points.map((point) => point.y)];
  const [x, y] = [Math.max(view.x, Math.floor(Math.min(...xs) - reach)), Math.max(view.y, Math.floor(Math.min(...ys) - reach))];
  const [right, bottom] = [Math.min(view.x + view.width, Math.ceil(Math.max(...xs) + reach)), Math.min(view.y + view.height, Math.ceil(Math.max(...ys) + reach))];
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

function drawLine(context: CanvasRenderingContext2D, points: ViewPoint[], size: number) {
  context.lineWidth = size;
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  points.slice(1, -1).forEach((point, index) => {
    const next = points[index + 2];
    context.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
  });
  const last = points.at(-1)!;
  context.lineTo(last.x + (points.length === 1 ? 0.01 : 0), last.y);
  context.stroke();
}

/// Розмиття через тінь від лінії за межами полотна: ctx.filter у Safari немає.
function drawSoftLine(context: CanvasRenderingContext2D, points: ViewPoint[], size: number, width: number) {
  const shift = width * 2;
  context.save();
  Object.assign(context, { shadowColor: "#000", shadowBlur: size * 0.45, shadowOffsetX: shift });
  drawLine(context, points.map((point) => ({ x: point.x - shift, y: point.y })), size * 0.55);
  context.restore();
}

type Stamp = { reach: number; marks: number; smallest: number; largest: number; isOnEdge?: boolean; isDash?: boolean };
/// Усі довжини — у частках розміру пензлика.
const STAMPS: Record<Exclude<BrushTip, "soft" | "hard">, Stamp> = {
  rough: { reach: 0.36, marks: 5, smallest: 0.05, largest: 0.15, isOnEdge: true },
  patchy: { reach: 0.38, marks: 2, smallest: 0.06, largest: 0.16 },
  hatched: { reach: 0.4, marks: 6, smallest: 0.08, largest: 0.2, isDash: true },
  splatter: { reach: 0.46, marks: 7, smallest: 0.015, largest: 0.06 },
  grainy: { reach: 0.5, marks: 40, smallest: 0.006, largest: 0.018 },
};

function drawStamps(context: CanvasRenderingContext2D, points: ViewPoint[], size: number, id: string, { reach, marks, smallest, largest, isOnEdge, isDash }: Stamp) {
  const random = createRandom(id);
  if (isOnEdge) drawLine(context, points, size * 0.66);
  context.lineWidth = Math.max(1, size * 0.035);
  for (const center of spreadAlongPath(points, size * 0.22)) {
    context.beginPath();
    for (let mark = 0; mark < marks; mark += 1) {
      const angle = random() * Math.PI * 2;
      const distance = size * reach * (isOnEdge ? 0.75 + random() * 0.25 : Math.sqrt(random()));
      const radius = size * (smallest + random() * (largest - smallest));
      const [x, y] = [center.x + Math.cos(angle) * distance, center.y + Math.sin(angle) * distance];
      if (isDash) {
        const slope = random() * Math.PI;
        const [reachX, reachY] = [Math.cos(slope) * radius, Math.sin(slope) * radius];
        context.moveTo(x - reachX, y - reachY);
        context.lineTo(x + reachX, y + reachY);
      } else {
        context.moveTo(x + radius, y);
        context.arc(x, y, radius, 0, Math.PI * 2);
      }
    }
    if (isDash) context.stroke();
    else context.fill();
  }
}

function spreadAlongPath(points: ViewPoint[], gap: number): ViewPoint[] {
  const spread = [points[0]];
  let left = gap;
  points.slice(1).forEach((to, index) => {
    const from = points[index];
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    let passed = left;
    for (; passed <= length; passed += gap) spread.push({ x: from.x + ((to.x - from.x) * passed) / length, y: from.y + ((to.y - from.y) * passed) / length });
    left = passed - length;
  });
  return spread;
}

type WallLine = { chain: WallChain; points: ViewPoint[]; thickness: number };

/// Спершу всі тіні, тоді всі контури: сусідня стіна не має отримати тінь зверху.
/// Тінь лягає лише назовні кімнат, як від будівлі на землю: підлога всередині лишається чистою.
function drawWalls(context: CanvasRenderingContext2D, { chains, gaps }: TerrainWalls, rooms: ViewPoint[][], surface: TerrainSurface) {
  const lines = chains.flatMap((chain): WallLine[] => {
    const thickness = Math.max(1, chain.wall.thickness * surface.width);
    return chain.wall.look ? [{ chain, thickness, points: extendEnds(chain, chain.points.map((point) => toPixel(point, surface.width)), thickness / 2) }] : [];
  });
  const rim = Math.max(1, surface.cell * 0.035);
  context.save();
  Object.assign(context, { lineJoin: "miter", miterLimit: MITER_LIMIT, lineCap: "butt", strokeStyle: OUTLINE_COLOR, shadowColor: OUTER_SHADOW.color, shadowBlur: surface.cell * OUTER_SHADOW.cells, shadowOffsetX: SHADOW_SHIFT });
  lines.forEach((line) => strokeShadowOnly(context, line, surface.cell * OUTER_SHADOW.spreadCells));
  Object.assign(context, { shadowColor: "transparent", shadowOffsetX: 0, globalCompositeOperation: "destination-out", fillStyle: "#000" });
  rooms.forEach((outline) => {
    tracePath(context, outline, true);
    context.fill();
  });
  context.globalCompositeOperation = "source-over";
  lines.forEach((line) => strokeWall(context, line, rim * 2));
  lines.forEach((line) => drawWallBody(context, line, surface));
  gaps.forEach((gap) => drawOpening(context, gap, surface, rim));
  context.restore();
}

/// Сама лінія лягає далеко за полотно, на мапу падає лише тінь: густа біля стіни, без темної смуги.
function strokeShadowOnly(context: CanvasRenderingContext2D, { chain, points, thickness }: WallLine, spread: number) {
  context.lineWidth = thickness + spread;
  tracePath(context, points.map((point) => ({ x: point.x - SHADOW_SHIFT, y: point.y })), chain.isClosed);
  context.stroke();
}

function strokeWall(context: CanvasRenderingContext2D, { chain, points, thickness }: WallLine, rim: number) {
  context.lineWidth = thickness + rim;
  tracePath(context, points, chain.isClosed);
  context.stroke();
}

/// Кінець стіни, що впирається в іншу, заходить у неї на пів товщини — кут двох злитих кімнат лишається цілим.
function extendEnds({ isClosed, hasFlatStart, hasFlatEnd }: WallChain, points: ViewPoint[], reach: number): ViewPoint[] {
  if (isClosed) return points;
  const push = (end: ViewPoint, before: ViewPoint) => {
    const length = Math.hypot(end.x - before.x, end.y - before.y) || 1;
    return { x: end.x + ((end.x - before.x) / length) * reach, y: end.y + ((end.y - before.y) / length) * reach };
  };
  const extended = [...points];
  if (!hasFlatStart) extended[0] = push(points[0], points[1]);
  if (!hasFlatEnd) extended[points.length - 1] = push(points.at(-1)!, points.at(-2)!);
  return extended;
}

function drawWallBody(context: CanvasRenderingContext2D, { chain, points, thickness }: WallLine, surface: TerrainSurface) {
  const look = chain.wall.look!;
  if (!isStripTile(look.tile)) {
    context.strokeStyle = buildTileFill(context, look, surface.cell);
    context.lineWidth = thickness;
    tracePath(context, points, chain.isClosed);
    context.stroke();
    return;
  }
  const sides = findWallSides(points, chain.isClosed, thickness / 2);
  let passed = 0;
  points.slice(chain.isClosed ? 0 : 1).forEach((_, index) => {
    const [from, to] = [points[index], points[(index + 1) % points.length]];
    const [start, end] = [sides[index], sides[(index + 1) % points.length]];
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    context.fillStyle = buildStripFill(context, look, thickness, new DOMMatrix().translate(from.x, from.y).rotate((angle * 180) / Math.PI).translate(-passed, -thickness / 2));
    const overlap = { x: Math.cos(angle) / 2, y: Math.sin(angle) / 2 };
    tracePath(context, [
      { x: from.x + start.x, y: from.y + start.y },
      { x: to.x + end.x + overlap.x, y: to.y + end.y + overlap.y },
      { x: to.x - end.x + overlap.x, y: to.y - end.y + overlap.y },
      { x: from.x - start.x, y: from.y - start.y },
    ], true);
    context.fill();
    passed += Math.hypot(to.x - from.x, to.y - from.y);
  });
}

/// Зсув від осі стіни до її краю в кожній вершині: на зламі смуги сходяться під кутом.
function findWallSides(points: ViewPoint[], isClosed: boolean, half: number): ViewPoint[] {
  const normals = points.map((from, index) => {
    const to = points[(index + 1) % points.length];
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: -(to.y - from.y) / length, y: (to.x - from.x) / length };
  });
  return points.map((_, index) => {
    const before = index || isClosed ? normals.at(index - 1)! : normals[0];
    const after = index < points.length - 1 || isClosed ? normals[index] : before;
    const reach = half / Math.max(1 / MITER_LIMIT, 1 + before.x * after.x + before.y * after.y);
    return { x: (before.x + after.x) * reach, y: (before.y + after.y) * reach };
  });
}

/// Таємний прохід (стіна, що «відчинена») — просто отвір.
function drawOpening(context: CanvasRenderingContext2D, { opening, from, to, wall }: WallGap, surface: TerrainSurface, rim: number) {
  if (opening.kind === "wall" || !wall.look) return;
  const [hinge, end] = [toPixel(from, surface.width), toPixel(to, surface.width)];
  const isWindow = opening.kind === "window";
  const swing = opening.isOpen && !isWindow ? { x: hinge.x - (end.y - hinge.y), y: hinge.y + (end.x - hinge.x) } : end;
  const thickness = Math.max(1.5, wall.thickness * surface.width * (isWindow ? 0.3 : 0.5));
  for (const [color, width] of [[OUTLINE_COLOR, thickness + rim * 2], [isWindow ? GLASS_COLOR : DOOR_COLOR, thickness]] as const) {
    context.strokeStyle = color;
    context.lineWidth = width;
    tracePath(context, [hinge, swing], false);
    context.stroke();
  }
}
