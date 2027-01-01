import { measure, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { BOLT_JUMP_MS, buildBolt, buildBoltTwigs, drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, findStepField, listHotColors, widenThin, type Anchor, type StepOf, type StepPainter } from "./painting";
import { carveGuardian, moldFigure } from "./molded";
import { drawPalm } from "./palm";
import { drawSolid } from "./draw-solid";
import { paintSpeech } from "./paint-breaths";

const FULL_TURN = Math.PI * 2;
const onArc = ({ x, y }: Spot, radius: number, angle: number): Spot => ({ x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });
const listArc = (centre: Spot, radius: number, from: number, to: number, parts = 18): Spot[] => Array.from({ length: parts + 1 }, (_, part) => onArc(centre, radius, mix(from, to, part / parts)));

/// Половина кута, який закриває скляна заслона, і мить, на яку вона спалахує.
const FACET_HALF_TURN = 1.5;
const FACET_MS = 900;
/// Реакція не має замаху: удар уже летить, тож згори видно лише той бік, куди він прийшов.
const REACTION_MS = 100;

/// Вигнута скляна заслона з боку удару: спалахнула й зникла. Лише цілий кокон оточує фігуру — і то тонкою плівкою.
export const paintFacet: StepPainter<"facet"> = (step, show) => findAnchors({ ...step, place: "source" }, show).map((anchor) => {
  const { palette } = show.presentation, isCocoon = step.isWhole && show.presentation.windupMs > REACTION_MS, radius = anchor.radius * (isCocoon ? 1.2 * Math.max(1, step.size) : 1.42), lasts = isCocoon ? step.lasts : Math.min(step.lasts, FACET_MS);
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      if (!isCocoon) return drawFacet(ctx, { x: anchor.x, y: anchor.y, radius, angle: show.towards }, ms, palette);
      drawCocoon(ctx, { x: anchor.x, y: anchor.y, radius }, ms, palette, fadeInOut(ms, lasts, 200, lasts * 0.5));
    },
  };
});

const LIGHT_FROM = -Math.PI * 0.75;
/// Кокон — це окремі грані кришталю з відблиском лише з боку світла: суцільне сяйне коло читалося неоновим обручем.
function drawCocoon(ctx: CanvasRenderingContext2D, { x, y, radius }: Spot & { radius: number }, ms: number, palette: EffectPalette, shown: number): void {
  const panes = Math.max(9, Math.round(radius * 6)), film = ctx.createRadialGradient(x, y, radius * 0.72, x, y, radius * 1.04);
  for (const [stop, color] of [[0, `${palette.body}00`], [0.7, `${palette.edge}59`], [1, `${palette.body}00`]] as const) film.addColorStop(stop, color);
  ctx.save();
  ctx.globalAlpha *= shown;
  ctx.fillStyle = film;
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.04, 0, FULL_TURN);
  ctx.fill();
  for (let pane = 0; pane < panes; pane++) {
    const roll = (at: number) => (pane + 1) * at % 1, from = (pane + (roll(0.618) - 0.5) * 0.4) / panes * FULL_TURN + ms / 5200, to = from + FULL_TURN / panes * (0.72 + roll(0.382) * 0.3);
    const far = radius * (0.96 + roll(0.27) * 0.1), near = far - radius * (0.12 + roll(0.73) * 0.12), lit = Math.max(0, Math.cos((from + to) / 2 - LIGHT_FROM)) ** 2;
    const rim = [onArc({ x, y }, far, from), onArc({ x, y }, far * 1.03, (from + to) / 2), onArc({ x, y }, far, to)];
    ctx.fillStyle = `${pane % 2 ? palette.body : palette.edge}${pane % 3 ? "66" : "40"}`;
    ctx.beginPath();
    tracePath(ctx, [...rim, onArc({ x, y }, near, mix(from, to, 0.8)), onArc({ x, y }, near * 0.97, mix(from, to, 0.3))]);
    ctx.fill();
    const glint = Math.max(lit, smooth(0.82, 1, Math.sin(ms / 340 - pane * 0.9)));
    if (glint > 0.1) strokeGlowLine(ctx, [rim], { width: widenThin(ctx, 0.022, 1), palette, alpha: glint * shown });
  }
  ctx.restore();
}

