import { measure, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, findStepField, listHotColors, widenThin, type Anchor, type PaintLayer, type StepOf, type StepPainter } from "./painting";
import { carveGuardian, moldFigure } from "./molded";
import { drawPalm } from "./palm";

const FULL_TURN = Math.PI * 2;
const onArc = ({ x, y }: Spot, radius: number, angle: number): Spot => ({ x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });
const listArc = (centre: Spot, radius: number, from: number, to: number, parts = 18): Spot[] => Array.from({ length: parts + 1 }, (_, part) => onArc(centre, radius, mix(from, to, part / parts)));

/// Половина кута, який закриває грань, і мить, на яку вона спалахує.
const FACET_HALF_TURN = 0.5;
const FACET_MS = 640;

/// Одна коротка грань скла там, куди прийшов удар: спалахнула й зникла. Лише цілий кокон оточує фігуру — і то тонкою плівкою.
export const paintFacet: StepPainter<"facet"> = (step, show) => findAnchors({ ...step, place: "source" }, show).map((anchor) => {
  const { palette } = show.presentation, radius = anchor.radius * 1.2 * (step.isWhole ? Math.max(1, step.size) : 1), lasts = step.isWhole ? step.lasts : Math.min(step.lasts, FACET_MS);
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      if (!step.isWhole) return drawFacet(ctx, { x: anchor.x, y: anchor.y, radius, angle: show.towards }, ms, palette);
      const shown = fadeInOut(ms, lasts, 200, lasts * 0.5);
      stampSprite(ctx, findSprite("ring", 1, [palette.edge, palette.body]), { x: anchor.x, y: anchor.y, size: radius * 2.25, alpha: 0.45 * shown });
      strokeGlowLine(ctx, [listArc(anchor, radius, 0, FULL_TURN, 48)], { width: widenThin(ctx, 0.03, 1), palette, alpha: 0.7 * shown });
    },
  };
});

/// Грань нахилена від фігури: ближній край вужчий, дальній ширший і яскравіший, а від точки удару склом біжать тріщинки світла.
function drawFacet(ctx: CanvasRenderingContext2D, { x, y, radius, angle }: Spot & { radius: number; angle: number }, ms: number, palette: EffectPalette): void {
  const opened = easeOut(ms / 90), shown = smooth(FACET_MS, FACET_MS * 0.4, ms), struck = smooth(260, 0, ms), wide = radius * Math.sin(FACET_HALF_TURN) * opened, near = radius * 0.84, far = radius * 1.14, middle = { x: (near + far) / 2, y: 0 };
  const plate = [{ x: near, y: -wide * 0.72 }, { x: far * 0.97, y: -wide }, { x: far * 1.05, y: -wide * 0.3 }, { x: far * 1.05, y: wide * 0.3 }, { x: far * 0.97, y: wide }, { x: near, y: wide * 0.72 }];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  drawShade(ctx, middle, radius * 1.3, palette.dark, 0.5 * shown);
  drawGlow(ctx, middle, radius * (0.9 + struck), palette.body, 0.35 * shown + 0.6 * struck);
  const glass = ctx.createLinearGradient(near, -wide, far, wide);
  for (const [stop, color] of [[0, palette.edge], [0.4, palette.body], [0.5, palette.core], [0.6, palette.body], [1, palette.edge]] as const) glass.addColorStop(stop, color);
  ctx.beginPath();
  tracePath(ctx, plate);
  ctx.closePath();
  ctx.fillStyle = glass;
  ctx.globalAlpha *= shown;
  ctx.save();
  ctx.globalAlpha *= 0.62;
  ctx.fill();
  ctx.restore();
  strokeGlowLine(ctx, [[...plate, plate[0]]], { width: widenThin(ctx, 0.02, 0.8), palette, alpha: 0.85 });
  strokeGlowLine(ctx, [plate.slice(1, 5)], { width: widenThin(ctx, 0.045, 1.6), palette });
  strokeGlowLine(ctx, [-0.8, -0.35, 0.2, 0.7].map((lean) => [middle, { x: middle.x + (lean > 0 ? 1 : -1) * radius * 0.13, y: wide * lean }]), { width: widenThin(ctx, 0.014, 0.7), palette, alpha: struck });
  drawGlow(ctx, { x: far, y: 0 }, radius * 0.75, palette.core, struck);
  ctx.restore();
}

