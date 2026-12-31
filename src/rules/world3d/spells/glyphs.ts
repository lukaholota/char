/// Річ, намальована штрихами світла в площині: side — праворуч, up — догори, 1 — розмір самої речі.
export type Point = readonly [side: number, up: number, ahead: number];
/// Лінія Безьє в мірках самої постаті: товщина теж частка її розміру.
export type Line = { points: readonly [Point, Point, Point, Point]; width: number };
export type GlyphMotion = "rise" | "drop" | "turn" | "swing" | "close" | "shatter";

type Flat = readonly [side: number, up: number];
type Stroke = { points: readonly [Flat, Flat, Flat, Flat]; width: number };

const THIN = 0.045;
const PLAIN = 0.07;
const BOLD = 0.12;
const OVERSHOOT = 0.03;

const drawCurve = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, width = PLAIN): Stroke => ({ width, points: [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] });

function drawLine(x0: number, y0: number, x1: number, y1: number, width = PLAIN): Stroke {
  const [dx, dy] = [x1 - x0, y1 - y0];
  return drawCurve(x0 - dx * OVERSHOOT, y0 - dy * OVERSHOOT, x0 + dx / 3, y0 + dy / 3, x1 - dx / 3, y1 - dy / 3, x1 + dx * OVERSHOOT, y1 + dy * OVERSHOOT, width);
}

const drawPath = (width: number, ...corners: readonly Flat[]) => corners.slice(1).map(([x, y], index) => drawLine(corners[index][0], corners[index][1], x, y, width));

/// Дуга еліпса від кута до кута в градусах; одна крива тримає форму до 180°.
function drawArc(x: number, y: number, rx: number, ry: number, from: number, to: number, width = PLAIN): Stroke {
  const [a, b] = [(from * Math.PI) / 180, (to * Math.PI) / 180];
  const reach = (4 / 3) * Math.tan((b - a) / 4);
  return drawCurve(
    x + rx * Math.cos(a), y + ry * Math.sin(a), x + rx * (Math.cos(a) - reach * Math.sin(a)), y + ry * (Math.sin(a) + reach * Math.cos(a)),
    x + rx * (Math.cos(b) + reach * Math.sin(b)), y + ry * (Math.sin(b) - reach * Math.cos(b)), x + rx * Math.cos(b), y + ry * Math.sin(b), width);
}

const drawRing = (x: number, y: number, rx: number, ry = rx, width = PLAIN) => [drawArc(x, y, rx, ry, -4, 184, width), drawArc(x, y, rx, ry, 176, 364, width)];
const drawDot = (x: number, y: number, radius: number) => drawLine(x, y - radius, x, y + radius, radius * 1.8);
const drawBothSides = (...strokes: Stroke[]) => [...strokes, ...strokes.map(({ points, width }): Stroke => ({ width, points: points.map(([x, y]) => [-x, y] as const) as unknown as Stroke["points"] }))];
const turnStrokes = (degrees: number, strokes: Stroke[]) => strokes.map(({ points, width }): Stroke => ({ width, points: points.map((point) => turnFlat(point, (degrees * Math.PI) / 180)) as unknown as Stroke["points"] }));
const turnFlat = ([x, y]: Flat, angle: number, [cx, cy]: Flat = [0, 0]): Flat => [cx + (x - cx) * Math.cos(angle) - (y - cy) * Math.sin(angle), cy + (x - cx) * Math.sin(angle) + (y - cy) * Math.cos(angle)];
const listAround = <Item>(count: number, build: (angle: number, x: number, y: number) => Item) => Array.from({ length: count }, (_, index) => {
  const angle = (index / count) * Math.PI * 2 + Math.PI / 2;
  return build(angle, Math.cos(angle), Math.sin(angle));
});

/// Вузол-трилисник: шість кривих по параметричній лінії.
function drawKnot(): Stroke[] {
  const find = (t: number): Flat => [0.38 * (Math.sin(t) + 2 * Math.sin(2 * t)), 0.38 * (Math.cos(t) - 2 * Math.cos(2 * t)) + 0.15];
  const lean = (t: number): Flat => [0.38 * (Math.cos(t) + 4 * Math.cos(2 * t)), 0.38 * (-Math.sin(t) + 4 * Math.sin(2 * t))];
  const share = Math.PI / 9;
  return Array.from({ length: 6 }, (_, index) => {
    const [from, to] = [(index * Math.PI) / 3, ((index + 1) * Math.PI) / 3];
    const [a, b, outA, outB] = [find(from), find(to), lean(from), lean(to)];
    return drawCurve(a[0], a[1], a[0] + outA[0] * share, a[1] + outA[1] * share, b[0] - outB[0] * share, b[1] - outB[1] * share, b[0], b[1], 0.1);
  });
}