/// Скло найтовще там, куди прийшов удар, і сходить нанівець обабіч; спалах біжить від точки удару до країв, а слідом заслона тане.
function drawFacet(ctx: CanvasRenderingContext2D, { x, y, radius, angle }: Spot & { radius: number; angle: number }, ms: number, palette: EffectPalette): void {
  const opened = mix(0.25, 1, easeOut(ms / 110)) * FACET_HALF_TURN, shown = smooth(FACET_MS, FACET_MS * 0.4, ms), struck = smooth(300, 0, ms), wave = easeOut(ms / 420) * FACET_HALF_TURN, centre = { x: 0, y: 0 }, met = { x: radius, y: 0 };
  const listRim = (thick: number, from = -opened, to = opened) => Array.from({ length: 33 }, (_, part) => { const turn = mix(from, to, part / 32); return onArc(centre, radius - radius * thick * Math.cos(Math.min(1, Math.abs(turn) / opened) * Math.PI / 2) ** 0.6, turn); });
  const outer = listRim(0), inner = listRim(0.3), glass = ctx.createRadialGradient(0, 0, radius * 0.68, 0, 0, radius);
  for (const [stop, color] of [[0, `${palette.body}26`], [0.55, `${palette.edge}73`], [0.9, `${palette.body}bf`], [1, palette.core]] as const) glass.addColorStop(stop, color);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.globalAlpha *= shown;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = `${palette.dark}59`;
  ctx.lineWidth = radius * 0.16;
  ctx.beginPath();
  tracePath(ctx, listRim(-0.05));
  ctx.stroke();
  ctx.fillStyle = glass;
  ctx.beginPath();
  tracePath(ctx, [...outer, ...inner.toReversed()]);
  ctx.fill();
  strokeGlowLine(ctx, [outer], { width: widenThin(ctx, 0.03, 1.3), palette });
  /// Косі відблиски на увігнутому боці: з них видно, що це скло, а не дуга світла.
  strokeGlowLine(ctx, [[-0.72, -0.4], [-0.32, -0.24], [0.5, 0.86]].map(([from, to]) => listRim(0.17, from * opened, to * opened)), { width: widenThin(ctx, 0.035, 1.2), palette, alpha: 0.6 });
  for (const side of [-1, 1]) drawGlow(ctx, onArc(centre, radius * 0.93, side * wave), radius * 0.6, palette.core, 0.7 * smooth(420, 120, ms));
  strokeGlowLine(ctx, [-1.25, -0.6, 0.15, 0.7, 1.3].map((lean, crack) => [met, onArc(met, radius * 0.22, Math.PI + lean), onArc(met, radius * (0.36 + crack % 2 * 0.16), Math.PI + lean * 1.25)]), { width: widenThin(ctx, 0.016, 0.8), palette, alpha: struck });
  drawGlow(ctx, met, radius * (0.9 + struck * 0.6), palette.core, struck);
  drawGlow(ctx, met, radius * 1.9, palette.body, 0.7 * struck);
  ctx.restore();
}

/// Розтин — рвана щілина з гострими кінцями й темним нутром: рівна риска читалася паличкою.
const TEAR = [[-1, 0, 0], [-0.74, 0.05, 0.03], [-0.52, 0.03, 0.09], [-0.3, 0.13, 0.04], [-0.08, 0.08, 0.14], [0.14, 0.17, 0.07], [0.33, 0.06, 0.12], [0.55, 0.09, 0.02], [0.78, 0.02, 0.05], [1, 0, 0]];
function drawTear(ctx: CanvasRenderingContext2D, { long, drawn, closed }: { long: number; drawn: number; closed: number }, palette: EffectPalette, alpha: number): void {
  const reached = mix(-1, 1, drawn), wide = long * (1 - closed * 0.85), bend = (along: number) => long * 0.07 * Math.sin(along * 2.6);
  const parts = TEAR.map(([along, over, under]) => ({ along: Math.min(along, reached), over, under }));
  const above = parts.map(({ along, over }) => ({ x: along * long, y: bend(along) - over * wide })), below = parts.map(({ along, under }) => ({ x: along * long, y: bend(along) + under * wide }));
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = palette.dark;
  ctx.beginPath();
  tracePath(ctx, [...above, ...below.reverse()]);
  ctx.fill();
  ctx.restore();
  strokeGlowLine(ctx, [above], { width: widenThin(ctx, 0.05, 1.5), palette, alpha });
  strokeGlowLine(ctx, [below], { width: widenThin(ctx, 0.025, 0.9), palette, alpha: alpha * 0.7 });
}