/// Чуже плетіння крутиться біля того, хто чаклує; риска перетинає його — і дві половини розходяться, розпускаючи нитки.
export const paintWeave: StepPainter<"weave"> = (step, show, seed) => {
  const target = show.marks[0], spot = target ?? { ...show.aim, radius: 0.75, key: AIM_KEY, impactAt: show.schedule.impact };
  const [anchor] = findAnchors({ ...step, place: "center", when: undefined }, show), { palette } = show.presentation, random = createRandom(seed);
  const size = spot.radius * 1.75, cutAt = show.schedule.impact - anchor.startsAt, cut = show.towards + Math.PI / 2 + 0.35, loose = Array.from({ length: 9 }, () => ({ along: random() * 1.6 - 0.8, side: random() < 0.5 ? -1 : 1, bend: random() - 0.5 }));
  const foreign: EffectPalette = { core: palette.core, body: mixColors(palette.edge, "#58c8ff", 0.65), edge: mixColors(palette.edge, "#2f6bd8", 0.6), dark: palette.dark };
  const drawLoops = (ctx: CanvasRenderingContext2D, ms: number, alpha: number, grown: number) => {
    const loops = [0, 1, 2, 3].map((loop) => Array.from({ length: 61 }, (_, part) => {
      const angle = part / 60 * FULL_TURN * grown, reach = size * (0.74 + 0.2 * Math.cos(angle * 6 + loop * Math.PI / 2 + ms / 700));
      return onArc({ x: 0, y: 0 }, reach, angle + loop * 0.7 + ms / 1100);
    }));
    strokeGlowLine(ctx, [...loops, listArc({ x: 0, y: 0 }, size, 0, FULL_TURN * grown, 40)], { width: widenThin(ctx, 0.026, 1), palette: foreign, alpha });
  };
  return [{
    layer: findBodyLayer(spot), startsAt: anchor.startsAt, lasts: step.lasts + 250,
    paint: (ctx, ms) => {
      const since = ms - cutAt, apart = Math.max(0, easeOut(since / 520)), alpha = smooth(step.lasts + 250, cutAt + 180, ms);
      ctx.save();
      ctx.translate(spot.x, spot.y);
      drawShade(ctx, { x: 0, y: 0 }, size * 2.6, palette.dark, 0.45 * alpha);
      if (since < 0) drawLoops(ctx, ms, 1, easeOut(ms / Math.max(80, cutAt * 0.8)));
      else for (const side of [-1, 1]) {
        ctx.save();
        ctx.rotate(cut);
        ctx.translate(0, side * apart * size * 0.42);
        ctx.rotate(side * apart * 0.2);
        ctx.beginPath();
        ctx.rect(-size * 1.6, side > 0 ? 0 : -size * 1.6, size * 3.2, size * 1.6);
        ctx.clip();
        ctx.rotate(-cut);
        drawLoops(ctx, cutAt, alpha, 1);
        ctx.restore();
      }
      if (since >= 0) {
        ctx.rotate(cut);
        strokeGlowLine(ctx, loose.map(({ along, side, bend }) => [{ x: along * size, y: side * apart * size * 0.42 }, { x: (along + bend * 0.2) * size, y: side * size * (apart * 0.2 + 0.08) }, { x: (along + bend * 0.5) * size, y: side * apart * size * 0.02 }]), { width: widenThin(ctx, 0.025, 0.9), palette: foreign, alpha: alpha * 0.8 });
        const drawn = easeOut(since / 90), length = size * 1.55;
        strokeGlowLine(ctx, [[{ x: -length, y: 0 }, { x: mix(-length, length, drawn), y: 0 }]], { width: widenThin(ctx, 0.11, 3), palette, alpha: smooth(620, 140, since) });
      }
      ctx.restore();
    },
  }];
};