const GLYPHS = {
  scales: [
    drawLine(0, -0.95, 0, 0.85, BOLD), drawLine(-0.5, -0.98, 0.5, -0.98, BOLD), drawLine(-0.85, 0.7, 0.85, 0.7), drawDot(0, 0.95, 0.09),
    ...drawBothSides(drawLine(0.85, 0.7, 0.52, -0.1, THIN), drawLine(0.85, 0.7, 1.18, -0.1, THIN), drawLine(0.48, -0.1, 1.22, -0.1), drawArc(0.85, -0.1, 0.37, 0.3, 180, 360)),
  ],
  shield: [
    drawCurve(-0.9, 0.85, -0.3, 1.05, 0.3, 1.05, 0.9, 0.85, 0.09),
    ...drawBothSides(drawCurve(0.9, 0.85, 0.95, -0.1, 0.6, -0.75, 0, -1.15, 0.09)),
    drawLine(0, 0.62, 0, -0.62, BOLD), drawLine(-0.45, 0.22, 0.45, 0.22, BOLD),
  ],
  crown: [
    drawLine(-0.9, -0.65, 0.9, -0.65, BOLD), drawLine(-0.9, -0.35, 0.9, -0.35),
    ...drawPath(PLAIN, [-0.9, -0.65], [-1.05, 0.6], [-0.48, -0.05], [0, 0.85], [0.48, -0.05], [1.05, 0.6], [0.9, -0.65]),
    drawDot(-1.08, 0.74, 0.09), drawDot(0, 1.02, 0.1), drawDot(1.08, 0.74, 0.09),
  ],
  chain: turnStrokes(35, [...drawRing(-0.72, 0, 0.45, 0.27, 0.09), ...drawRing(0, 0, 0.45, 0.27, 0.09), ...drawRing(0.72, 0, 0.45, 0.27, 0.09)]),
  shackles: [
    ...drawRing(-0.75, -0.15, 0.4, 0.5, BOLD), ...drawRing(0.75, -0.15, 0.4, 0.5, BOLD),
    ...drawRing(-0.27, 0.42, 0.2, 0.12), ...drawRing(0, 0.3, 0.13, 0.19), ...drawRing(0.27, 0.42, 0.2, 0.12),
    drawDot(-0.55, 0.37, 0.09), drawDot(0.55, 0.37, 0.09),
  ],
  lock: [
    ...drawPath(0.09, [-0.75, 0.1], [0.75, 0.1], [0.75, -1.05], [-0.75, -1.05], [-0.75, 0.1]),
    drawLine(-0.45, 0.1, -0.45, 0.55, BOLD), drawArc(0, 0.55, 0.45, 0.5, 0, 180, BOLD), drawLine(0.45, 0.55, 0.45, 0.1, BOLD),
    drawDot(0, -0.35, 0.14), drawLine(0, -0.4, 0, -0.75, 0.1),
  ],
  key: turnStrokes(45, [
    ...drawRing(-0.72, 0, 0.45, 0.45, BOLD), ...drawRing(-0.72, 0, 0.18),
    drawLine(-0.27, 0, 1.15, 0, BOLD), drawLine(0.68, 0, 0.68, -0.38, BOLD), drawLine(1.05, 0, 1.05, -0.48, BOLD), drawLine(0.88, 0, 0.88, -0.25),
  ]),
  mask: [
    drawCurve(-0.85, 0.75, -0.4, 1.1, 0.4, 1.1, 0.85, 0.75),
    ...drawBothSides(drawCurve(0.85, 0.75, 1.0, -0.2, 0.55, -0.95, 0, -1.1), drawCurve(0.14, 0.2, 0.28, 0.52, 0.55, 0.52, 0.66, 0.26), drawCurve(0.14, 0.2, 0.3, 0.08, 0.52, 0.08, 0.66, 0.26)),
    drawCurve(-0.48, -0.38, -0.2, -0.52, 0.2, -0.52, 0.48, -0.38), drawCurve(-0.48, -0.38, -0.25, -0.88, 0.25, -0.88, 0.48, -0.38),
  ],
  pane: [
    ...drawPath(BOLD, [-0.8, -1.15], [-0.8, 1.15], [0.8, 1.15], [0.8, -1.15], [-0.8, -1.15]),
    drawLine(-0.45, 0.35, 0.05, 0.85, THIN), drawLine(-0.45, -0.05, 0.3, 0.7, THIN),
  ],
  bricks: [
    ...drawPath(0.09, [-1.15, -1], [-1.15, 1], [1.15, 1], [1.15, -1], [-1.15, -1]),
    drawLine(-1.15, -0.33, 1.15, -0.33), drawLine(-1.15, 0.33, 1.15, 0.33),
    drawLine(-0.35, 0.33, -0.35, 1), drawLine(0.45, -0.33, 0.45, 0.33), drawLine(-0.45, -0.33, -0.45, 0.33), drawLine(0.25, -1, 0.25, -0.33),
  ],
  person: [
    ...drawRing(0, 0.82, 0.27),
    ...drawBothSides(
      drawCurve(0, 0.46, 0.36, 0.48, 0.58, 0.3, 0.66, -0.3), drawLine(0.66, -0.3, 0.5, -0.32), drawLine(0.44, 0.1, 0.3, -0.45),
      drawLine(0.3, -0.45, 0.38, -1.15), drawLine(0, -0.55, 0.1, -1.15),
    ),
  ],
  cloak: [
    drawArc(0, 0.7, 0.35, 0.42, 0, 180, BOLD),
    ...drawBothSides(drawCurve(0.35, 0.7, 0.4, 0.3, 0.9, -0.3, 1, -1.1), drawCurve(0.35, 0.7, 0.3, 0.42, 0.15, 0.34, 0, 0.34), drawCurve(0.14, 0.26, 0.25, -0.2, 0.46, -0.6, 0.4, -1.02, THIN)),
    drawCurve(-1, -1.1, -0.7, -0.9, -0.4, -1.25, 0, -1.05), drawCurve(0, -1.05, 0.4, -0.85, 0.7, -1.25, 1, -1.1),
  ],
  horseshoe: [
    drawArc(0, 0.15, 0.88, 0.98, -45, 90, BOLD), drawArc(0, 0.15, 0.88, 0.98, 90, 225, BOLD),
    drawArc(0, 0.15, 0.5, 0.6, -45, 90), drawArc(0, 0.15, 0.5, 0.6, 90, 225),
    ...drawBothSides(drawLine(0.35, -0.27, 0.62, -0.54), drawDot(0.69, 0.05, 0.07), drawDot(0.55, 0.68, 0.07)),
  ],
  dragon: [
    drawCurve(-0.6, 0.5, -0.1, 0.75, 0.5, 0.35, 1.2, 0.1, BOLD), drawCurve(1.2, 0.1, 1.25, -0.15, 1.05, -0.2, 0.85, -0.15),
    drawCurve(0.85, -0.15, 0.4, -0.1, 0.1, -0.2, -0.1, -0.35), drawCurve(-0.1, -0.35, 0.3, -0.55, 0.7, -0.65, 0.95, -0.6),
    drawCurve(0.95, -0.6, 0.5, -0.95, -0.1, -0.85, -0.5, -0.5), drawCurve(-0.5, -0.5, -0.7, -0.75, -0.75, -0.95, -0.75, -1.2),
    drawCurve(-0.6, 0.5, -1, 0.1, -1.2, -0.5, -1.2, -1.2), drawCurve(-0.45, 0.55, -0.7, 0.95, -0.95, 1.1, -1.25, 1.1, BOLD),
    drawCurve(-0.1, 0.6, -0.2, 0.9, -0.4, 1.15, -0.65, 1.25), drawDot(0.1, 0.22, 0.11),
    drawLine(0.62, -0.16, 0.66, -0.34, THIN), drawLine(0.38, -0.18, 0.42, -0.34, THIN),
  ],
  arch: [
    ...drawBothSides(drawLine(0.95, -1.05, 0.95, 0.1), drawLine(0.55, -1.05, 0.55, 0.1), drawLine(0.42, -1.08, 1.08, -1.08, BOLD), drawLine(0.55, 0.1, 0.95, 0.1)),
    drawArc(0, 0.1, 0.95, 0.95, 0, 180), drawArc(0, 0.1, 0.55, 0.55, 0, 180),
    ...[45, 90, 135].map((degrees) => turnFlat([1, 0], (degrees * Math.PI) / 180)).map(([x, y]) => drawLine(x * 0.55, 0.1 + y * 0.55, x * 0.95, 0.1 + y * 0.95)),
  ],
  door: [
    ...drawPath(0.09, [-0.72, -1.1], [-0.72, 1.1], [0.72, 1.1], [0.72, -1.1], [-0.72, -1.1]),
    ...drawPath(THIN, [-0.48, 0.2], [-0.48, 0.85], [0.48, 0.85], [0.48, 0.2], [-0.48, 0.2]),
    ...drawPath(THIN, [-0.48, -0.85], [-0.48, -0.3], [0.48, -0.3], [0.48, -0.85], [-0.48, -0.85]),
    drawDot(0.52, -0.05, 0.1),
  ],
  scythe: [
    drawLine(-0.3, -1.2, 0.3, 1.0, BOLD), drawLine(-0.02, -0.15, 0.3, -0.24),
    drawCurve(0.3, 1.0, -0.15, 1.4, -0.85, 1.2, -1.1, 0.4, BOLD), drawCurve(-1.1, 0.4, -0.7, 0.95, -0.25, 0.98, 0.22, 0.72),
  ],
  dashes: [
    ...([[0.7, -1.2, -0.75], [0.7, -0.45, -0.2], [0.7, 0.2, 0.95], [0.05, -0.9, -0.15], [0.05, 0.15, 0.4], [0.05, 0.7, 1.22], [-0.6, -1.1, -0.85], [-0.6, -0.5, 0.25], [-0.6, 0.6, 1.05]] as const)
      .map(([up, from, to]) => drawLine(from, up, to, up, 0.09)),
  ],
  sword: [
    ...drawBothSides(drawLine(0.17, -0.38, 0.14, 0.82), drawLine(0.14, 0.82, 0, 1.18)),
    drawLine(0, -0.3, 0, 0.7, THIN), drawCurve(-0.62, -0.28, -0.35, -0.48, 0.35, -0.48, 0.62, -0.28, BOLD),
    drawLine(0, -0.48, 0, -0.95, BOLD), drawDot(0, -1.08, 0.12),
  ],
  hammer: turnStrokes(-25, [
    ...drawPath(0.09, [-0.75, 0.35], [-0.75, 1.0], [0.75, 1.0], [0.75, 0.35], [-0.75, 0.35]),
    drawLine(-0.5, 0.35, -0.5, 1.0), drawLine(0.5, 0.35, 0.5, 1.0),
    drawLine(-0.11, 0.35, -0.11, -1.05), drawLine(0.11, 0.35, 0.11, -1.05), drawLine(-0.16, -1.1, 0.16, -1.1, BOLD),
  ]),
  skull: [
    ...drawBothSides(
      drawArc(0, 0.22, 0.92, 0.86, -18, 90, 0.09), drawCurve(0.88, -0.05, 0.7, -0.22, 0.5, -0.2, 0.47, -0.5, 0.09),
      drawLine(0.47, -0.5, 0.42, -0.98, 0.09), ...drawRing(0.38, 0.06, 0.15, 0.17, 0.08), drawLine(0.15, -0.68, 0.15, -0.98, THIN),
    ),
    drawLine(-0.42, -0.98, 0.42, -0.98, 0.09), drawCurve(-0.09, -0.34, -0.01, -0.09, 0.01, -0.09, 0.09, -0.34),
  ],
  tree: [
    drawCurve(-0.3, -1.12, -0.08, -0.9, -0.1, -0.6, -0.14, -0.2, BOLD), drawCurve(0.3, -1.12, 0.08, -0.9, 0.1, -0.6, 0.14, -0.2, BOLD),
    drawLine(0, -0.3, -0.34, 0.2), drawLine(0, -0.3, 0.32, 0.24),
    drawArc(-0.55, 0.22, 0.42, 0.42, 110, 285), drawArc(-0.42, 0.65, 0.4, 0.4, 62, 190), drawArc(0.05, 0.82, 0.38, 0.36, 15, 165),
    drawArc(0.5, 0.62, 0.42, 0.4, -20, 100), drawArc(0.58, 0.18, 0.44, 0.42, -105, 70), drawCurve(-0.44, -0.19, -0.2, -0.38, 0.2, -0.4, 0.47, -0.23),
  ],
  sprout: [
    drawArc(0, -1.05, 0.85, 0.3, 0, 180, BOLD), drawCurve(0, -0.78, -0.08, -0.5, 0.08, -0.2, 0, 0.15, BOLD),
    drawCurve(0, 0.15, -0.2, 0.75, -0.75, 0.85, -1.08, 0.62), drawCurve(0, 0.15, -0.45, -0.02, -0.9, 0.2, -1.08, 0.62), drawLine(0, 0.15, -0.68, 0.52, THIN),
    drawCurve(0, 0.15, 0.1, 0.85, 0.55, 1.15, 1.0, 1.05), drawCurve(0, 0.15, 0.55, 0.15, 0.95, 0.5, 1.0, 1.05), drawLine(0, 0.15, 0.62, 0.72, THIN),
  ],
  flower: [
    ...drawRing(0, 0.38, 0.17, 0.17, BOLD),
    ...listAround(6, (angle) => {
      const [left, right, base] = [angle + 0.62, angle - 0.62, [Math.cos(angle) * 0.2, 0.38 + Math.sin(angle) * 0.2]];
      return drawCurve(base[0], base[1], Math.cos(left) * 0.98, 0.38 + Math.sin(left) * 0.98, Math.cos(right) * 0.98, 0.38 + Math.sin(right) * 0.98, base[0], base[1]);
    }),
    drawCurve(0, -0.35, 0.08, -0.6, -0.05, -0.85, 0, -1.15, BOLD), drawCurve(0.02, -0.88, 0.15, -0.5, 0.45, -0.45, 0.65, -0.55), drawCurve(0.02, -0.88, 0.3, -0.95, 0.55, -0.82, 0.65, -0.55),
  ],
  coin: [
    ...drawRing(0, 0, 1.05, 1.05, 0.1), ...drawRing(0, 0, 0.8, 0.8, THIN),
    ...drawPath(0.09, [0, 0.52], [0.36, 0], [0, -0.52], [-0.36, 0], [0, 0.52]),
  ],
  scroll: [
    ...[0.86, -0.86].flatMap((y) => [drawLine(-0.85, y + 0.17, 0.85, y + 0.17), drawLine(-0.85, y - 0.17, 0.85, y - 0.17), ...drawBothSides(drawArc(0.85, y, 0.15, 0.17, -90, 90))]),
    ...drawBothSides(drawLine(0.66, 0.69, 0.66, -0.69)),
    drawLine(-0.42, 0.34, 0.42, 0.34, THIN), drawLine(-0.42, 0, 0.42, 0, THIN), drawLine(-0.42, -0.34, 0.18, -0.34, THIN),
  ],
  book: [
    drawLine(0, 0.48, 0, -0.72, BOLD),
    ...drawBothSides(
      drawCurve(0, 0.48, 0.3, 0.82, 0.75, 0.86, 1.18, 0.66), drawLine(1.18, 0.66, 1.18, -0.56), drawCurve(0, -0.72, 0.3, -0.42, 0.75, -0.38, 1.18, -0.56),
      drawCurve(0.22, 0.28, 0.45, 0.45, 0.68, 0.46, 0.92, 0.36, THIN), drawCurve(0.22, -0.12, 0.45, 0.05, 0.68, 0.06, 0.92, -0.04, THIN),
    ),
  ],
  arrow: [
    drawLine(-0.9, -0.9, 0.9, 0.9, 0.09), drawLine(0.95, 0.95, 0.28, 0.76, BOLD), drawLine(0.95, 0.95, 0.76, 0.28, BOLD), drawLine(0.28, 0.76, 0.76, 0.28),
    ...[-0.9, -0.68, -0.46].flatMap((at) => [drawLine(at, at, at - 0.3, at + 0.02), drawLine(at, at, at + 0.02, at - 0.3)]),
  ],
  compass: [
    ...drawRing(0, 0, 0.9),
    ...drawPath(PLAIN, [0, 0.74], [0.2, 0], [0, -0.74], [-0.2, 0], [0, 0.74]), drawLine(0, 0.68, 0, 0.1, BOLD),
    ...listAround(4, (_, x, y) => drawLine(x * 0.95, y * 0.95, x * 1.24, y * 1.24, BOLD)),
    drawDot(0, 0, 0.08),
  ],
  paw: [
    drawCurve(-0.62, -0.72, -0.68, -0.3, -0.3, 0.02, 0, 0.02, 0.09), drawCurve(0, 0.02, 0.3, 0.02, 0.68, -0.3, 0.62, -0.72, 0.09),
    drawCurve(0.62, -0.72, 0.58, -1.14, 0.22, -0.92, 0, -0.9, 0.09), drawCurve(0, -0.9, -0.22, -0.92, -0.58, -1.14, -0.62, -0.72, 0.09),
    ...drawBothSides(...drawRing(0.34, 0.6, 0.22, 0.29, 0.09), ...drawRing(0.89, 0.14, 0.2, 0.26, 0.09)),
  ],
  claw: [-0.6, 0.08, 0.76].flatMap((x) => [
    drawCurve(x - 0.42, 0.95, x + 0.1, 0.65, x + 0.3, -0.05, x + 0.06, -1.05), drawCurve(x + 0.02, 1.02, x + 0.45, 0.55, x + 0.45, -0.2, x + 0.06, -1.05),
    drawLine(x - 0.42, 0.95, x + 0.02, 1.02),
  ]),
  flame: [
    drawCurve(0, -1.1, -0.75, -1.05, -0.95, -0.25, -0.55, 0.45, 0.09), drawCurve(-0.55, 0.45, -0.5, 0.15, -0.38, 0.05, -0.22, 0.02, 0.09),
    drawCurve(-0.22, 0.02, -0.4, 0.5, 0.15, 0.7, 0.05, 1.2, 0.09), drawCurve(0.05, 1.2, 0.35, 0.7, 1.0, 0.25, 0.78, -0.4, 0.09), drawCurve(0.78, -0.4, 0.65, -0.85, 0.4, -1.1, 0, -1.1, 0.09),
    drawCurve(0, -1.05, -0.45, -0.9, -0.4, -0.45, 0.08, 0.02, THIN), drawCurve(0.08, 0.02, 0.05, -0.45, 0.55, -0.7, 0, -1.05, THIN),
  ],
  drop: [
    ...drawBothSides(drawCurve(0, 1.18, 0.15, 0.65, 0.72, 0.1, 0.72, -0.38, 0.09)),
    drawArc(0, -0.38, 0.72, 0.72, 180, 360, 0.09), drawArc(0, -0.38, 0.46, 0.46, 195, 260),
  ],
  heart: drawBothSides(drawCurve(0, 0.45, 0.2, 1.15, 1.2, 1.1, 1.12, 0.28, 0.1), drawCurve(1.12, 0.28, 1.05, -0.28, 0.4, -0.62, 0, -1.08, 0.1)),
  star: drawPath(PLAIN, ...Array.from({ length: 11 }, (_, index): Flat => {
    const [angle, reach] = [Math.PI / 2 + (index * Math.PI) / 5, index % 2 ? 0.48 : 1.2];
    return [Math.cos(angle) * reach, Math.sin(angle) * reach - 0.08];
  })),
  moon: [
    drawArc(0, 0, 1.1, 1.1, 65, 180, 0.09), drawArc(0, 0, 1.1, 1.1, 180, 295, 0.09),
    drawCurve(0.46, 1.0, -0.5, 0.65, -0.5, -0.65, 0.46, -1.0, 0.09),
  ],
  snowflake: [
    ...listAround(3, (_, x, y) => drawLine(x * -1.18, y * -1.18, x * 1.18, y * 1.18)),
    ...listAround(6, (angle, x, y) => {
      const [corner, left, right] = [[x * 0.6, y * 0.6], angle + 0.72, angle - 0.72];
      return drawCurve(corner[0] + Math.cos(left) * 0.4, corner[1] + Math.sin(left) * 0.4, corner[0], corner[1], corner[0], corner[1], corner[0] + Math.cos(right) * 0.4, corner[1] + Math.sin(right) * 0.4);
    }),
  ],
  feather: [
    drawCurve(-0.85, -1.1, -0.35, -0.45, 0.2, 0.3, 0.85, 1.05),
    drawCurve(-0.48, -0.65, -0.85, 0.25, -0.1, 1.05, 0.85, 1.05), drawCurve(-0.48, -0.65, 0.4, -0.65, 0.95, 0.15, 0.85, 1.05),
    drawLine(-0.22, -0.3, -0.55, 0.05, THIN), drawLine(0.02, 0.02, -0.34, 0.45, THIN), drawLine(0.3, 0.38, 0, 0.8, THIN),
    drawLine(-0.22, -0.3, 0.3, -0.34, THIN), drawLine(0.02, 0.02, 0.6, 0.03, THIN), drawLine(0.3, 0.38, 0.75, 0.45, THIN),
  ],
  bell: [
    drawArc(0, 0.32, 0.56, 0.55, 0, 180, 0.09),
    ...drawBothSides(drawCurve(0.56, 0.32, 0.58, -0.3, 0.7, -0.48, 1.05, -0.65, 0.09)),
    drawLine(-1.05, -0.68, 1.05, -0.68, BOLD), drawDot(0, -0.92, 0.17), ...drawRing(0, 1.02, 0.15),
  ],
  cup: [
    ...drawRing(0, 0.75, 0.78, 0.18),
    ...drawBothSides(drawCurve(0.78, 0.75, 0.76, 0.05, 0.4, -0.18, 0, -0.18, 0.09)),
    drawLine(0, -0.18, 0, -0.9, BOLD), drawDot(0, -0.52, 0.1), ...drawRing(0, -0.95, 0.56, 0.14),
  ],
  ladder: [
    drawLine(-0.55, -1.15, -0.4, 1.15, 0.09), drawLine(0.55, -1.15, 0.4, 1.15, 0.09),
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((y) => drawLine(y * 0.065 - 0.475, y, 0.475 - y * 0.065, y)),
  ],
  anchor: [
    ...drawRing(0, 0.93, 0.2), drawLine(0, 0.73, 0, -0.95, BOLD), drawLine(-0.5, 0.45, 0.5, 0.45, 0.09),
    ...drawBothSides(drawArc(0, -0.15, 0.9, 0.85, 270, 355, BOLD), drawLine(0.92, -0.18, 0.62, -0.38), drawLine(0.92, -0.18, 1.08, -0.52)),
  ],
  footprints: [-1, 1].flatMap((side) => {
    const place = (x: number, y: number): Flat => [side * (0.48 + x * 1.25), side * 0.38 + y * 1.25];
    const curve = (...corners: Flat[]) => drawCurve(...(corners.flatMap(([x, y]) => place(x, y)) as [number, number, number, number, number, number, number, number]));
    return [
      curve([0.2, 0.22], [0.36, 0], [0.08, -0.3], [0.17, -0.5]), curve([0.17, -0.5], [0.22, -0.76], [-0.22, -0.76], [-0.15, -0.5]),
      curve([-0.15, -0.5], [-0.03, -0.25], [-0.32, -0.02], [-0.23, 0.18]), curve([-0.23, 0.18], [-0.17, 0.38], [0.12, 0.38], [0.2, 0.22]),
      ...[[-0.17, 0.5, 0.1], [0.07, 0.52, 0.07], [0.26, 0.41, 0.06]].map(([x, y, radius]) => drawDot(...place(x, y), radius)),
    ];
  }),
  boot: [
    drawLine(-0.62, 1.05, 0.14, 1.05, BOLD), drawLine(-0.56, 1.05, -0.62, -0.7),
    drawLine(0.1, 1.05, 0.08, -0.05), drawCurve(0.08, -0.05, 0.15, -0.4, 0.55, -0.3, 0.88, -0.45), drawCurve(0.88, -0.45, 1.18, -0.56, 1.15, -0.75, 1.1, -0.88),
    drawLine(-0.62, -0.7, 1.1, -0.88, 0.09), drawLine(-0.62, -0.7, -0.62, -1.08), drawLine(-0.62, -1.08, -0.22, -1.08, BOLD), drawLine(-0.22, -1.08, -0.18, -0.76),
    drawLine(-0.57, 0.75, 0.09, 0.75, THIN),
  ],
  lens: [
    ...drawRing(-0.24, 0.28, 0.76, 0.76, 0.1), drawLine(0.31, -0.27, 0.58, -0.54), drawLine(0.56, -0.52, 1.08, -1.04, 0.2),
    drawArc(-0.24, 0.28, 0.52, 0.52, 100, 170, THIN),
  ],
  mirror: [
    ...drawRing(0, 0.38, 0.72, 0.8, 0.1), ...drawRing(0, 0.38, 0.55, 0.63, THIN),
    drawLine(-0.13, -0.4, -0.11, -1.05), drawLine(0.13, -0.4, 0.11, -1.05), drawDot(0, -1.1, 0.14),
    drawLine(-0.3, 0.42, 0.06, 0.8, THIN), drawLine(-0.12, 0.18, 0.3, 0.62, THIN),
  ],
  spiral: Array.from({ length: 6 }, (_, index) => {
    const [x, radius] = [index % 2 ? -0.1 : 0.1, 0.18 + index * 0.2];
    return drawArc(x, 0, radius, radius, index * 180, index * 180 + 180, 0.09);
  }),
  bird: [
    drawCurve(0.82, 0.18, 0.65, -0.4, -0.05, -0.55, -0.62, -0.24, 0.09), drawCurve(-0.62, -0.24, -0.45, -0.08, -0.3, 0, -0.18, 0.04, 0.09),
    drawCurve(0.34, 0.14, 0.38, 0.62, 0.82, 0.62, 0.86, 0.34, 0.09), drawLine(0.86, 0.34, 1.24, 0.2), drawLine(1.24, 0.2, 0.82, 0.16), drawDot(0.64, 0.33, 0.07),
    drawCurve(0.34, 0.14, 0.3, 0.75, -0.2, 1.2, -0.98, 1.25, 0.09), drawCurve(-0.98, 1.25, -0.72, 1.05, -0.68, 0.9, -0.82, 0.76),
    drawCurve(-0.82, 0.76, -0.55, 0.76, -0.45, 0.6, -0.56, 0.42), drawCurve(-0.56, 0.42, -0.4, 0.4, -0.25, 0.25, -0.18, 0.04),
    ...drawPath(PLAIN, [-0.62, -0.24], [-1.24, -0.12], [-1.12, -0.66], [-0.45, -0.34]),
  ],
  fish: [
    drawCurve(-0.6, 0, -0.15, 0.8, 0.65, 0.65, 1.18, 0, 0.09), drawCurve(-0.6, 0, -0.15, -0.8, 0.65, -0.65, 1.18, 0, 0.09),
    drawLine(-0.6, 0, -1.2, 0.55, 0.09), drawCurve(-1.2, 0.55, -0.95, 0.15, -0.95, -0.15, -1.2, -0.55), drawLine(-1.2, -0.55, -0.6, 0, 0.09),
    drawDot(0.74, 0.14, 0.11), drawCurve(0.5, 0.45, 0.25, 0.2, 0.25, -0.2, 0.5, -0.45),
  ],
  serpent: [
    drawCurve(0.5, 0.78, -0.3, 1.3, -1.05, 0.65, -0.35, 0.22, 0.15), drawCurve(-0.35, 0.22, 0.1, -0.06, 0.95, 0, 0.75, -0.55, 0.15),
    drawCurve(0.75, -0.55, 0.55, -1.15, -0.35, -1.05, -0.65, -0.65, 0.12), drawCurve(-0.65, -0.65, -0.8, -0.45, -1.0, -0.55, -1.15, -0.72),
    ...drawRing(0.66, 0.72, 0.24, 0.17, 0.11), drawLine(0.9, 0.68, 1.07, 0.62, THIN), drawLine(1.07, 0.62, 1.22, 0.72, THIN), drawLine(1.07, 0.62, 1.2, 0.45, THIN),
  ],
  locust: [
    ...drawRing(0, -0.2, 0.17, 0.75, BOLD), drawDot(0, 0.72, 0.13),
    ...drawBothSides(
      drawCurve(0.14, 0.3, 0.7, 0.95, 1.25, 0.45, 1.18, -0.05), drawCurve(1.18, -0.05, 0.9, -0.25, 0.45, -0.05, 0.14, 0.05),
      drawLine(0.08, 0.82, 0.45, 1.2, THIN), drawLine(0.16, -0.35, 0.72, -0.72), drawLine(0.72, -0.72, 0.55, -1.18),
    ),
  ],
  spider: [
    ...drawRing(0, -0.28, 0.32, 0.4, BOLD), ...drawRing(0, 0.28, 0.17, 0.17, 0.1),
    ...drawBothSides(
      drawCurve(0.12, 0.34, 0.55, 0.95, 0.55, 0.95, 0.65, 1.15), drawCurve(0.18, 0.22, 0.95, 0.75, 0.95, 0.75, 1.22, 0.3),
      drawCurve(0.22, 0.06, 1.05, 0.1, 1.05, 0.1, 1.12, -0.6), drawCurve(0.2, -0.08, 0.75, -0.4, 0.75, -0.4, 0.55, -1.1),
    ),
  ],
  wheel: [
    ...drawRing(0, 0, 1.08, 1.08, BOLD), ...drawRing(0, 0, 0.22, 0.22, 0.09),
    ...listAround(8, (_, x, y) => drawLine(x * 0.22, y * 0.22, x * 1.04, y * 1.04)),
  ],
  gear: [
    ...listAround(6, (angle) => {
      const at = (turn: number, reach: number): Flat => [Math.cos(angle + turn) * reach, Math.sin(angle + turn) * reach];
      const [foot, head, neck, next] = [at(-0.28, 0.82), at(-0.34, 1.43), at(0.28, 0.82), at(0.77, 0.82)];
      const [far, bend, back] = [at(0.34, 1.43), at(0.45, 0.84), at(0.6, 0.84)];
      return [drawCurve(...foot, ...head, ...far, ...neck, 0.09), drawCurve(...neck, ...bend, ...back, ...next, 0.09)];
    }).flat(),
    ...drawRing(0, 0, 0.32, 0.32, 0.09),
  ],
  halo: [
    ...drawRing(0, -0.1, 1.08, 0.36, BOLD),
    ...[-1, -0.5, 0, 0.5, 1].map((lean) => drawLine(lean * 0.6, 0.5 - 0.1 * Math.abs(lean), lean * 1.05, 1.05 - 0.3 * Math.abs(lean), THIN)),
  ],
  horns: [
    ...drawBothSides(
      drawCurve(0.55, -0.75, 1.35, -0.6, 1.5, 0.3, 1.05, 1.15, 0.1), drawCurve(1.05, 1.15, 0.98, 0.4, 0.75, 0, 0.18, -0.12, 0.1),
      drawCurve(0.18, -0.12, 0.22, -0.45, 0.35, -0.65, 0.55, -0.75),
    ),
    drawCurve(-0.18, -0.12, -0.06, 0.02, 0.06, 0.02, 0.18, -0.12), drawCurve(-0.55, -0.75, -0.2, -0.95, 0.2, -0.95, 0.55, -0.75, THIN),
  ],
  fang: [
    drawCurve(-1.2, 0.5, -0.5, 0.95, 0.5, 0.95, 1.2, 0.5, BOLD),
    ...drawBothSides(drawCurve(0.82, 0.62, 0.86, 0.05, 0.72, -0.5, 0.5, -1.0, 0.09), drawCurve(0.34, 0.72, 0.3, 0.1, 0.36, -0.4, 0.5, -1.0, 0.09), drawLine(0.34, 0.66, 0.17, 0.28), drawLine(0.17, 0.28, 0, 0.64)),
  ],
  house: [
    ...drawPath(0.09, [-1.18, 0.1], [0, 1.15], [1.18, 0.1]),
    ...drawPath(PLAIN, [-0.85, 0.36], [-0.85, -1.05], [0.85, -1.05], [0.85, 0.36]),
    ...drawPath(PLAIN, [-0.25, -1.05], [-0.25, -0.35], [0.25, -0.35], [0.25, -1.05]),
    ...drawPath(PLAIN, [0.5, 0.72], [0.5, 1.1], [0.78, 1.1], [0.78, 0.47]),
  ],
  tower: [
    ...drawPath(PLAIN, [-0.75, 0.45], [-0.75, 1.15], [-0.34, 1.15], [-0.34, 0.82], [0.34, 0.82], [0.34, 1.15], [0.75, 1.15], [0.75, 0.45], [-0.75, 0.45]),
    ...drawBothSides(drawLine(0.58, -1.12, 0.48, 0.45)),
    drawLine(-0.58, -1.12, 0.58, -1.12, 0.09), drawArc(0, -1.12, 0.24, 0.55, 0, 180), drawLine(0, -0.12, 0, 0.14, 0.13),
  ],
  cauldron: [
    ...drawRing(0, 0.22, 0.95, 0.17, 0.09), drawArc(0, 0.05, 0.9, 0.95, 180, 360, 0.1),
    ...drawBothSides(drawLine(0.9, 0.05, 0.82, 0.22), drawLine(0.52, -0.72, 0.68, -1.12, BOLD), drawArc(0.92, -0.14, 0.24, 0.24, -90, 90)),
    ...drawRing(-0.3, 0.64, 0.14), ...drawRing(0.22, 0.98, 0.19),
  ],
  mushroom: [
    drawArc(0, 0.1, 1.15, 0.95, 0, 90, 0.09), drawArc(0, 0.1, 1.15, 0.95, 90, 180, 0.09), drawCurve(-1.15, 0.1, -0.5, -0.12, 0.5, -0.12, 1.15, 0.1, 0.09),
    ...drawBothSides(drawCurve(0.3, -0.06, 0.24, -0.45, 0.3, -0.8, 0.46, -1.08)), drawCurve(-0.46, -1.08, -0.15, -1.18, 0.15, -1.18, 0.46, -1.08),
    drawDot(-0.5, 0.45, 0.14), drawDot(0.12, 0.72, 0.12), drawDot(0.58, 0.36, 0.1),
  ],
  lantern: [
    drawArc(0, 0.82, 0.3, 0.34, 0, 180), drawLine(-0.32, 0.82, 0.32, 0.82),
    ...drawBothSides(drawLine(0.32, 0.82, 0.68, 0.5), drawLine(0.55, 0.5, 0.55, -0.7)),
    drawLine(-0.7, 0.5, 0.7, 0.5, 0.09), drawLine(-0.72, -0.72, 0.72, -0.72, BOLD), drawLine(-0.55, -0.98, 0.55, -0.98, 0.09),
    drawCurve(0, -0.45, -0.34, -0.4, -0.2, -0.02, 0, 0.25), drawCurve(0, -0.45, 0.34, -0.4, 0.2, -0.02, 0, 0.25),
  ],
  bow: [
    drawCurve(-0.15, 1.18, 0.25, 1.05, 0.75, 0.55, 0.5, 0.08, BOLD), drawCurve(-0.15, -1.18, 0.25, -1.05, 0.75, -0.55, 0.5, -0.08, BOLD), drawLine(0.5, -0.1, 0.5, 0.1, 0.2),
    drawLine(-0.15, 1.18, -0.68, 0, THIN), drawLine(-0.68, 0, -0.15, -1.18, THIN),
    drawLine(-0.68, 0, 1.18, 0), drawLine(1.2, 0, 0.88, 0.22), drawLine(1.2, 0, 0.88, -0.22),
    drawLine(-0.68, 0, -0.95, 0.2), drawLine(-0.68, 0, -0.95, -0.2),
  ],
  note: [
    ...drawRing(-0.62, -0.75, 0.3, 0.22, BOLD), ...drawRing(0.58, -0.52, 0.3, 0.22, BOLD), drawDot(-0.62, -0.75, 0.13), drawDot(0.58, -0.52, 0.13),
    drawLine(-0.32, -0.75, -0.32, 0.78), drawLine(0.88, -0.52, 0.88, 1.05), drawLine(-0.32, 0.78, 0.88, 1.05, 0.22), drawLine(-0.32, 0.42, 0.88, 0.69, 0.11),
  ],
  cross: drawPath(0.09, [-0.24, 1.15], [0.24, 1.15], [0.24, 0.6], [0.82, 0.6], [0.82, 0.12], [0.24, 0.12], [0.24, -1.15], [-0.24, -1.15], [-0.24, 0.12], [-0.82, 0.12], [-0.82, 0.6], [-0.24, 0.6], [-0.24, 1.15]),
  fist: [
    ...[-0.57, -0.19, 0.19, 0.57].map((x) => drawArc(x, 0.6, 0.19, 0.28, 0, 180, 0.09)),
    ...[-0.38, 0, 0.38].map((x) => drawLine(x, 0.6, x, 0.1)),
    drawLine(-0.76, 0.6, -0.76, -0.28, 0.09), drawCurve(0.76, 0.6, 0.9, 0.05, 0.85, -0.35, 0.5, -0.55, 0.09),
    drawCurve(-0.76, 0.12, -0.3, 0.12, 0.1, 0.14, 0.4, -0.02), drawCurve(0.4, -0.02, 0.62, -0.22, 0.4, -0.36, -0.1, -0.24),
    drawCurve(-0.76, -0.28, -0.6, -0.55, -0.48, -0.75, -0.48, -1.15, 0.09), drawLine(0.5, -0.55, 0.48, -1.15, 0.09),
  ],
  lips: [
    ...drawBothSides(drawCurve(1.2, 0.05, 0.75, 0.35, 0.42, 0.85, 0, 0.4, 0.09), drawCurve(1.2, 0.05, 0.75, -0.02, 0.35, 0.12, 0, 0.02)),
    drawCurve(-1.2, 0.05, -0.55, -0.95, 0.55, -0.95, 1.2, 0.05, 0.09), drawCurve(-0.4, -0.42, -0.15, -0.54, 0.15, -0.54, 0.4, -0.42, THIN),
  ],
  ear: [
    drawCurve(-0.25, 0.35, -0.3, 1.35, 1.1, 1.35, 1.05, 0.25, 0.1), drawCurve(1.05, 0.25, 1.0, -0.25, 0.65, -0.35, 0.58, -0.7, 0.1), drawCurve(0.58, -0.7, 0.5, -1.2, -0.05, -1.15, -0.12, -0.75, 0.1),
    drawCurve(0.02, 0.35, 0, 0.95, 0.8, 0.95, 0.75, 0.25), drawCurve(0.75, 0.25, 0.7, -0.05, 0.38, -0.05, 0.36, -0.4), drawCurve(0.02, 0.05, 0.45, 0.15, 0.45, -0.55, -0.02, -0.45),
    drawArc(-0.2, -0.1, 0.45, 0.45, 140, 220, THIN), drawArc(-0.2, -0.1, 0.8, 0.8, 145, 215, THIN),
  ],
  wave: [
    drawCurve(-1.25, -0.45, -0.7, -0.35, -0.75, 1.05, 0.15, 1.05, BOLD), drawCurve(0.15, 1.05, 0.85, 1.05, 1.15, 0.45, 0.85, 0.15, BOLD),
    drawCurve(0.85, 0.15, 0.85, 0.55, 0.35, 0.7, 0.15, 0.4), drawCurve(0.15, 0.4, -0.15, -0.05, 0.3, -0.45, 1.25, -0.45, 0.09),
    drawCurve(-0.6, -0.3, -0.45, 0.25, -0.3, 0.55, 0, 0.72, THIN),
    ...[-0.8, -1.12].flatMap((y) => [-1.2, -0.4, 0.4].map((x) => drawCurve(x, y, x + 0.25, y + 0.22, x + 0.55, y + 0.22, x + 0.8, y, THIN))),
  ],
  knot: drawKnot(),
  bridge: [
    drawCurve(-1.28, -0.05, -0.55, 0.45, 0.55, 0.45, 1.28, -0.05, BOLD), drawCurve(-1.28, 0.45, -0.55, 0.95, 0.55, 0.95, 1.28, 0.45),
    ...drawBothSides(drawLine(1.2, 0, 1.2, 0.5), drawLine(0.62, 0.23, 0.62, 0.73), drawLine(0.85, 0.08, 0.85, -0.7, 0.09), drawCurve(1.25, -0.85, 1.05, -0.7, 0.85, -0.7, 0.62, -0.85, THIN)),
    drawLine(0, 0.32, 0, 0.82), drawArc(0, -0.7, 0.85, 0.88, 0, 180),
  ],
  needle: [
    drawLine(-0.92, -1.08, 0.5, 0.68, 0.09), drawCurve(0.5, 0.68, 0.62, 1.05, 1.05, 1.25, 1.05, 1.05), drawCurve(1.05, 1.05, 1.05, 0.85, 0.82, 0.55, 0.5, 0.68),
    drawCurve(0.75, 0.92, 0.1, 1.35, -0.95, 0.95, -0.55, 0.4, THIN), drawCurve(-0.55, 0.4, -0.15, -0.15, 0.95, 0.15, 0.7, -0.45, THIN), drawCurve(0.7, -0.45, 0.55, -0.85, 0.75, -1.05, 1.1, -0.95, THIN),
  ],
  hook: [
    ...drawRing(0.42, 1.0, 0.17), drawLine(0.42, 0.83, 0.42, -0.45, BOLD), drawArc(-0.15, -0.45, 0.57, 0.65, 180, 360, BOLD),
    drawLine(-0.72, -0.45, -0.72, 0.18, BOLD), drawLine(-0.72, 0.2, -0.38, -0.15, 0.09),
  ],
  gem: [
    ...drawPath(0.09, [-1.12, 0.3], [-0.6, 0.85], [0.6, 0.85], [1.12, 0.3], [0, -1.1], [-1.12, 0.3], [1.12, 0.3]),
    ...drawPath(THIN, [-0.6, 0.85], [-0.38, 0.3], [0, 0.85], [0.38, 0.3], [0.6, 0.85]),
    ...drawBothSides(drawLine(0.38, 0.3, 0, -1.1, THIN)),
  ],
  mountain: [
    ...drawPath(0.09, [-1.2, -0.85], [-0.3, 0.95], [0.3, -0.02], [0.62, 0.45], [1.2, -0.85], [-1.2, -0.85]),
    ...drawPath(THIN, [-0.64, 0.33], [-0.42, 0.45], [-0.27, 0.25], [-0.13, 0.48], [0.04, 0.4]),
  ],
  bubble: [
    drawArc(0, 0, 1.05, 1.05, 0, 180), drawArc(0, 0, 1.05, 1.05, 180, 360), drawArc(0, 0, 0.74, 0.74, 105, 170, BOLD), drawDot(0.36, -0.46, 0.08),
  ],
  banner: [
    drawLine(-0.8, -1.2, -0.8, 1.05, BOLD), drawDot(-0.8, 1.15, 0.09),
    drawCurve(-0.8, 1, -0.25, 1.22, 0.35, 0.72, 1, 0.95, 0.09), drawCurve(-0.8, 0.02, -0.25, 0.24, 0.35, -0.26, 1, -0.03, 0.09),
    drawLine(1, 0.95, 0.55, 0.46), drawLine(0.55, 0.46, 1, -0.03), drawCurve(-0.45, 0.52, -0.2, 0.62, 0.05, 0.4, 0.3, 0.46, BOLD),
  ],
  jug: [
    ...drawBothSides(drawCurve(0.28, 0.62, 0.3, 0.2, 0.8, 0.1, 0.72, -0.45, 0.09), drawCurve(0.72, -0.45, 0.68, -0.85, 0.5, -1, 0.36, -1.1, 0.09)),
    drawLine(-0.36, -1.1, 0.36, -1.1, 0.09), drawLine(-0.3, 0.62, -0.34, 0.9), drawLine(0.3, 0.62, 0.34, 0.9), drawLine(-0.34, 0.9, 0.34, 0.9, 0.09),
    drawLine(-0.34, 0.9, -0.68, 1.14), drawCurve(0.3, 0.8, 1.05, 0.9, 1.15, 0.05, 0.7, -0.2, 0.09),
  ],
  bread: [
    drawCurve(-1.15, -0.25, -1.1, 0.85, 1.1, 0.85, 1.15, -0.25, BOLD), drawCurve(-1.15, -0.25, -1.05, -0.7, 1.05, -0.7, 1.15, -0.25, BOLD),
    ...[-0.6, -0.08, 0.44].map((x) => drawCurve(x, 0, x + 0.02, 0.2, x + 0.12, 0.36, x + 0.3, 0.46, 0.09)),
  ],
} satisfies Record<string, readonly Stroke[]>;