/// Петлі сплющені й з різним числом хвиль: рівний візерунок по колу читався неоновим обручем.
const WEAVE_WAVES = [3, 5, 4, 2];
const WEAVE_FLAT = 0.74;

/// Чуже плетіння крутиться біля того, хто чаклує; риска перетинає його — і дві половини розходяться, розпускаючи нитки.
export const paintWeave: StepPainter<"weave"> = (step, show, seed) => {
  const target = show.marks[0], spot = target ?? { ...show.aim, radius: 0.75, key: AIM_KEY, impactAt: show.schedule.impact };
  const [anchor] = findAnchors({ ...step, place: "center", when: undefined }, show), { palette } = show.presentation, random = createRandom(seed);
  const size = spot.radius * 1.75, cutAt = show.schedule.impact - anchor.startsAt, cut = show.towards + Math.PI / 2 + 0.35, loose = Array.from({ length: 9 }, () => ({ along: random() * 1.6 - 0.8, side: random() < 0.5 ? -1 : 1, bend: random() - 0.5 }));
  const foreign: EffectPalette = { core: palette.core, body: mixColors(palette.edge, "#58c8ff", 0.65), edge: mixColors(palette.edge, "#2f6bd8", 0.6), dark: palette.dark };
  const drawLoops = (ctx: CanvasRenderingContext2D, ms: number, alpha: number, grown: number) => {
    const loops = [0, 1, 2, 3].map((loop) => Array.from({ length: 61 }, (_, part) => {
      const angle = part / 60 * FULL_TURN * grown, reach = size * (0.78 + 0.22 * Math.cos(angle * WEAVE_WAVES[loop] + loop + ms / 700)), tilt = loop * 0.8 + ms / 1100;
      const { x, y } = onArc({ x: 0, y: 0 }, reach, angle), flat = y * WEAVE_FLAT;
      return { x: x * Math.cos(tilt) - flat * Math.sin(tilt), y: x * Math.sin(tilt) + flat * Math.cos(tilt) };
    }));
    strokeGlowLine(ctx, loops, { width: widenThin(ctx, 0.026, 1), palette: foreign, alpha });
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
        drawTear(ctx, { long: size * 1.5, drawn: easeOut(since / 90), closed: smooth(140, 560, since) }, palette, smooth(620, 200, since));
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
  const { edge, body, core } = palette, dark = mixColors(palette.dark, "#000000", 0.35), robe = [edge, body, core], lean = Math.cos(angle) * 0.13;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= alpha;
  drawShade(ctx, { x: size * 0.12, y: size * 0.46 }, size * 1.05, "#000000", 0.6);
  drawGlow(ctx, { x: 0, y: 0 }, size * 1.6, edge, 0.3);
  for (const [back, side] of [[0.5, -0.16], [0.4, 0.14], [0.6, 0.02], [0.85, -0.08], [1.05, 0.1]] as const) {
    stampSprite(ctx, findSprite("tongue", back * 10, robe), { x: -Math.cos(angle) * size * back * 0.75 + side * size, y: size * 0.24 - Math.sin(angle) * size * back * 0.5, size: size * 0.8, stretch: 0.6, angle: angle + Math.PI + Math.sin(ms / 340 + back * 9) * 0.1, alpha: 0.5 });
  }
  ctx.rotate(lean);
  stampSprite(ctx, moldFigure({ name: "guardian", carve: carveGuardian, colors: [dark, mixColors(dark, edge, 0.55), edge, body, core], heart: 0.55 }), { x: 0, y: Math.sin(ms / 420) * size * 0.02, size: size * 1.15, alpha: 0.88 + Math.sin(ms / 210) * 0.08 });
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
      stampSprite(ctx, findSprite("mist", 1, colors), { ...anchor, size: radius * 2.4, alpha: 0.14 * shown });
    },
  };
});

interface Blow { anchor: Anchor; ms: number; share: number; size: number; towards: number; palette: EffectPalette }

/// Серп удару: товстий посередині, гострий на кінцях, проведений рухом клинка.
function drawCrescent(ctx: CanvasRenderingContext2D, centre: Spot, radius: number, from: number, sweep: number, share: number, palette: EffectPalette): void {
  const tip = easeOut(share * 2.2), tail = Math.max(0, easeOut((share - 0.25) * 1.5)), start = from + sweep * tail, end = from + sweep * tip;
  if (tip - tail < 0.02) return;
  const outer = listArc(centre, radius, start, end), inner = outer.map((_, index) => onArc(centre, radius * (1 - 0.13 * Math.sin(Math.PI * index / 18)), mix(start, end, index / 18)));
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
  fill(palette.body, 0.6 * smooth(1, 0.5, share), false);
  fill(palette.core, 0.6 * smooth(1, 0.5, share), true);
}