/// Рана зі світла: губи тепла стягуються від обох кінців до середини, лишаючи стібки шва. Долоня над нею — лише мʼяка тінь руки.
export const paintSeam: StepPainter<"seam"> = (step, show) => findAnchors({ ...step, place: "targets" }, show).map((anchor) => {
  const { palette } = show.presentation, { radius } = anchor, length = radius * 1.62, tilt = -0.5, parts = 36;
  const findSpine = (along: number): Spot => ({ x: (along - 0.5) * length, y: Math.sin(along * FULL_TURN) * length * 0.05 });
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const wound = easeOut(ms / 160), open = 1 - smooth(step.lasts * 0.16, step.lasts * 0.68, ms), shown = smooth(step.lasts, step.lasts * 0.8, ms), met = smooth(0.12, 0, open);
      const findGape = (along: number) => radius * 0.17 * wound * Math.max(0, 1 - ((along - 0.5) * 2 / Math.max(0.02, open)) ** 2) * open ** 0.45;
      const lips = [-1, 1].map((side) => Array.from({ length: parts + 1 }, (_, part) => part / parts).filter((along) => Math.abs(along - 0.5) * 2 <= open).map((along) => ({ ...findSpine(along), y: findSpine(along).y + side * findGape(along) })));
      const scar = Array.from({ length: parts + 1 }, (_, part) => findSpine(part / parts)), stitches = Array.from({ length: 11 }, (_, index) => (index + 0.5) / 11).filter((along) => Math.abs(along - 0.5) * 2 > open);
      ctx.save();
      ctx.translate(anchor.x, anchor.y);
      drawPalm(ctx, { x: 0, y: 0, angle: show.towards, size: radius * 0.8 }, palette, 0.2 * shown * smooth(0, 200, ms));
      ctx.rotate(tilt);
      stampSprite(ctx, findSprite("glow", 0, [palette.dark, palette.dark]), { x: 0, y: 0, size: length * 1.3, stretch: 0.62, alpha: 0.75 * shown });
      stampSprite(ctx, findSprite("glow", 0, [palette.edge, palette.edge]), { x: 0, y: 0, size: length * 1.35, stretch: 0.6, alpha: 0.45 * shown, isGlow: true });
      strokeGlowLine(ctx, [scar], { width: widenThin(ctx, 0.02, 1.1), palette, alpha: shown * mix(0.75, 1, met) });
      if (lips[0].length > 2) {
        ctx.save();
        ctx.globalAlpha *= shown;
        ctx.beginPath();
        tracePath(ctx, [...lips[0], ...lips[1].toReversed()]);
        ctx.fillStyle = mixColors(palette.edge, palette.dark, 0.72);
        ctx.fill();
        ctx.clip();
        stampSprite(ctx, findSprite("glow", 0, [palette.edge, palette.body]), { x: 0, y: 0, size: length * open * 1.05, stretch: 0.2, alpha: 0.6 });
        ctx.restore();
        strokeGlowLine(ctx, lips, { width: widenThin(ctx, 0.022, 1.2), palette, alpha: shown });
      }
      strokeGlowLine(ctx, stitches.map((along) => {
        const { x, y } = findSpine(along), half = length * mix(0.07, 0.04, smooth(0, 0.3, Math.abs(along - 0.5) * 2 - open));
        return [{ x: x - length * 0.016, y: y - half }, { x: x + length * 0.016, y: y + half }];
      }), { width: widenThin(ctx, 0.013, 0.8), palette, alpha: 0.85 * shown });
      if (open > 0.02) for (const end of [0.5 - open / 2, 0.5 + open / 2]) drawGlow(ctx, findSpine(end), length * 0.22, palette.core, shown);
      drawGlow(ctx, { x: 0, y: 0 }, length * 1.1, palette.body, 0.8 * met * smooth(step.lasts, step.lasts * 0.66, ms));
      ctx.restore();
    },
  };
});

const SPIRIT_TURN_MS = 5600;