export type GlyphName = keyof typeof GLYPHS;
export const GLYPH_NAMES = Object.keys(GLYPHS) as GlyphName[];
export const isGlyphName = (form: string): form is GlyphName => Object.hasOwn(GLYPHS, form);

/// Крива в русі: кути, номер штриха й мить від появи.
type Pose = (points: Stroke["points"], seconds: number, index: number) => readonly Flat[];
const ease = (seconds: number, from: number, to: number) => { const share = Math.min(1, Math.max(0, (seconds - from) / (to - from))); return share * share * (3 - 2 * share); };
const findMiddle = (points: readonly Flat[]): Flat => [(points[0][0] + points[1][0] + points[2][0] + points[3][0]) / 4, (points[0][1] + points[1][1] + points[2][1] + points[3][1]) / 4];
const shiftAll = (points: readonly Flat[], x: number, y: number) => points.map(([side, up]): Flat => [side + x, up + y]);

const PIVOT: Flat = [0, 1.2];
const swingStroke: Pose = (points, seconds) => points.map((point) => turnFlat(point, 0.42 * Math.sin(seconds * 3.4) * Math.exp(-seconds * 0.3), PIVOT));

/// Половини сходяться з боків; штрих посередині — згори чи знизу.
const closeStroke: Pose = (points, seconds) => {
  const [x, y] = findMiddle(points);
  const gap = 0.8 * (1 - ease(seconds, 0.3, 0.55) ** 2);
  return Math.abs(x) > 0.12 ? shiftAll(points, Math.sign(x) * gap, 0) : shiftAll(points, 0, (y < 0 ? -1 : 1) * gap);
};

