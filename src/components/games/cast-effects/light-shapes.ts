import type { CastField, Spot } from "@/rules/cast-show";
import { LIFT } from "./draw-solid";
import { buildNoise, drawGlow, findSprite, mix, mixColors, smooth, stampSprite, tracePath, type EffectPalette } from "./effect-brushes";
import { widenThin } from "./painting";

const MOST_CLOTS = 110;
const readSway = buildNoise(71);

type Line = Pick<CastField, "origin" | "angle" | "meters" | "width">;
const placeAlong = ({ origin, angle }: Line, along: number, aside: number): Spot => ({ x: origin.x + Math.cos(angle) * along - Math.sin(angle) * aside, y: origin.y + Math.sin(angle) * along + Math.cos(angle) * aside });

function fillSpots(ctx: CanvasRenderingContext2D, spots: readonly Spot[], color: string | CanvasGradient, alpha: number, isGlow: boolean): void {
  ctx.save();
  ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  tracePath(ctx, spots);
  ctx.fill();
  ctx.restore();
}

const BEAM_FIBRES = 9;
/// Суцільний промінь на всю ширину лінії: розжарена серцевина, живий край і нитки світла, що біжать уперед.
export function drawBeam(ctx: CanvasRenderingContext2D, ms: number, line: Line, { opensMs, lasts }: { opensMs: number; lasts: number }, palette: EffectPalette, density: number): void {
  const { origin, angle, meters, width } = line, reach = meters * smooth(0, Math.max(120, opensMs * 0.6), ms), closing = smooth(lasts - 420, lasts, ms), alpha = density * (1 - closing) * smooth(0, 70, ms);
  if (reach <= 0 || alpha <= 0) return;
  const slim = 1 - closing * 0.75;
  /// Промінь складено з мʼяких плям уздовж дороги: залиті контури лягали пласкими смугами одна на одну.
  for (const [wide, color, strength, isGlow] of [[2.3, palette.dark, 0.16, false], [2.5, palette.edge, 0.2, true], [1.5, palette.body, 0.55, false], [0.75, mixColors(palette.body, palette.core, 0.8), 0.7, false], [0.4, palette.core, 0.8, true]] as const) {
    const gap = Math.max(width * Math.min(0.26, wide * 0.24), reach / MOST_CLOTS), clots = Math.ceil(reach / gap);
    for (let clot = 0; clot <= clots; clot++) {
      const along = Math.min(reach, clot * gap), uneven = 0.86 + 0.42 * readSway(along * 1.1 - ms / 90, wide * 7), mouth = 0.45 + 0.55 * smooth(0, 1.6, along), tip = smooth(reach + 0.2, reach - width * 1.2, along);
      const size = width * wide * slim * uneven * mouth * mix(0.55, 1, tip);
      stampSprite(ctx, findSprite("glow", 0, [color, color]), { ...placeAlong(line, along, (readSway(along * 0.7 - ms / 130, 5) - 0.5) * width * 0.16), size: size * 1.5, stretch: 1 / 1.5, angle, alpha: strength * alpha * mix(0.5, 1, tip), isGlow });
    }
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  for (let fibre = 0; fibre < BEAM_FIBRES; fibre++) {
    const share = (ms / 520 + fibre * 0.618) % 1, from = share * reach, to = Math.min(reach, from + 0.9 + fibre % 3 * 0.7), aside = ((fibre * 0.382 % 1) - 0.5) * width * 0.95 * slim;
    ctx.globalAlpha = 0.65 * alpha * smooth(0, 0.15, share) * smooth(1, 0.8, share);
    ctx.strokeStyle = fibre % 2 ? palette.core : palette.body;
    ctx.lineWidth = widenThin(ctx, 0.05, 1.4);
    ctx.beginPath();
    tracePath(ctx, [placeAlong(line, from, aside), placeAlong(line, to, aside)]);
    ctx.stroke();
  }
  ctx.restore();
  drawGlow(ctx, origin, width * 1.5, palette.core, 0.75 * alpha);
  drawGlow(ctx, { x: origin.x + Math.cos(angle) * reach, y: origin.y + Math.sin(angle) * reach }, width * 1.6, palette.body, 0.5 * alpha);
}

/// Висота чарівної стіни: її верх зсунутий на мапі так само, як верх мурів і веж.
const SHEET_TALL = 2.1;
const SHADOW = { x: 0.42 * SHEET_TALL, y: 0.3 * SHEET_TALL };
const LEAST_THICK = 0.22;
const BAND_METERS = 0.55;
/// «Темний» колір світлої палітри — ще одна барва веселки, а не тінь.
const isBright = (color: string) => [1, 3, 5].reduce((sum, at) => sum + parseInt(color.slice(at, at + 2), 16), 0) > 300;

/// Стіна зі світла чи сили стоїть уздовж усієї своєї лінії: тінь на землі, прозоре полотно й ясний верхній край.
export function drawSheet(ctx: CanvasRenderingContext2D, ms: number, line: Line, { opensMs, lasts }: { opensMs: number; lasts: number }, palette: EffectPalette, density: number): void {
  const { meters, angle } = line, risen = smooth(0, Math.max(260, opensMs), ms), shown = density * smooth(lasts, lasts * 0.7, ms), thick = Math.max(LEAST_THICK, Math.min(line.width, 0.5)), isSpectrum = isBright(palette.dark);
  const lift = -SHEET_TALL * LIFT * risen, raise = ({ x, y }: Spot, share = 1): Spot => ({ x, y: y + lift * share });
  const [start, end] = [placeAlong(line, 0, 0), placeAlong(line, meters, 0)], front = Math.cos(angle) >= 0 ? 1 : -1;
  const [nearStart, nearEnd, farStart, farEnd] = [placeAlong(line, 0, thick / 2 * front), placeAlong(line, meters, thick / 2 * front), placeAlong(line, 0, -thick / 2 * front), placeAlong(line, meters, -thick / 2 * front)];
  const cast = (spot: Spot): Spot => ({ x: spot.x + SHADOW.x * risen, y: spot.y + SHADOW.y * risen });
  fillSpots(ctx, [start, end, cast(end), cast(start)], "#000000", 0.2 * shown, false);
  const hues = isSpectrum ? [palette.body, palette.core, palette.dark, palette.edge] : [palette.edge, palette.body, palette.edge, mixColors(palette.edge, palette.body, 0.4)];
  const paintAlong = (colors: readonly string[]) => {
    const ramp = ctx.createLinearGradient(start.x, start.y, end.x, end.y), stops = Math.max(4, Math.round(meters / BAND_METERS / 2));
    for (let stop = 0; stop <= stops; stop++) ramp.addColorStop(stop / stops, colors[isSpectrum ? Math.floor(stop / (stops + 1) * colors.length) : stop % colors.length]);
    return ramp;
  };
  const face = [nearStart, nearEnd, raise(nearEnd), raise(nearStart)], flank = [nearEnd, farEnd, raise(farEnd), raise(nearEnd)], roof = [raise(nearStart), raise(nearEnd), raise(farEnd), raise(farStart)];
  const tints = paintAlong(hues), lights = paintAlong(hues.map((hue) => mixColors(hue, "#ffffff", 0.55)));
  for (const [share, tuck] of [[0.5, 0], [0.35, 0.5]] as const) fillSpots(ctx, [nearStart, nearEnd, raise(nearEnd, 1 - tuck), raise(nearStart, 1 - tuck)], tints, share * shown, false);
  fillSpots(ctx, flank, tints, 0.55 * shown, false);
  fillSpots(ctx, roof, lights, 0.75 * shown, false);
  sweepSheen(ctx, ms, line, { face, raise, shown }, palette.core);
  ctx.save();
  ctx.lineJoin = ctx.lineCap = "round";
  for (const [spots, px, alpha] of [[[raise(nearStart), raise(nearEnd)], 2, 0.95], [[raise(farStart), raise(farEnd)], 1.2, 0.6], [[nearStart, nearEnd], 1.4, 0.5], [[nearStart, raise(nearStart)], 1.4, 0.7], [[nearEnd, raise(nearEnd)], 1.4, 0.7]] as const) {
    ctx.globalAlpha = alpha * shown;
    ctx.strokeStyle = lights;
    ctx.lineWidth = widenThin(ctx, 0.05, px);
    ctx.beginPath();
    tracePath(ctx, spots);
    ctx.stroke();
  }
  ctx.restore();
}

const SHEENS = 5;
/// Полиск біжить полотном навскіс: рівна напівпрозора смуга читалася б стрічкою.
function sweepSheen(ctx: CanvasRenderingContext2D, ms: number, line: Line, { face, raise, shown }: { face: readonly Spot[]; raise: (spot: Spot, share?: number) => Spot; shown: number }, color: string): void {
  ctx.save();
  ctx.beginPath();
  tracePath(ctx, face);
  ctx.clip();
  for (let sheen = 0; sheen < SHEENS; sheen++) {
    const along = ((sheen * 0.618 + ms / 9000 * (1 + sheen % 2)) % 1.1 - 0.05) * line.meters, wide = 0.12 + sheen * 0.382 % 1 * 0.4, lean = 0.7;
    fillSpots(ctx, [placeAlong(line, along, 0.3), placeAlong(line, along + wide, 0.3), raise(placeAlong(line, along + wide + lean, -0.3)), raise(placeAlong(line, along + lean, -0.3))], color, (0.2 + 0.18 * Math.sin(ms / 420 + sheen * 2)) * shown, true);
  }
  ctx.restore();
}