/// Вартові в каптурах зі щитом і списом пливуть колом. Шлях кожного обгинає фігури, лишаючи їм просвіт.
export const paintSpirits: StepPainter<"spirits"> = (step, show, seed) => findAnchors({ ...step, place: "center" }, show).map((anchor) => {
  const field = findStepField(show.field ? null : 3, anchor, show, false), random = createRandom(seed), { palette } = show.presentation;
  const colors = step.isFell ? { ...palette, core: palette.edge, body: palette.dark } : palette, tall = Math.min(2.4, Math.max(1.5, field.meters * 0.43));
  const guards = Array.from({ length: step.count }, (_, index) => ({ turn: (index + random() * 0.3) / step.count * FULL_TURN, reach: field.meters * (index % 2 ? 0.86 : 0.56), late: index * 90, sway: random() * 6 }));
  const figures = show.figures.map(({ x, y, radius }) => ({ angle: Math.atan2(y - field.centre.y, x - field.centre.x), far: measure(field.centre, { x, y }), clear: radius + tall * GUARD_HALF_SHARE }));
  const findSpot = ({ turn, reach, sway }: (typeof guards)[number], ms: number) => {
    const angle = turn + ms / SPIRIT_TURN_MS * FULL_TURN / 2;
    return onArc(field.centre, steerAround(reach + Math.sin(ms / 600 + sway) * 0.12, angle, figures), angle);
  };
  return {
    layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      for (const guard of guards) {
        const alpha = fadeInOut(ms - guard.late, step.lasts - guard.late, 420, 700), spot = findSpot(guard, ms), ahead = findSpot(guard, ms + 120);
        if (alpha > 0) drawSpirit(ctx, { ...spot, angle: Math.atan2(ahead.y - spot.y, ahead.x - spot.x), size: tall }, colors, alpha, ms + guard.sway * 100);
      }
    },
  };
});

const GUARD_HALF_SHARE = 0.55;
interface Bypassed { angle: number; far: number; clear: number }

/// Дуга обходить фігуру з того боку, з якого вже летить; усередину — лише коли там є місце.
export function steerAround(reach: number, angle: number, figures: readonly Bypassed[]): number {
  return figures.reduce((held, { angle: seat, far, clear }) => {
    const apart = far * Math.sin(Math.min(Math.PI / 2, Math.abs(Math.atan2(Math.sin(angle - seat), Math.cos(angle - seat)))));
    if (far && Math.cos(angle - seat) <= 0 || apart >= clear) return held;
    const middle = far * (far ? Math.cos(angle - seat) : 1), half = Math.sqrt(clear ** 2 - apart ** 2), inner = middle - half, isInside = held <= middle && inner > clear;
    return isInside ? Math.min(held, inner) : Math.max(held, middle + half);
  }, reach);
}

/// Вартовий завжди стоїть догори, як і портрети фігур: повернутий «зверху» він читався жуком. Рух видно з нахилу й шат, що відстають.
function drawSpirit(ctx: CanvasRenderingContext2D, { x, y, angle, size }: Spot & { angle: number; size: number }, palette: EffectPalette, alpha: number, ms: number): void {
  const { dark, edge, body, core } = palette, robe = [edge, body, core], lean = Math.cos(angle) * 0.13;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= alpha;
  drawShade(ctx, { x: 0, y: size * 0.42 }, size * 0.95, mixColors(dark, "#000000", 0.5), 0.6);
  drawGlow(ctx, { x: 0, y: 0 }, size * 1.5, edge, 0.4);
  for (const [back, side] of [[0.5, -0.16], [0.4, 0.14], [0.6, 0.02]] as const) {
    stampSprite(ctx, findSprite("tongue", back * 10, robe), { x: -Math.cos(angle) * size * back * 0.75 + side * size, y: size * 0.24 - Math.sin(angle) * size * back * 0.5, size: size * 0.8, stretch: 0.6, angle: angle + Math.PI + Math.sin(ms / 340 + back * 9) * 0.1, alpha: 0.28 });
  }
  ctx.rotate(lean);
  stampSprite(ctx, moldFigure({ name: "guardian", carve: carveGuardian, colors: [dark, edge, body, core], heart: 0.78 }), { x: 0, y: Math.sin(ms / 420) * size * 0.02, size: size * 1.15, alpha: 0.92 + Math.sin(ms / 210) * 0.08 });
  ctx.restore();
}

