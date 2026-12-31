import type { Spot } from "@/rules/cast-show";
import { LIFT } from "./draw-solid";
import { buildNoise, drawGlow, drawShade, findSprite, mix, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { widenThin, type Anchor, type StepOf } from "./painting";

type Ctx = CanvasRenderingContext2D;
interface GlassTints { tint: string; trim: string; palette: EffectPalette }
interface GlassSize { width: number; tall: number }

const FULL_TURN = Math.PI * 2;
/// Вища за це грань затулила б пів сцени, хоч би яка була стіна.
const MOST_LIFT = 1.15;
const PANE_SHEENS = 3;
const TOUCHES = 2;

/// Скляна стіна: майже порожня грань, що піднімається над лінією, відблиски, які по ній ковзають, і кола від дотиків.
export function drawGlassStrip(ctx: Ctx, start: Spot, { width, tall }: GlassSize, angle: number, { tint, trim, palette }: GlassTints, alpha: number, ms: number, variant: number): void {
  if (alpha <= 0.004 || width <= 0) return;
  const lift = Math.min(MOST_LIFT, tall * LIFT) || 0.12, along = (far: number, up = 0): Spot => ({ x: start.x + Math.cos(angle) * far, y: start.y + Math.sin(angle) * far - lift * up });
  const face = [along(0), along(width), along(width, 1), along(0, 1)];
  ctx.save();
  ctx.globalAlpha *= alpha;
  const base = ctx.globalAlpha;
  ctx.beginPath();
  tracePath(ctx, face);
  ctx.closePath();
  const fill = ctx.createLinearGradient(0, start.y, 0, start.y - lift);
  fill.addColorStop(0, tint);
  fill.addColorStop(1, "transparent");
  ctx.fillStyle = fill;
  ctx.globalAlpha = base * 0.3;
  ctx.fill();
  ctx.clip();
  ctx.globalAlpha = base;
  for (let sheen = 0; sheen < PANE_SHEENS; sheen++) {
    const share = (ms / 4200 + sheen * 0.37 + variant * 0.21) % 1, spot = along(width * mix(-0.15, 1.15, share), 0.5);
    stampSprite(ctx, findSprite("glow", 0, [palette.core, tint]), { ...spot, size: lift * (1.7 + sheen * 0.5), stretch: 0.24, angle: angle - 1.05, alpha: 0.62 * Math.sin(Math.PI * share), isGlow: true });
  }
  for (let touch = 0; touch < (width > 1.5 ? TOUCHES : 0); touch++) {
    const life = (ms / 1700 + touch * 0.55) % 1, seat = (touch * 0.43 + Math.floor(ms / 1700 + touch * 0.55) * 0.37 + 0.2) % 0.8 + 0.1;
    stampSprite(ctx, findSprite("ring", touch, [palette.core, tint]), { ...along(width * seat, 0.5), size: lift * mix(0.2, 1.7, life), stretch: 0.8, angle, alpha: 0.7 * smooth(1, 0.3, life) });
  }
  ctx.restore();
  const isDimTop = trim === palette.dark;
  strokeGlowLine(ctx, [[along(0), along(width)]], { width: widenThin(ctx, 0.045, 1.3), palette: { ...palette, core: palette.core, body: tint }, alpha: alpha * 0.7 });
  strokeGlowLine(ctx, [[along(0, 1), along(width, 1)]], { width: widenThin(ctx, 0.02, 0.8), palette: { ...palette, core: isDimTop ? palette.edge : trim, body: tint }, alpha: alpha * (isDimTop ? 0.3 : 0.55) });
}

const RIM_PARTS = 44;
/// Скляний купол згори: чиста середина, колір густішає до країв, обідок нерівної ясності та ковзний відблиск угорі.
export function drawGlassDome(ctx: Ctx, { x, y }: Anchor, radius: number, step: StepOf<"surface">, palette: EffectPalette, alpha: number, ms: number): void {
  if (alpha <= 0.004 || radius <= 0) return;
  const tint = palette[step.tint], noise = buildNoise(17);
  drawShade(ctx, { x: x + radius * 0.12, y: y + radius * 0.16 }, radius * 2.3, "#000000", 0.16 * alpha);
  ctx.save();
  ctx.globalAlpha *= alpha;
  const base = ctx.globalAlpha, fill = ctx.createRadialGradient(x, y, radius * 0.45, x, y, radius);
  fill.addColorStop(0, "transparent");
  fill.addColorStop(1, tint);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, FULL_TURN);
  ctx.fillStyle = fill;
  ctx.globalAlpha = base * 0.42;
  ctx.fill();
  ctx.lineCap = "round";
  ctx.lineWidth = widenThin(ctx, 0.035, 1.1);
  for (let part = 0; part < RIM_PARTS; part++) {
    const from = part / RIM_PARTS * FULL_TURN, bright = noise(Math.cos(from) * 1.6 + 4, Math.sin(from) * 1.6 + ms / 1300);
    ctx.beginPath();
    ctx.arc(x, y, radius * 0.99, from, from + FULL_TURN / RIM_PARTS * 1.05);
    ctx.strokeStyle = bright > 0.52 ? palette.core : tint;
    ctx.globalAlpha = base * mix(0.12, 0.95, smooth(0.25, 0.75, bright));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, FULL_TURN);
  ctx.clip();
  ctx.globalAlpha = base;
  const slide = Math.sin(ms / 1500) * 0.12;
  stampSprite(ctx, findSprite("mist", 2, [palette.core, "#ffffff"]), { x: x - radius * (0.46 - slide), y: y - radius * 0.56, size: radius * 0.95, angle: -0.66 + slide, stretch: 0.26, alpha: 0.7 });
  stampSprite(ctx, findSprite("mist", 1, [tint, palette.core]), { x: x + radius * 0.5, y: y + radius * (0.6 - slide), size: radius * 0.7, angle: -0.7 + slide, stretch: 0.2, alpha: 0.4 });
  for (let touch = 0; touch < TOUCHES; touch++) {
    const beat = ms / 1500 + touch * 0.5, life = beat % 1, turn = Math.floor(beat) * 2.4 + touch * 2.1, spot = { x: x + Math.cos(turn) * radius * 0.82, y: y + Math.sin(turn) * radius * 0.82 };
    stampSprite(ctx, findSprite("ring", touch, [palette.core, tint]), { ...spot, size: radius * mix(0.12, 0.95, life), alpha: 0.75 * smooth(1, 0.25, life) });
    drawGlow(ctx, spot, radius * 0.35, tint, 0.6 * smooth(0.35, 0, life));
  }
  ctx.restore();
}
