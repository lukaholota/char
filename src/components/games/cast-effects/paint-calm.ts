import { outlineField, type CastShow, type Spot } from "@/rules/cast-show";
import { drawGlow, tracePath } from "./effect-brushes";
import { fadeInOut, findBodyLayer, listLobes, widenThin, type Painting } from "./painting";

const CALM_MS = 1500;
const MISS_DASH_METERS = 0.25;

/// Зменшений рух: межа зони й кільця на цілях проступають один раз і згасають. Промах — переривчастим кільцем.
export function paintCalmShow(show: CastShow): Painting[] {
  const { field, marks, source, presentation: { palette } } = show, startsAt = 0, lasts = CALM_MS;
  const strokeCalm = (ctx: CanvasRenderingContext2D, points: readonly Spot[], ms: number, isDashed = false) => {
    ctx.beginPath();
    tracePath(ctx, points);
    ctx.closePath();
    if (isDashed) ctx.setLineDash([MISS_DASH_METERS, MISS_DASH_METERS]);
    ctx.globalAlpha = fadeInOut(ms, lasts, 250, 600);
    for (const [color, meters, px] of [["#0b0b0d", 0.14, 6], [palette.edge, 0.08, 3.5], [palette.core, 0.03, 1.5]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = widenThin(ctx, meters, px);
      ctx.stroke();
    }
  };
  const rings = marks.length ? marks : !field && source ? [{ ...source, outcome: null }] : [];
  return [
    ...(field ? [{ layer: "air" as const, startsAt, lasts, paint: (ctx: CanvasRenderingContext2D, ms: number) => {
      for (const lobe of listLobes(field)) drawGlow(ctx, lobe, lobe.across * 0.9, palette.body, 0.3 * fadeInOut(ms, lasts, 250, 600));
      strokeCalm(ctx, outlineField(field), ms);
    } }] : []),
    ...rings.map((ring) => ({ layer: findBodyLayer(ring), startsAt, lasts, paint: (ctx: CanvasRenderingContext2D, ms: number) => strokeCalm(ctx, listRing(ring), ms, ring.outcome === "miss") })),
  ];
}

const listRing = ({ x, y, radius }: Spot & { radius: number }): Spot[] => Array.from({ length: 40 }, (_, part) => ({ x: x + Math.cos(part / 20 * Math.PI) * radius * 1.12, y: y + Math.sin(part / 20 * Math.PI) * radius * 1.12 }));
