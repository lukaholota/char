import { measure, turnPoint, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, findStepField, listHotColors, widenThin, type Anchor, type PaintLayer, type StepOf, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2;
const onArc = ({ x, y }: Spot, radius: number, angle: number): Spot => ({ x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });
const listArc = (centre: Spot, radius: number, from: number, to: number, parts = 18): Spot[] => Array.from({ length: parts + 1 }, (_, part) => onArc(centre, radius, mix(from, to, part / parts)));

const FACET_HALF_TURN = 0.95;

/// Коротка грань із шестикутних пластин у бік удару; ціла оболонка лише ледь вгадується довкола.
export const paintFacet: StepPainter<"facet"> = (step, show) => findAnchors({ ...step, place: "source" }, show).map((anchor) => {
  const { palette } = show.presentation, radius = anchor.radius * 1.28 * Math.max(1, step.size), contact = onArc(anchor, radius, show.towards), plate = radius * 0.2;
  const plates = [-2, -1, 0, 1, 2].flatMap((column) => [0, 1].map((row) => ({ column, row }))).filter(({ column, row }) => !(row && column === 2)).map(({ column, row }) => ({ ...onArc(anchor, radius + (row - 0.2) * plate * 1.5, show.towards + (column + (row ? 0.5 : 0)) * 0.346), angle: show.towards + (column + (row ? 0.5 : 0)) * 0.346, late: Math.abs(column) }));
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const opened = easeOut(ms / 170), shown = smooth(step.lasts, step.lasts * 0.45, ms), struck = smooth(420, 0, ms);
      if (step.isWhole) {
        ctx.save();
        ctx.globalAlpha *= 0.4 * shown * opened;
        strokeGlowLine(ctx, [listArc(anchor, radius, 0, FULL_TURN, 48)], { width: widenThin(ctx, 0.03, 1), palette });
        ctx.restore();
      }
      drawGlow(ctx, contact, radius * (1.1 + struck * 1.4), palette.body, 0.35 * shown + 0.5 * struck);
      for (const { x, y, angle, late } of plates) {
        const lit = smooth(late * 55, late * 55 + 140, ms) * shown, corners = Array.from({ length: 7 }, (_, index) => onArc({ x, y }, plate * 0.94, angle + index / 6 * FULL_TURN));
        ctx.save();
        ctx.globalAlpha *= lit * (1 - late * 0.2);
        ctx.beginPath();
        tracePath(ctx, corners);
        ctx.fillStyle = palette.edge;
        ctx.save();
        ctx.globalAlpha *= 0.42;
        ctx.fill();
        ctx.restore();
        strokeGlowLine(ctx, [corners], { width: widenThin(ctx, 0.022, 1), palette });
        ctx.restore();
      }
      strokeGlowLine(ctx, [listArc(anchor, radius * 0.9, show.towards - FACET_HALF_TURN * opened, show.towards + FACET_HALF_TURN * opened)], { width: widenThin(ctx, 0.04, 1.6), palette, alpha: shown });
      drawGlow(ctx, contact, radius * 0.7, palette.core, struck);
    },
  };
});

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

const FINGERS = [[0.42, -0.3, 0.5, -0.16], [0.5, -0.1, 0.62, -0.05], [0.48, 0.11, 0.58, 0.05], [0.4, 0.3, 0.46, 0.17], [-0.02, -0.42, 0.42, -0.85]] as const;

/// Долоня зі світла: рука цілителя, що лежить над швом і йде вздовж нього.
function drawPalm(ctx: CanvasRenderingContext2D, { x, y, angle, size }: Spot & { angle: number; size: number }, palette: EffectPalette, alpha: number): void {
  ctx.save();
  ctx.translate(x - Math.cos(angle) * size * 0.35, y - Math.sin(angle) * size * 0.35);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.5, size * 0.42, 0, 0, FULL_TURN);
  for (const [along, across, long, turn] of FINGERS) {
    const middle = { x: (along + Math.cos(turn) * long / 2) * size, y: (across + Math.sin(turn) * long / 2) * size };
    ctx.moveTo(middle.x, middle.y);
    ctx.ellipse(middle.x, middle.y, size * long / 2, size * 0.1, turn, 0, FULL_TURN);
  }
  ctx.shadowColor = palette.edge;
  ctx.shadowBlur = 14;
  ctx.lineWidth = widenThin(ctx, size * 0.07, 2);
  ctx.strokeStyle = palette.dark;
  ctx.globalAlpha *= alpha * 0.8;
  ctx.stroke();
  ctx.fillStyle = mixColors(palette.body, palette.core, 0.6);
  ctx.fill();
  ctx.restore();
}