const SUN_LICKS = 11, SUN_PUFFS = 7;
const SHAFT_LICKS = 11;
const SLASHES: Record<StepOf<"slash">["form"], (ctx: CanvasRenderingContext2D, blow: Blow) => void> = {
  cut: (ctx, { anchor, share, size, towards, palette }) => drawCrescent(ctx, onArc(anchor, -size * 0.75, towards), size * 1.15, towards - 1.05, 2.1, share, palette),
  ripple: (ctx, { anchor, share, size, palette }) => stampSprite(ctx, findSprite("ring", 1, [palette.body, palette.edge]), { ...anchor, size: size * (1 + easeOut(share * 1.3) * 2.4), alpha: 0.4 * smooth(1, 0.2, share) }),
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
  /// Кігті лишають рвані мокрі борозни: темні всередині, з ясною крайкою; обличчя між ними видно.
  rake: (ctx, { anchor, share, towards, palette }) => {
    const { radius } = anchor, across = towards + Math.PI / 2 + 0.35, torn = easeOut(share * 7), shown = smooth(1, 0.55, share);
    for (let claw = 0; claw < 4; claw++) {
      const aside = (claw - 1.5) * radius * 0.42, long = radius * (1.25 - Math.abs(claw - 1.5) * 0.22), gash = Array.from({ length: 13 }, (_, part) => {
        const along = part / 12 * torn, spot = onArc(onArc(anchor, aside + Math.sin(along * 3) * radius * 0.1, towards + 0.35), (along * 2 - 1) * long, across);
        return { ...spot, half: Math.sin(Math.PI * Math.min(1, along * 0.92 + 0.04)) ** 0.7 * radius * (0.055 + claw % 2 * 0.015) * (part % 3 ? 1 : 0.7) };
      });
      const side = (sign: number, grows: number) => gash.map(({ x, y, half }) => ({ x: x + Math.cos(towards + 0.35) * half * grows * sign, y: y + Math.sin(towards + 0.35) * half * grows * sign }));
      ctx.save();
      for (const [grows, color, alpha] of [[2, palette.body, 0.5], [1.4, palette.core, 0.8], [1, palette.dark, 0.95]] as const) {
        ctx.globalAlpha = alpha * shown;
        ctx.fillStyle = color;
        ctx.beginPath();
        tracePath(ctx, [...side(1, grows), ...side(-1, grows).reverse()]);
        ctx.fill();
      }
      ctx.restore();
    }
  },
  parry: (ctx, { anchor, share, size, towards, palette }) => {
    const met = onArc(anchor, size * 0.8, towards), grown = easeOut(share * 3), shown = smooth(1, 0.4, share);
    strokeGlowLine(ctx, [0.62, -0.62].map((turn) => [onArc(met, -size * grown, towards + Math.PI / 2 + turn), onArc(met, size * grown, towards + Math.PI / 2 + turn)]), { width: widenThin(ctx, size * 0.07, 2.2), palette, alpha: shown });
    drawGlow(ctx, met, size * 1.7, palette.core, smooth(0.5, 0.05, share));
  },
  arcs: (ctx, { anchor, ms, share, size, towards, palette }) => [0, 1, 2].forEach((arc) => {
    const own = Math.min(1, Math.max(0, share * 1.5 - arc * 0.22));
    if (own <= 0 || own >= 1) return;
    const jump = Math.floor(ms / BOLT_JUMP_MS), from = towards - 1.2 + arc * 2.1 + jump * 0.35, reach = anchor.radius * (1.02 + arc * 0.09), bolt = buildBolt(onArc(anchor, reach, from), onArc(anchor, reach, from + 1.5), jump * 31 + arc, 0.24, 4);
    strokeGlowLine(ctx, [bolt, ...buildBoltTwigs(bolt, 2, size * 0.55, jump + arc)], { width: widenThin(ctx, size * 0.035, 1.3), palette, alpha: smooth(1, 0.6, own) });
  }),
  /// Світло падає згори стовпом і розходиться від фігури язиками ясного полумʼя, без жодного обруча.
  shaft: (ctx, { anchor, ms, share, size, palette }) => {
    const landed = easeOut(share * 6), shown = smooth(1, 0.35, share), across = size * mix(4.2, 2, landed);
    drawShade(ctx, anchor, across * 1.5, palette.dark, 0.4 * shown);
    drawGlow(ctx, anchor, across * 1.6, palette.edge, 0.6 * shown);
    for (const column of [-0.42, 0.05, 0.46]) stampSprite(ctx, findSprite("tongue", column * 9, listHotColors(palette)), { x: anchor.x + column * size, y: anchor.y - size * (0.95 + (1 - landed) * 1.6), size: size * 3.1, stretch: 0.3, angle: Math.PI / 2, alpha: 0.6 * smooth(0.62, 0.12, share), isGlow: true });
    for (let lick = 0; lick < SHAFT_LICKS; lick++) {
      const angle = lick / SHAFT_LICKS * FULL_TURN + Math.sin(lick * 4.1) * 0.3, high = 0.75 + 0.35 * Math.sin(ms / 90 + lick * 2.3);
      stampSprite(ctx, findSprite("tongue", lick, listHotColors(palette)), { ...onArc(anchor, size * (0.75 + landed * 0.2), angle), size: size * 0.95 * high, stretch: 0.55, angle: mix(angle, -Math.PI / 2, 0.35 * Math.abs(Math.cos(angle))), alpha: 0.85 * shown, isGlow: lick % 2 === 0 });
    }
    drawGlow(ctx, anchor, across, palette.body, 0.55 * shown);
    drawGlow(ctx, anchor, across * 0.55, palette.core, 0.8 * smooth(0.6, 0, share));
  },
  /// Світло проривається з-під фігури нерівними язиками: рівне коло променів читалося б значком сонця.
  sun: (ctx, { anchor, ms, share, size, palette }) => {
    const out = easeOut(share * 2), shown = smooth(1, 0.4, share), colors = listHotColors(palette);
    drawShade(ctx, anchor, size * 2.4 * out, palette.dark, 0.35 * shown);
    drawGlow(ctx, anchor, size * 3.6 * out, palette.edge, 0.6 * shown);
    for (let lick = 0; lick < SUN_LICKS; lick++) {
      const angle = (lick + 0.45 * Math.sin(lick * 4.7)) / SUN_LICKS * FULL_TURN, breath = 0.5 + 0.5 * Math.sin(ms / (170 + lick * 23) + lick * 2.3);
      const long = size * (0.9 + 0.8 * Math.abs(Math.sin(lick * 2.9))) * (0.75 + 0.35 * breath) * out;
      stampSprite(ctx, findSprite("tongue", lick, colors), { ...onArc(anchor, size * 0.62 + long * 0.3, angle), size: long, stretch: 0.62, angle: angle + 0.3 * Math.sin(ms / 420 + lick), alpha: (0.4 + 0.4 * breath) * shown, isGlow: true });
    }
    for (let puff = 0; puff < SUN_PUFFS; puff++) {
      const angle = puff / SUN_PUFFS * FULL_TURN + Math.sin(puff * 3.3) * 0.5 + ms / 5200;
      stampSprite(ctx, findSprite("mist", puff, colors), { ...onArc(anchor, size * (0.75 + 0.4 * share), angle), size: size * 1.25, angle: puff * 1.9 + ms / 3000, alpha: 0.55 * shown, isGlow: puff % 2 === 0 });
    }
    drawGlow(ctx, anchor, size * 1.5, palette.core, 0.7 * smooth(0.7, 0, share));
  },
};

