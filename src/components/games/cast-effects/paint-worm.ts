import type { Spot } from "@/rules/cast-show";
import { drawShade, findSprite, mix, mixColors, smooth, stampSprite, tracePath, type EffectPalette } from "./effect-brushes";
import { moldFigure } from "./molded";
import { type Anchor, widenThin } from "./painting";

export interface Worm { anchor: Anchor; spot: Spot; heading: number; size: number; opensMs: number; lasts: number; palette: EffectPalette; colors: readonly string[]; carve: Parameters<typeof moldFigure>[0]["carve"] }
interface Ring extends Spot { share: number; girth: number; height: number }

const RINGS = 26, TEETH = 13;
const GIRTH_SHARE = 0.125, BURROW_SHARE = 0.62;
/// Хробак спершу здіймається й цілиться, а тоді раз кидається на ціль.
const BITES_AFTER_MS = 1250;

/// Живе тіло з нори до пащі: кільця тоншають до хвоста, хвиля біжить уздовж, спина вигинається над землею й кидає тінь.
export function drawWorm(ctx: CanvasRenderingContext2D, worm: Worm, ms: number): void {
  const { opensMs, lasts, size, palette } = worm, shown = smooth(0, opensMs * 0.35, ms) * smooth(lasts, lasts - 250, ms), rings = placeRings(worm, ms), girth = size * GIRTH_SHARE;
  ctx.save();
  ctx.globalAlpha *= shown;
  openBurrow(ctx, rings[0], girth, palette);
  castBodyShadow(ctx, rings, girth);
  const hide = moldFigure({ name: "wormring", colors: worm.colors, heart: 1, carve: worm.carve });
  for (const ring of rings) {
    drawShade(ctx, { x: ring.x + ring.girth * 0.12, y: ring.y + ring.girth * 0.14 }, ring.girth * 2.5, palette.dark, 0.5);
    stampSprite(ctx, hide, { ...ring, size: ring.girth * 2 });
  }
  wetBack(ctx, rings, ms);
  drawMaw(ctx, rings[rings.length - 1], worm, ms);
  ctx.restore();
}

const jolt = (from: number, long: number, ms: number) => smooth(from, from + long * 0.4, ms) * smooth(from + long, from + long * 0.5, ms);

function placeRings({ anchor, spot, heading, size, opensMs, lasts }: Worm, ms: number): Ring[] {
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)], bites = opensMs + BITES_AFTER_MS, lunges = jolt(bites, 700, ms), coils = jolt(bites - 520, 640, ms), girth = size * GIRTH_SHARE;
  const burrow = { x: spot.x - cos * size * BURROW_SHARE, y: spot.y - sin * size * BURROW_SHARE }, rests = Math.max(size * 0.45, Math.hypot(anchor.x - burrow.x, anchor.y - burrow.y) - anchor.radius - girth * 0.6);
  const out = smooth(opensMs * 0.2, opensMs * 1.15, ms) * smooth(lasts, lasts - 800, ms), long = (rests + anchor.radius * 0.5 * lunges - size * 0.13 * coils) * out, sways = size * (0.1 + 0.05 * coils) * (1 - lunges * 0.85) * out;
  return Array.from({ length: RINGS }, (_, index) => {
    const share = index / (RINGS - 1), along = long * share, aside = Math.sin(share * 5.6 - ms / 330) * sways * smooth(0, 0.3, share), squeeze = 1 + 0.1 * Math.sin(share * 13 - ms / 150);
    return { share, x: burrow.x + cos * along - sin * aside, y: burrow.y + sin * along + cos * aside, height: girth * (0.4 + 1.5 * Math.sin(share * Math.PI * 0.75)) * out, girth: girth * mix(0.5, 1, smooth(0, 0.65, share)) * squeeze * (index % 2 ? 1.05 : 0.93) * mix(0.4, 1, out) };
  });
}