/// Теплий шов: розхил світла стягується стібок за стібком слідом за долонею.
export const paintSeam: StepPainter<"seam"> = (step, show) => findAnchors({ ...step, place: "targets" }, show).map((anchor) => {
  const { palette } = show.presentation, length = anchor.radius * 1.5, tilt = -0.55, stitches = 9;
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const closed = smooth(step.lasts * 0.08, step.lasts * 0.7, ms), shown = fadeInOut(ms, step.lasts, 130, step.lasts * 0.25), gape = anchor.radius * 0.17;
      const openAt = (along: number) => gape * Math.sin(Math.PI * along) * smooth(closed - 0.02, closed + 0.3, along) + 0.012;
      const findLip = (side: number) => Array.from({ length: 21 }, (_, part) => ({ x: (part / 20 - 0.5) * length, y: Math.sin(part / 20 * Math.PI * 2) * length * 0.045 + side * openAt(part / 20) }));
      const lips = [findLip(-1), findLip(1)];
      ctx.save();
      ctx.translate(anchor.x, anchor.y);
      ctx.rotate(tilt);
      drawShade(ctx, { x: 0, y: 0 }, length * 1.5, palette.dark, 0.4 * shown);
      drawGlow(ctx, { x: 0, y: 0 }, length * 1.5, palette.edge, 0.25 * shown);
      ctx.beginPath();
      tracePath(ctx, [...lips[0], ...[...lips[1]].reverse()]);
      ctx.fillStyle = palette.core;
      ctx.save();
      ctx.globalAlpha *= 0.6 * shown;
      ctx.fill();
      ctx.restore();
      strokeGlowLine(ctx, lips, { width: widenThin(ctx, 0.04, 1.3), palette, alpha: shown });
      const threads = Array.from({ length: stitches }, (_, index) => (index + 0.7) / (stitches + 0.4)).filter((along) => along < closed + 0.16).map((along) => {
        const x = (along - 0.5) * length, y = Math.sin(along * Math.PI * 2) * length * 0.045, half = openAt(along) + length * 0.055;
        return [{ x: x - length * 0.022, y: y - half }, { x: x + length * 0.022, y: y + half }];
      });
      strokeGlowLine(ctx, threads, { width: widenThin(ctx, 0.032, 1.2), palette, alpha: shown });
      const palm = { x: (closed - 0.5) * length, y: Math.sin(closed * FULL_TURN) * length * 0.045 };
      drawGlow(ctx, palm, length * 0.8, palette.edge, 0.35 * shown);
      ctx.restore();
      const turned = turnPoint(palm.x, palm.y, tilt);
      drawPalm(ctx, { x: anchor.x + turned.x, y: anchor.y + turned.y, angle: show.towards, size: anchor.radius * 0.78 }, palette, shown);
    },
  };
});

const SPIRIT_TURN_MS = 5600;

/// Вартові згори: каптур, плечі, списи вперед і шати, що тануть позаду. Кожен на своєму колі, між ними лишаються просвіти.
export const paintSpirits: StepPainter<"spirits"> = (step, show, seed) => findAnchors({ ...step, place: "center" }, show).map((anchor) => {
  const field = findStepField(show.field ? null : 3, anchor, show, false), random = createRandom(seed), { palette } = show.presentation;
  const colors = step.isFell ? { ...palette, core: palette.edge, body: palette.dark } : palette, tall = Math.min(2.4, Math.max(1.5, field.meters * 0.43));
  const guards = Array.from({ length: step.count }, (_, index) => ({ turn: (index + random() * 0.3) / step.count * FULL_TURN, reach: index % 2 ? 0.86 : 0.56, late: index * 90, way: 1, sway: random() * 6 }));
  return {
    layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      for (const { turn, reach, late, sway } of guards) {
        const alpha = fadeInOut(ms - late, step.lasts - late, 420, 700), angle = turn + ms / SPIRIT_TURN_MS * FULL_TURN / 2;
        if (alpha > 0) drawSpirit(ctx, { ...onArc(field.centre, field.meters * reach + Math.sin(ms / 600 + sway) * 0.12, angle), angle: angle + Math.PI / 2, size: tall }, colors, alpha, ms + sway * 100);
      }
    },
  };
});