const ARROWS = 9;
const ARROW_FALL_METERS = 7;
/// Залп: стріли падають довкола цілі одна за одною й лишаються стирчати в землі.
function drawVolley(ctx: CanvasRenderingContext2D, { anchor, share, size, palette }: Blow): void {
  const style = { form: "arrow", matter: "wood", tint: palette.edge, trim: palette.core, core: palette.core } as const;
  for (let arrow = 0; arrow < ARROWS; arrow++) {
    const spot = onArc(anchor, size * (0.5 + 1.8 * ((arrow * 0.618) % 1)), arrow * 2.4 + size * 5), fallen = (share - arrow * 0.035) / 0.22;
    if (fallen > 0) drawSolid(ctx, style, { ...spot, height: ARROW_FALL_METERS * Math.max(0, 1 - fallen) ** 2 + 0.35, datum: 0, yaw: 0, pitch: -0.35, roll: Math.PI + 0.45 + 0.25 * Math.sin(arrow * 3), size: [1, 1, 1], alpha: smooth(0, 0.3, fallen) * smooth(1, 0.8, share), broken: 0 });
  }
}

export const paintSlash: StepPainter<"slash"> = (step, show) => findAnchors({ ...step, place: "targets" }, show).map((anchor) => {
  const size = Math.max(step.size * findBodyScale(anchor), anchor.radius * 1.15);
  const isVolley = step.form === "shaft" && show.presentation.steps.some((other) => other.kind === "sparks" && other.form === "rise" && other.chip === "blade");
  const draw = isVolley ? drawVolley : SLASHES[step.form];
  return { layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => draw(ctx, { anchor, ms, share: ms / step.lasts, size, towards: show.towards, palette: show.presentation.palette }) };
});