/// Покрив на фігурі: барва по краю, а посередині прозоро, щоб обличчя й хіти читалися.
export const paintVeil: StepPainter<"veil"> = (step, show, seed) => findAnchors({ ...step, place: "targets" }, show).map((anchor) => {
  const { palette } = show.presentation, random = createRandom(seed + anchor.index), radius = anchor.radius;
  const tufts = Array.from({ length: 11 }, (_, index) => ({ angle: (index + random() * 0.5) / 11 * FULL_TURN, variant: index, size: radius * (0.75 + random() * 0.45) }));
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const shown = fadeInOut(ms, step.lasts, 200, step.lasts * 0.45), look = step.coat === "hot" ? "flame" : step.coat === "rime" ? "blot" : "mist", colors = step.coat === "rime" ? [palette.body, palette.core] : listHotColors(palette);
      drawGlow(ctx, anchor, radius * 3.1, palette.edge, 0.4 * shown);
      for (const { angle, variant, size } of tufts) stampSprite(ctx, findSprite(look, variant, colors), { ...onArc(anchor, radius * 0.95, angle + ms / 5000), size, angle: angle * 2 + ms / 900, alpha: 0.72 * shown });
      stampSprite(ctx, findSprite("ring", 0, colors), { ...anchor, size: radius * 2.5, alpha: 0.8 * shown });
      stampSprite(ctx, findSprite("mist", 1, colors), { ...anchor, size: radius * 2.4, alpha: 0.28 * shown });
    },
  };
});

interface Blow { anchor: Anchor; ms: number; share: number; size: number; towards: number; palette: EffectPalette }

/// Серп удару: товстий посередині, гострий на кінцях, проведений рухом клинка.
function drawCrescent(ctx: CanvasRenderingContext2D, centre: Spot, radius: number, from: number, sweep: number, share: number, palette: EffectPalette): void {
  const tip = easeOut(share * 2.2), tail = Math.max(0, easeOut((share - 0.25) * 1.5)), start = from + sweep * tail, end = from + sweep * tip;
  if (tip - tail < 0.02) return;
  const outer = listArc(centre, radius, start, end), inner = outer.map((_, index) => onArc(centre, radius * (1 - 0.24 * Math.sin(Math.PI * index / 18)), mix(start, end, index / 18)));
  const fill = (color: string, alpha: number, isGlow: boolean) => {
    ctx.save();
    ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
    ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    tracePath(ctx, [...outer, ...inner.reverse()]);
    ctx.fill();
    ctx.restore();
  };
  strokeGlowLine(ctx, [outer], { width: widenThin(ctx, 0.05, 1.6), palette, alpha: smooth(1, 0.5, share) });
  fill(palette.body, 0.75 * smooth(1, 0.5, share), false);
  fill(palette.core, 0.6 * smooth(1, 0.5, share), true);
}

