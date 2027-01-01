import { type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { listSignStrokes } from "@/rules/world3d/spells/sign-forms";
import { drawGlow, drawShade, mix, mixColors, smooth, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { findAnchors, widenThin, type StepOf, type StepPainter } from "./painting";

type SignStep = StepOf<"sign">;
interface Stroke { width: number; from: number; to: number; points: Spot[] }

const FULL_TURN = Math.PI * 2;
const PIECE_METERS = 0.16;

/// Знак на землі пише невидима рука: штрих за штрихом, а тоді він займається світлом у тому самому порядку.
export const paintSigns: StepPainter<"sign"> = (step, show, seed) => findAnchors(step, show).flatMap((anchor) => {
  const { palette } = show.presentation, count = step.count ?? 1, random = createRandom(seed + anchor.index);
  return Array.from({ length: count }, (_, index) => {
    const angle = index / count * FULL_TURN - Math.PI / 2, away = step.around ?? 0, seat = { x: anchor.x + Math.cos(angle) * away, y: anchor.y + Math.sin(angle) * away };
    const strokes = evenWidths(measureStrokes(step, seat), step), widths = [...new Set(strokes.map(({ width }) => width))], grain = Array.from({ length: 64 }, random);
    return {
      layer: "ground" as const, startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx: CanvasRenderingContext2D, ms: number) => {
        const drawn = Math.min(1, ms / step.drawMs), shown = smooth(step.lasts, step.lasts * 0.86, ms), lit = step.lightsMs ? Math.min(1.15, (ms - step.drawMs) / step.lightsMs) : 0;
        ctx.save();
        ctx.globalAlpha *= shown;
        drawShade(ctx, seat, step.meters * 2.5, palette.dark, 0.35 * drawn);
        drawMatter(ctx, widths.map((width) => ({ meters: width, lines: strokes.filter((stroke) => stroke.width === width).map((stroke) => cutStroke(stroke, drawn)) })), step, palette, grain);
        if (drawn < 1) drawTip(ctx, strokes, drawn, palette);
        if (lit > 0) lightUp(ctx, strokes, widths, lit, ms, step, seat, palette);
        ctx.restore();
      },
    };
  });
});

const CHISEL_STEP = 0.03;
/// Різьблений гліф тесаний сотнею ширин: без округлення кожна коштує окремого набору мазків.
const evenWidths = (strokes: readonly Stroke[], { matter, meters }: SignStep): readonly Stroke[] => (matter === "inlaid" ? strokes.map((stroke) => ({ ...stroke, width: Math.max(1, Math.round(stroke.width / meters / CHISEL_STEP)) * CHISEL_STEP * meters })) : strokes);

/// Кожен штрих знає свою частку спільного шляху руки, тож довгий пишеться довше.
export function measureStrokes({ form, meters }: Pick<SignStep, "form" | "meters">, { x, y }: Spot): Stroke[] {
  const strokes = listSignStrokes(form).map(({ points, width }) => ({ width: width * meters, points: splitLine(points.map(([aside, down]) => ({ x: x + aside * meters, y: y + down * meters }))) }));
  const lengths = strokes.map(({ points }) => points.length - 1), whole = lengths.reduce((sum, length) => sum + length, 0);
  return strokes.map((stroke, index) => {
    const before = lengths.slice(0, index).reduce((sum, length) => sum + length, 0);
    return { ...stroke, from: before / whole, to: (before + lengths[index]) / whole };
  });
}

const splitLine = (points: readonly Spot[]): Spot[] => points.slice(1).reduce((line, next) => {
  const last = line[line.length - 1], parts = Math.max(1, Math.round(Math.hypot(next.x - last.x, next.y - last.y) / PIECE_METERS));
  return [...line, ...Array.from({ length: parts }, (_, part) => ({ x: mix(last.x, next.x, (part + 1) / parts), y: mix(last.y, next.y, (part + 1) / parts) }))];
}, [points[0]]);

function cutStroke({ points, from, to }: Stroke, share: number): Spot[] {
  const reached = Math.min(1, Math.max(0, (share - from) / (to - from))) * (points.length - 1), whole = Math.floor(reached), last = points[whole], next = points[whole + 1];
  if (reached <= 0) return [];
  return next ? [...points.slice(0, whole + 1), { x: mix(last.x, next.x, reached - whole), y: mix(last.y, next.y, reached - whole) }] : points;
}

interface Pass { width: number; color: string; alpha: number; shift?: number; isRough?: boolean }
const MATTERS: Record<SignStep["matter"], (palette: EffectPalette) => Pass[]> = {
  /// Крейда сиплеться: мʼякий пил довкола, щільна смуга й пропуски на нерівній землі.
  chalk: ({ dark }) => [{ width: 2.6, color: dark, alpha: 0.4, shift: 0.5 }, { width: 2.9, color: "#e9e4d6", alpha: 0.22, isRough: true }, { width: 1.25, color: "#efeade", alpha: 0.8 }, { width: 0.7, color: "#ffffff", alpha: 0.95, isRough: true }],
  burnt: ({ edge }) => [{ width: 3.4, color: "#1a100a", alpha: 0.4 }, { width: 1.7, color: "#0c0705", alpha: 0.9 }, { width: 0.6, color: edge, alpha: 0.75, isRough: true }],
  carved: () => [{ width: 2, color: "#ffffff", alpha: 0.25, shift: 0.55 }, { width: 2, color: "#0b0908", alpha: 0.5, shift: -0.2 }, { width: 1.1, color: "#0b0908", alpha: 0.9 }],
  frost: ({ body, core }) => [{ width: 3.4, color: body, alpha: 0.3, isRough: true }, { width: 1.5, color: body, alpha: 0.85 }, { width: 0.6, color: core, alpha: 1 }],
  /// Глибока борозна, залита матерією барви закляття. Заливка пласка з відблиском при краю: світла середина читалася б гумовою трубкою.
  inlaid: ({ body, dark, core }) => [{ width: 1.7, color: "#efe2c4", alpha: 0.28, shift: 0.32 }, { width: 1.65, color: "#0b0908", alpha: 0.92, shift: -0.12 }, { width: 0.85, color: mixColors(body, dark, 0.35), alpha: 1 }, { width: 0.16, color: core, alpha: 0.75, shift: -0.28 }],
  wax: ({ body, dark, core }) => [{ width: 2.3, color: dark, alpha: 0.6, shift: 0.45 }, { width: 2, color: mixColors(body, dark, 0.25), alpha: 1 }, { width: 0.5, color: core, alpha: 0.6, shift: -0.4 }],
};

/// Прохід за проходом по всіх ширинах разом: інакше борозна одного штриха перекриває заливку сусіднього.
export function drawMatter(ctx: CanvasRenderingContext2D, bands: readonly { meters: number; lines: readonly Spot[][] }[], { matter }: Pick<SignStep, "matter">, palette: EffectPalette, grain: readonly number[]): void {
  ctx.save();
  const base = ctx.globalAlpha;
  for (const { width: scale, color, alpha, shift = 0, isRough } of MATTERS[matter](palette)) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = base * alpha;
    for (const { meters, lines } of bands) {
      const width = widenThin(ctx, meters, 1.3);
      ctx.lineWidth = width * scale;
      ctx.setLineDash(isRough ? grain.slice(0, 16).map((size, index) => width * (index % 2 ? 0.7 + size * 1.6 : 1.5 + size * 5)) : []);
      ctx.beginPath();
      for (const line of lines) tracePath(ctx, line.map(({ x, y }) => ({ x: x + shift * width, y: y + shift * width })));
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTip(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], drawn: number, palette: EffectPalette): void {
  const line = strokes.find(({ from, to }) => drawn >= from && drawn < to), tip = line && cutStroke(line, drawn).at(-1);
  if (tip) drawGlow(ctx, tip, widenThin(ctx, 0.5, 14), palette.core, 0.9);
}

/// Вогонь іде тим самим шляхом: займистий край найяскравіший, позаду лишається рівний жар.
function lightUp(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], widths: readonly number[], lit: number, ms: number, { glow, meters, lightsMs = 1, drawMs }: SignStep, seat: Spot, palette: EffectPalette): void {
  const breath = 0.8 + 0.2 * Math.sin(ms / 210), done = smooth(0.95, 1.15, lit), burning = strokes.filter(({ from, to }) => lit > from && lit < to + 0.14);
  for (const width of widths) strokeGlowLine(ctx, strokes.filter((stroke) => stroke.width === width).map((stroke) => cutStroke(stroke, Math.min(1, lit))), { width: widenThin(ctx, width * 0.8, 1.1), palette, alpha: glow * 0.75 * breath });
  for (const stroke of burning) {
    const line = cutStroke(stroke, Math.min(1, lit)), front = line.at(-1);
    strokeGlowLine(ctx, [line], { width: widenThin(ctx, stroke.width * 1.1, 1.5), palette, alpha: glow * smooth(0.14, 0, lit - stroke.to) });
    if (front && lit < stroke.to) drawGlow(ctx, front, widenThin(ctx, 0.9, 20), palette.core, 1);
  }
  const flare = smooth(1, 1.12, lit) * smooth(drawMs + lightsMs * 2, drawMs + lightsMs * 1.15, ms);
  drawGlow(ctx, seat, meters * 2.6, palette.body, (0.28 * done * breath + 0.5 * flare) * glow);
}