const VOICE_PARTS = 26;
/// Хвиля голосу стискає повітря: гребінь товщає на кожному складі й тоншає між ними, а за ним тягнеться подих.
const VOICE_PUFFS = 9;
function drawVoice(ctx: CanvasRenderingContext2D, mouth: Spot, reach: number, { from, to, word, alpha }: { from: number; to: number; word: number; alpha: number }, palette: EffectPalette): void {
  const swell = (share: number) => Math.sin(Math.PI * share) * (0.45 + 0.55 * Math.abs(Math.sin(share * Math.PI * (2 + word % 3) + word)));
  const bow = (back: number, wide: number) => {
    const parts = Array.from({ length: VOICE_PARTS + 1 }, (_, part) => part / VOICE_PARTS), at = (share: number, side: number) => onArc(mouth, reach - back + side * wide * swell(share), mix(from, to, share));
    ctx.beginPath();
    tracePath(ctx, [...parts.map((share) => at(share, 1)), ...parts.reverse().map((share) => at(share, -1))]);
    ctx.fill();
  };
  const thick = widenThin(ctx, 0.09, 2.6);
  for (let puff = 0; puff < VOICE_PUFFS; puff++) {
    const share = (puff + 0.5) / VOICE_PUFFS;
    stampSprite(ctx, findSprite("mist", puff + word, listHotColors(palette)), { ...onArc(mouth, reach - 0.3, mix(from, to, share)), size: 0.55 + reach * (to - from) * 0.22, angle: puff + reach, alpha: 0.6 * alpha });
  }
  ctx.save();
  const base = ctx.globalAlpha * alpha;
  for (const [back, wide, color, strength, isGlow] of [[0.1, 2.6, palette.dark, 0.28, false], [0.02, 1.9, palette.edge, 0.4, true], [0, 1, palette.body, 0.32, true], [-0.01, 0.4, palette.core, 0.25, false]] as const) {
    ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
    ctx.globalAlpha = base * strength;
    ctx.fillStyle = color;
    bow(back, thick * wide);
  }
  ctx.restore();
}

const LOOSE_WAVES = [[0, 1.5, 1], [2, 0.9, 1.16], [3.5, 1.7, 0.94]] as const;
/// Слово видно хвилями голосу, що розходяться від уст.
export const paintSyllables: StepPainter<"syllables"> = (step, show, seed) => step.course === "breath" ? paintSpeech(step, show, seed) : findAnchors({ ...step, place: "source" }, show).map((anchor) => {
  const { palette } = show.presentation, far = Math.max(anchor.radius * 2.4, Math.min(7, measure(anchor, show.aim))), isAimed = far > anchor.radius * 2.4 || show.marks.some(({ key }) => key !== anchor.key);
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const flightMs = step.lasts * 0.62, gap = (step.lasts - flightMs) / Math.max(1, step.count);
      for (let word = 0; word < step.count; word++) {
        const share = (ms - word * gap) / flightMs;
        /// Навсібіч чотирнадцять слів разом злипалися в білу квітку: лунає кожне третє.
        if (share <= 0 || share >= 1 || (!isAimed && word % 3)) continue;
        const reach = mix(anchor.radius, far, easeOut(share)), alpha = fadeInOut(share, 1, 0.15, 0.45), open = 0.5 * (1 - share * 0.35);
        if (isAimed) drawVoice(ctx, anchor, reach, { from: show.towards - open, to: show.towards + open, word, alpha }, palette);
        /// Голос навсібіч — рвані хвилі різної довжини: замкнені кола читалися б мішенню.
        else for (const [turn, long, ahead] of LOOSE_WAVES) drawVoice(ctx, anchor, reach * ahead, { from: turn + word * 2.1, to: turn + word * 2.1 + long, word, alpha: alpha * 0.55 }, palette);
      }
    },
  };
});