const SLASHES: Record<StepOf<"slash">["form"], (ctx: CanvasRenderingContext2D, blow: Blow) => void> = {
  cut: (ctx, { anchor, share, size, towards, palette }) => drawCrescent(ctx, onArc(anchor, -size * 0.75, towards), size * 1.15, towards - 1.05, 2.1, share, palette),
  thrust: (ctx, { anchor, share, size, towards, palette }) => {
    const tip = easeOut(share * 3), tail = easeOut((share - 0.2) * 1.4), at = (along: number) => onArc(anchor, mix(-size * 1.7, size * 0.8, along), towards);
    strokeGlowLine(ctx, [[at(tail), at(tip)]], { width: widenThin(ctx, size * 0.08, 2.4), palette, alpha: smooth(1, 0.5, share) });
    drawGlow(ctx, at(tip), size * 0.9, palette.core, smooth(0.7, 0.1, share));
  },
  blow: (ctx, { anchor, share, size, palette }) => {
    const out = easeOut(share * 1.4), shown = smooth(1, 0.35, share);
    stampSprite(ctx, findSprite("ring", 2, listHotColors(palette)), { ...anchor, size: size * (0.8 + out * 2.2), alpha: shown });
    strokeGlowLine(ctx, Array.from({ length: 11 }, (_, ray) => [onArc(anchor, size * (0.35 + out * 0.6), ray * 0.571 + 0.2), onArc(anchor, size * (0.6 + out * (ray % 2 ? 1 : 0.7)), ray * 0.571 + 0.2)]), { width: widenThin(ctx, size * 0.05, 1.8), palette, alpha: shown });
    drawGlow(ctx, anchor, size * 1.8, palette.core, smooth(0.45, 0, share));
  },
  parry: (ctx, { anchor, share, size, towards, palette }) => {
    const met = onArc(anchor, size * 0.8, towards), grown = easeOut(share * 3), shown = smooth(1, 0.4, share);
    strokeGlowLine(ctx, [0.62, -0.62].map((turn) => [onArc(met, -size * grown, towards + Math.PI / 2 + turn), onArc(met, size * grown, towards + Math.PI / 2 + turn)]), { width: widenThin(ctx, size * 0.07, 2.2), palette, alpha: shown });
    drawGlow(ctx, met, size * 1.7, palette.core, smooth(0.5, 0.05, share));
  },
  arcs: (ctx, { anchor, share, size, towards, palette }) => [0, 1, 2].forEach((arc) => {
    const own = Math.min(1, Math.max(0, share * 1.5 - arc * 0.22));
    if (own > 0 && own < 1) drawCrescent(ctx, anchor, size * (1.15 + arc * 0.22), towards - 1.2 + arc * 2.1, arc % 2 ? -2.3 : 2.3, own, palette);
  }),
  /// Промінь згори: стиснутий круг світла впав і розтікся.
  shaft: (ctx, { anchor, share, size, palette }) => {
    const landed = easeOut(share * 6), shown = smooth(1, 0.35, share), across = size * mix(4.2, 2, landed);
    drawShade(ctx, anchor, across * 1.5, palette.dark, 0.4 * shown);
    drawGlow(ctx, anchor, across * 1.6, palette.edge, 0.6 * shown);
    stampSprite(ctx, findSprite("ring", 1, listHotColors(palette)), { ...anchor, size: across * 1.15, alpha: shown });
    drawGlow(ctx, anchor, across, palette.body, 0.75 * shown);
    drawGlow(ctx, anchor, across * 0.55, palette.core, 0.8 * smooth(0.6, 0, share));
  },
  sun: (ctx, { anchor, ms, share, size, palette }) => {
    const out = easeOut(share * 2), shown = smooth(1, 0.4, share);
    drawGlow(ctx, anchor, size * 3.6 * out, palette.edge, 0.55 * shown);
    for (let ray = 0; ray < 14; ray++) stampSprite(ctx, findSprite("tongue", ray, listHotColors(palette)), { ...onArc(anchor, size * (0.75 + out * 0.55), ray / 14 * FULL_TURN + ms / 2600), size: size * (ray % 2 ? 1.5 : 1.05), stretch: 0.32, angle: ray / 14 * FULL_TURN + ms / 2600, alpha: shown, isGlow: true });
    stampSprite(ctx, findSprite("ring", 3, listHotColors(palette)), { ...anchor, size: size * 2.1 * out, alpha: shown });
    drawGlow(ctx, anchor, size * 1.5, palette.core, 0.7 * smooth(0.7, 0, share));
  },
};

export const paintSlash: StepPainter<"slash"> = (step, show) => findAnchors({ ...step, place: "targets" }, show).map((anchor) => {
  const size = Math.max(step.size * findBodyScale(anchor), anchor.radius * 1.15);
  return { layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => SLASHES[step.form](ctx, { anchor, ms, share: ms / step.lasts, size, towards: show.towards, palette: show.presentation.palette }) };
});

const BREAK_MS = 380;