const SHATTERS_AT = 1;
const scatterStroke: Pose = (points, seconds, index) => {
  const flown = Math.min(0.75, Math.max(0, seconds - SHATTERS_AT));
  const [x, y] = findMiddle(points);
  const angle = Math.hypot(x, y) > 0.2 ? Math.atan2(y, x) : index * 2.4;
  const reach = flown * (1.2 + (index % 3) * 0.3);
  const spun = points.map((point) => turnFlat(point, flown * (index % 2 ? -3 : 3), [x, y]));
  return shiftAll(spun, Math.cos(angle) * reach, Math.sin(angle) * reach - flown * flown);
};

const POSES: Partial<Record<GlyphMotion, Pose>> = { swing: swingStroke, close: closeStroke, shatter: scatterStroke };

const FALLS_FOR = 0.34;
/// Висота над місцем: підйом і падіння лишаються вертикальними, хоч як лежить площина.
const LIFTS: Partial<Record<GlyphMotion, (seconds: number) => number>> = {
  rise: (seconds) => -0.55 * (1 - ease(seconds, 0, 0.7)),
  drop: (seconds) => seconds < FALLS_FOR ? 1.7 * (1 - (seconds / FALLS_FOR) ** 2) : 0.16 * Math.abs(Math.sin((seconds - FALLS_FOR) * 14)) * Math.exp(-(seconds - FALLS_FOR) * 8),
};

const TURN_SPEED = 1.5;
const LYING = 1.4;

/// lean — нахил площини назад у радіанах: 0 стоїть, чверть кола лежить горілиць.
export function drawGlyph(name: GlyphName, motion: GlyphMotion, seconds: number, lean = 0): Line[] {
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  const turn = motion === "turn" ? seconds * TURN_SPEED : 0;
  const lift = LIFTS[motion]?.(seconds) ?? 0;
  const stand = ([side, up]: Flat): Point => {
    if (lean > LYING) {
      const [x, y] = turnFlat([side, up], turn);
      return [x, y * cos + lift, -y * sin];
    }
    const [x, ahead] = [side * Math.cos(turn), -side * Math.sin(turn)];
    return [x, up * cos + ahead * sin + lift, ahead * cos - up * sin];
  };
  return GLYPHS[name].map(({ points, width }, index) => ({ width, points: (POSES[motion]?.(points, seconds, index) ?? points).map(stand) as unknown as Line["points"] }));
}