function drawSpirit(ctx: CanvasRenderingContext2D, { x, y, angle, size }: Spot & { angle: number; size: number }, palette: EffectPalette, alpha: number, ms: number): void {
  const robe = [palette.edge, palette.body, palette.core];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha *= alpha;
  drawShade(ctx, { x: -size * 0.2, y: size * 0.05 }, size * 1.7, palette.dark, 0.6);
  drawGlow(ctx, { x: 0, y: 0 }, size * 1.8, palette.edge, 0.35);
  for (const [back, wide, turn] of [[0.5, 1, 0.14], [0.34, 1.15, -0.12], [0.16, 1, 0.04]] as const) {
    stampSprite(ctx, findSprite("tongue", back * 10, robe), { x: -size * back, y: Math.sin(ms / 260 + back * 5) * size * 0.05, size: size * 1.05, stretch: wide, angle: Math.PI + turn, alpha: 0.7 });
  }
  const shade = mixColors(palette.edge, palette.dark, 0.55), fillShape = (color: string, corners: readonly (readonly [number, number])[]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(corners[0][0] * size, corners[0][1] * size);
    for (let index = 1; index < corners.length; index += 2) ctx.quadraticCurveTo(corners[index][0] * size, corners[index][1] * size, corners[index + 1][0] * size, corners[index + 1][1] * size);
    ctx.fill();
  };
  const outline = (color: string, wide: number, alphaShare: number, points: readonly (readonly [number, number])[]) => {
    ctx.save();
    ctx.globalAlpha *= alphaShare;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = color;
    ctx.lineWidth = wide * size;
    ctx.beginPath();
    tracePath(ctx, points.map(([along, across]) => ({ x: along * size, y: across * size })));
    ctx.stroke();
    ctx.restore();
  };
  strokeGlowLine(ctx, [[{ x: -size * 0.3, y: size * 0.3 }, { x: size * 0.62, y: size * 0.24 }]], { width: widenThin(ctx, 0.026, 1.1), palette });
  fillShape(palette.core, [[0.58, 0.2], [0.68, 0.22], [0.82, 0.232], [0.68, 0.25], [0.58, 0.28]]);
  /// Наплічники, руки до списа й щита, шолом із гребенем.
  outline(shade, 0.17, 0.75, [[-0.03, -0.2], [0, 0], [-0.03, 0.2]]);
  outline(palette.body, 0.12, 1, [[-0.03, -0.2], [0, 0], [-0.03, 0.2]]);
  outline(palette.body, 0.055, 1, [[-0.02, 0.24], [0.1, 0.31], [0.2, 0.265]]);
  outline(palette.body, 0.055, 1, [[-0.02, -0.24], [0.1, -0.27], [0.18, -0.2]]);
  outline(shade, 0.09, 0.8, [[0.13, -0.33], [0.21, -0.26], [0.23, -0.17], [0.21, -0.07]]);
  outline(palette.core, 0.05, 1, [[0.13, -0.33], [0.21, -0.26], [0.23, -0.17], [0.21, -0.07]]);
  outline(shade, 0.25, 0.8, [[0.02, 0], [0.021, 0]]);
  outline(palette.body, 0.2, 1, [[0.02, 0], [0.021, 0]]);
  outline(palette.core, 0.045, 1, [[-0.12, 0], [0.09, 0]]);
  outline(shade, 0.022, 0.9, [[0.1, -0.055], [0.115, 0], [0.1, 0.055]]);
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