export const paintCircles: StepPainter<"circles"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const { palette } = show.presentation, random = createRandom(seed), scale = step.place === "center" ? 1 : findBodyScale(anchor);
  const isGround = step.form === "sigil", isCrown = step.form === "crown", layer: PaintLayer = isGround ? "ground" : findBodyLayer(anchor);
  const radius = Math.max(step.radius * scale, step.form === "wrap" ? anchor.radius * 1.12 : isGround && step.place !== "center" ? anchor.radius * 1.35 : 0);
  /// Вінець висить над головою: згори це кільце біля верхнього краю фігури.
  const centre = { x: anchor.x, y: anchor.y - (isCrown ? anchor.radius * 0.95 : 0) }, lastMs = step.breaksAt === undefined ? step.lasts : Math.min(step.lasts, step.breaksAt + BREAK_MS);
  const rings = Array.from({ length: step.count }, (_, index) => ({ radius: radius * (isCrown ? 1 + index * 0.24 : 1 - index * (isGround ? 0.17 : 0.11)), way: index % 2 ? -1 : 1, turn: random() * 6, late: index * 110 }));
  return {
    layer, startsAt: anchor.startsAt, lasts: lastMs,
    paint: (ctx, ms) => {
      const broken = step.breaksAt === undefined ? 0 : Math.max(0, (ms - step.breaksAt) / BREAK_MS), shown = broken ? 1 - broken : fadeInOut(ms, step.lasts, 180, Math.min(600, step.lasts * 0.35));
      if (isGround) drawShade(ctx, centre, radius * 2.5, palette.dark, 0.4 * shown);
      drawGlow(ctx, centre, radius * 2.6, palette.edge, 0.3 * shown);
      const lines = rings.flatMap(({ radius: reach, way, turn, late }) => {
        const grown = easeOut((ms - late) / 420), spin = turn + way * ms / 2200;
        if (grown <= 0) return [];
        const arcs = broken ? Array.from({ length: 6 }, (_, part) => listArc(onArc(centre, broken * reach * 0.5, spin + (part + 0.5) * FULL_TURN / 6), reach, spin + part * FULL_TURN / 6, spin + (part + 0.7) * FULL_TURN / 6, 6)) : [listArc(centre, reach, spin, spin + FULL_TURN * grown, 40)];
        const figure = step.corners >= 3 && !broken ? [Array.from({ length: step.corners + 1 }, (_, corner) => onArc(centre, reach * 0.97, spin + corner * (step.corners >= 5 ? Math.floor((step.corners - 1) / 2) : 1) / step.corners * FULL_TURN))] : [];
        return grown < 1 ? arcs : [...arcs, ...figure];
      });
      strokeGlowLine(ctx, lines, { width: widenThin(ctx, 0.035, 1.3), palette, alpha: shown });
      if (step.isRune && !broken) strokeGlowLine(ctx, listRunes(centre, radius * 0.88, radius * 0.16, ms / 3200), { width: widenThin(ctx, 0.025, 1), palette, alpha: shown * smooth(300, 600, ms) });
    },
  };
});

const RUNE_STROKES: [number, number][][] = [[[-0.4, -1], [-0.4, 1]], [[-0.4, -0.6], [0.5, 0]], [[0.4, -1], [0.4, 0.8]], [[-0.4, 0.2], [0.4, -0.5]], [[-0.4, 0.4], [0.5, 1]]];
const listRunes = (centre: Spot, radius: number, size: number, spin: number): Spot[][] => Array.from({ length: 10 }, (_, index) => index).flatMap((index) => {
  const angle = spin + index / 10 * FULL_TURN, middle = onArc(centre, radius, angle), across = angle + Math.PI / 2;
  return [0, 1, 2].map((stroke) => RUNE_STROKES[(index * 2 + stroke * (index % 3 + 1)) % RUNE_STROKES.length].map(([side, up]) => onArc(onArc(middle, side * size, across), up * size * 0.6, angle)));
});

/// Слово видно дугами голосу, що розходяться від уст, і рисками складів на них.
export const paintSyllables: StepPainter<"syllables"> = (step, show) => findAnchors({ ...step, place: "source" }, show).map((anchor) => {
  const { palette } = show.presentation, far = Math.max(anchor.radius * 2.4, Math.min(7, measure(anchor, show.aim))), isAimed = far > anchor.radius * 2.4 || show.marks.length > 0;
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const flightMs = step.lasts * 0.62, gap = (step.lasts - flightMs) / Math.max(1, step.count), half = isAimed ? 0.5 : Math.PI;
      for (let word = 0; word < step.count; word++) {
        const share = (ms - word * gap) / flightMs;
        if (share <= 0 || share >= 1) continue;
        const reach = mix(anchor.radius, far, easeOut(share)), open = half * (isAimed ? 1 - share * 0.35 : 1), alpha = fadeInOut(share, 1, 0.15, 0.45);
        strokeGlowLine(ctx, [listArc(anchor, reach, show.towards - open, show.towards + open, 24)], { width: widenThin(ctx, 0.05, 1.5), palette, alpha });
        const strokes = [-1, 0, 1].flatMap((column) => [0, 1].map((stroke) => {
          const angle = show.towards + column * open * 0.55, middle = onArc(anchor, reach + 0.28, angle);
          return RUNE_STROKES[(word * 2 + stroke + column + 1) % RUNE_STROKES.length].map(([side, up]) => onArc(onArc(middle, side * 0.17, angle + Math.PI / 2), up * 0.17, angle));
        }));
        strokeGlowLine(ctx, strokes, { width: widenThin(ctx, 0.035, 1.2), palette, alpha });
      }
    },
  };
});