const EARTH = ["#120c09", "#33251c", "#5d4838"];
function openBurrow(ctx: CanvasRenderingContext2D, spot: Spot, girth: number, { dark }: EffectPalette): void {
  stampSprite(ctx, findSprite("smoke", 2, EARTH), { x: spot.x, y: spot.y, size: girth * 5, alpha: 0.75 });
  stampSprite(ctx, findSprite("blot", 1, [mixColors(dark, "#000000", 0.7), "#050303"]), { x: spot.x, y: spot.y, size: girth * 3.6 });
}

/// Одна лінія на все тіло: тіні окремих кілець складалися б у чорну пляму.
function castBodyShadow(ctx: CanvasRenderingContext2D, rings: readonly Ring[], girth: number): void {
  ctx.save();
  ctx.strokeStyle = "#000000";
  ctx.lineCap = ctx.lineJoin = "round";
  for (const wide of [1.7, 2.2]) {
    ctx.globalAlpha *= 0.42;
    ctx.lineWidth = girth * wide;
    ctx.beginPath();
    tracePath(ctx, rings.map(({ x, y, height }) => ({ x: x + height * 0.75, y: y + height * 0.62 })));
    ctx.stroke();
    ctx.globalAlpha /= 0.42;
  }
  ctx.restore();
}

/// Мокрий блиск рветься на кільцях і ковзає спиною разом із хвилею.
function wetBack(ctx: CanvasRenderingContext2D, rings: readonly Ring[], ms: number): void {
  const wet = findSprite("glow", 0, ["#ffe9e2", "#ffffff"]);
  for (const { x, y, girth, share } of rings.filter((_, index) => index % 2)) stampSprite(ctx, wet, { x: x - girth * 0.34, y: y - girth * 0.42, size: widenThin(ctx, girth * 0.8, 3), stretch: 0.55, angle: -0.7, alpha: (0.5 + 0.35 * Math.sin(share * 9 - ms / 210)) * smooth(0, 0.25, share) });
}

/// Паща дивиться вперед: губа, темне горло й два ряди гострих зубів, що сходяться на укусі.
function drawMaw(ctx: CanvasRenderingContext2D, { x, y, girth }: Ring, { heading, opensMs, palette: { dark, edge, body } }: Worm, ms: number): void {
  const bites = opensMs + BITES_AFTER_MS, gape = mix(0.62, 1, jolt(bites - 520, 760, ms)) * (1 - 0.7 * smooth(bites + 150, bites + 230, ms) * smooth(bites + 620, bites + 420, ms)) * (1 + 0.05 * Math.sin(ms / 170));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);
  ctx.translate(girth * 0.42, 0);
  const [deep, wide] = [girth * 0.72 * gape, girth * 0.94 * mix(0.7, 1, gape)], throat = ctx.createRadialGradient(girth * 0.1, 0, 0, 0, 0, wide);
  for (const [stop, color] of [[0, "#050102"], [0.55, mixColors(dark, "#000000", 0.35)], [1, mixColors(edge, dark, 0.4)]] as const) throat.addColorStop(stop, color);
  ctx.beginPath();
  ctx.ellipse(0, 0, deep, wide, 0, 0, Math.PI * 2);
  ctx.fillStyle = throat;
  ctx.fill();
  ctx.lineWidth = girth * 0.13;
  ctx.strokeStyle = mixColors(edge, body, 0.55);
  ctx.stroke();
  for (const [row, count, reach] of [[0.6, TEETH - 3, 0.1], [0.97, TEETH, 0.19]] as const) for (let tooth = 0; tooth < count; tooth++) {
    const turn = (tooth + row) / count * Math.PI * 2, [across, down] = [Math.cos(turn), Math.sin(turn)], base = 0.5 / count * Math.PI, at = (angle: number, far: number) => ({ x: Math.cos(angle) * deep * far, y: Math.sin(angle) * wide * far });
    ctx.beginPath();
    tracePath(ctx, [at(turn - base, row), at(turn + base, row), { x: across * deep * (row - reach * 1.5), y: down * wide * (row - reach * 1.5) }]);
    ctx.fillStyle = row > 0.9 ? "#d9c39c" : "#7d5f4c";
    ctx.fill();
  }
  ctx.restore();
}
