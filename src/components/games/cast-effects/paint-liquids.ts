import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { buildNoise, drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { LIFT } from "./draw-solid";
import { planMire } from "./paint-mire";
import { planBreaker, planRollers, planWhirlpool } from "./paint-waves";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, findHand, widenThin, type Anchor, type PaintLayer, type StepOf, type StepPainter } from "./painting";

type LiquidStep = StepOf<"liquid">;
type Contour = readonly Spot[];
export interface Matter { palette: EffectPalette; clear: number; alpha: number; shine: number }
export interface Pour { show: CastShow; step: LiquidStep; anchor: Anchor; scale: number; seed: number; hand: Spot | null; matter: (alpha: number, shine: number) => Matter }

const FULL_TURN = Math.PI * 2;
/// Корона з висоти пташиного польоту має обійти жетон, а не накрити обличчя.
const CROWN_SCALE = 2.3;

/// Рідина з товстим краєм: крізь прозору видно мапу, а блік завжди ліворуч угорі, як у решти дощок.
export const paintLiquids: StepPainter<"liquid"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const pour: Pour = {
    show, step, anchor, scale: findBodyScale(anchor), seed: seed + anchor.index * 53, hand: show.source && findHand(show, show.source),
    matter: (alpha, shine) => ({ palette: show.presentation.palette, clear: step.clear, alpha, shine }),
  };
  const { layer, plan } = FORMS[step.form], draw = plan(pour);
  return { layer: layer ?? findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts, paint: draw };
});

export type LiquidDrawer = (ctx: CanvasRenderingContext2D, ms: number) => void;

function planPool({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const radius = Math.max(step.size * scale * 1.15, anchor.radius * 1.65), rim = planRim(seed, 72, 0.55), random = createRandom(seed);
  const bubbles = Array.from({ length: Math.round(step.foam * 34) }, () => ({ turn: random() * FULL_TURN, reach: 0.5 + random() * 0.38, size: 0.035 + random() * 0.05, late: random() }));
  return (ctx, ms) => {
    const grown = easeOut(ms / step.opensMs), dries = smooth(step.lasts * 0.7, step.lasts, ms), reach = radius * mix(0.25, 1, grown) * (1 - dries * 0.12), { palette } = matter(1, 1);
    drawFilm(ctx, [rim.map(({ x, y }) => ({ x: anchor.x + x * reach, y: anchor.y + y * reach }))], radius * 0.1, matter(1 - dries, 1));
    if (step.glow) drawGlow(ctx, anchor, reach * 2.4, palette.body, step.glow * (1 - dries));
    if (step.isMarbled) drawMarble(ctx, anchor, reach, ms, palette, grown * (1 - dries));
    for (const { turn, reach: far, size, late } of bubbles) {
      const life = (ms / 900 + late) % 1;
      drawBubble(ctx, { x: anchor.x + Math.cos(turn) * reach * far, y: anchor.y + Math.sin(turn) * reach * far }, widenThin(ctx, radius * size * (0.4 + life * 0.8), 1.6), palette, smooth(1, 0.85, life) * grown * (1 - dries));
    }
  };
}

/// Розводи решти барв палітри повільно крутяться в калюжі.
function drawMarble(ctx: CanvasRenderingContext2D, { x, y }: Spot, reach: number, ms: number, { core, edge, dark }: EffectPalette, alpha: number): void {
  for (let swirl = 0; swirl < 6; swirl++) {
    const turn = swirl * 2.4 + ms / 2600, far = reach * (0.2 + (swirl % 3) * 0.2), color = [core, edge, dark][swirl % 3];
    stampSprite(ctx, findSprite("mist", swirl, [color, color]), { x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far, size: reach * 1.2, angle: turn + Math.PI / 2, stretch: 0.28, alpha: 0.75 * alpha });
  }
}

const LOBES = 11;
const CROWN_PARTS = LOBES * 12;
const DROPS_LEAVE = 0.3;

/// Вінець сплеску: стінка розходиться кільцем, з неї тягнуться пальці, і від кожного відривається крапля.
function planCrown({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const random = createRandom(seed), lean = random() * FULL_TURN, most = step.size * scale * CROWN_SCALE, { palette } = matter(1, 1);
  const crowns = Array.from({ length: step.amount }, (_, index) => ({
    ...scatter(anchor, step.radius, random), late: step.amount > 1 ? index / step.amount * 0.45 : 0,
    fingers: Array.from({ length: LOBES }, (_, lobe) => ({ turn: (lobe + (random() - 0.5) * 0.95) / LOBES * FULL_TURN, long: 0.12 + random() ** 1.6 * 1.25, size: 0.7 + random() * 0.6 })),
  }));
  return (ctx, ms) => {
    for (const { x, y, late, fingers } of crowns) {
      const share = (ms / step.lasts - late) / (1 - late);
      if (share <= 0 || share >= 1) continue;
      const reach = most * mix(0.45, 1.12, easeOut(share * 1.5)), tall = most * 0.5 * Math.sin(Math.min(1, share * 1.25) * Math.PI * 0.8), wall = most * mix(0.3, 0.07, smooth(0.05, 0.9, share)), fades = smooth(1, 0.72, share);
      const measureFinger = (turn: number) => fingers.reduce((far, finger) => far + finger.long * Math.max(0, 1 - (Math.atan2(Math.sin(turn - finger.turn), Math.cos(turn - finger.turn)) * LOBES / 2.4) ** 2) ** 4, 0);
      const sway = (turn: number) => (Math.sin(turn * 2 + lean) + 0.6 * Math.sin(turn * 3 - lean * 2)) * most * 0.07;
      const outer = traceRing(CROWN_PARTS, (turn) => reach + sway(turn) + tall * measureFinger(turn)), inner = traceRing(CROWN_PARTS / 2, (turn) => reach + sway(turn) - wall * (0.8 + 0.3 * Math.sin(turn + lean)));
      const put = (ring: Contour) => ring.map((spot) => ({ x: x + spot.x, y: y + spot.y }));
      drawGlow(ctx, { x, y }, reach * 2.6, matter(1, 1).palette.body, 0.35 * fades);
      drawFilm(ctx, [put(outer), put(inner)], wall * 0.8 + most * 0.05, matter(fades * (1 - step.foam), 1.2));
      if (step.foam) for (const { turn, long, size } of fingers) {
        const far = reach * (0.55 + long * 0.45);
        stampSprite(ctx, findSprite("mist", Math.floor(turn * 9), [palette.body, palette.core]), { x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far, size: most * (0.8 + long * 0.5) * size, angle: turn, stretch: 0.7, alpha: 0.85 * step.foam * fades });
      }
      for (const { turn, long, size } of fingers) {
        const flown = (share - DROPS_LEAVE) / (1 - DROPS_LEAVE);
        if (flown <= 0) continue;
        const far = reach + tall * long + most * 0.75 * long * easeOut(flown);
        drawDrop(ctx, { x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far, radius: widenThin(ctx, most * 0.075 * size * (1 - flown * 0.35), 2), angle: turn, stretch: 1.5 - flown * 0.5 }, matter(smooth(1, 0.75, flown), 1));
      }
    }
  };
}

const STREAM_PARTS = 22;

/// Струмінь дугою від долоні: товщий біля руки, з потовщеннями, що біжать за течією.
function planStream({ step, anchor, scale, seed, hand, matter }: Pour): LiquidDrawer {
  const start = hand ?? anchor, random = createRandom(seed), width = step.size * scale * 1.3;
  const lines = Array.from({ length: step.amount }, () => ({ goal: scatter(anchor, step.radius, random), bow: 0.1 + random() * 0.08, phase: random() * 9 }));
  return (ctx, ms) => {
    const head = easeOut(ms / step.opensMs), tail = smooth(step.lasts * 0.78, step.lasts, ms), half = widenThin(ctx, width, 4) / 2;
    if (head - tail < 0.03) return;
    for (const { goal, bow, phase } of lines) {
      const long = Math.hypot(goal.x - start.x, goal.y - start.y);
      const spine = Array.from({ length: STREAM_PARTS + 1 }, (_, part) => {
        const share = mix(tail, head, part / STREAM_PARTS);
        return { x: mix(start.x, goal.x, share), y: mix(start.y, goal.y, share) - Math.sin(share * Math.PI) * long * bow, half: half * (1 - share * 0.35) * (1 + 0.28 * Math.sin(share * 17 - ms / 55 + phase)) * Math.min(1, (part + 0.6) / 2, (STREAM_PARTS - part + 0.6) / 2) };
      });
      drawFilm(ctx, [wrapSpine(spine)], half * 0.7, matter(1, 1.1));
    }
  };
}

/// Струмені з землі згори читаються стовпом, що росте вгору мапи, з кільцем бризок унизу.
function planJets({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const random = createRandom(seed), jets = Array.from({ length: step.amount }, () => ({ ...scatter(anchor, Math.max(step.radius, step.amount > 1 ? anchor.radius * 1.2 : 0), random), late: random() * 0.3, tall: 0.75 + random() * 0.5 })).sort((first, second) => first.y - second.y);
  return (ctx, ms) => {
    for (const { x, y, late, tall } of jets) {
      const age = ms - late * step.opensMs, grown = easeOut(age / step.opensMs) * smooth(step.lasts, step.lasts * 0.75, ms), high = step.size * scale * 9 * tall * grown * (0.93 + 0.07 * Math.sin(ms / 60 + x * 9)), half = widenThin(ctx, step.size * scale, 4) / 2;
      if (grown <= 0.02) continue;
      const flat = traceRing(32, () => half * (2.6 + 0.4 * Math.sin(ms / 70))).map((spot) => ({ x: x + spot.x, y: y + spot.y * 0.5 }));
      drawFilm(ctx, [flat], half * 0.5, matter(0.75 * grown, 0.8));
      drawFilm(ctx, [wrapSpine(Array.from({ length: 12 }, (_, part) => ({ x: x + Math.sin(ms / 90 + part) * half * 0.16, y: y - high * part / 11, half: half * mix(1.15, 0.6, part / 11) * (part === 11 ? 1.3 : 1) })))], half * 0.7, matter(1, 1.1));
      for (let drop = 0; drop < 5; drop++) {
        const life = (age / 520 + drop / 5) % 1, side = (drop % 2 ? 1 : -1) * (0.7 + drop * 0.35);
        drawDrop(ctx, { x: x + side * half * 3.2 * life, y: y - high * (1 + 0.5 * life - 1.5 * life ** 2), radius: half * 0.42, angle: Math.PI / 2, stretch: 1.3 }, matter(grown * smooth(1, 0.8, life), 1));
      }
    }
  };
}

/// Патьоки течуть з краю фігури донизу мапи й збираються краплею на кінці.
function planRuns({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const random = createRandom(seed), runs = Array.from({ length: step.amount }, (_, index) => ({ side: (index + 0.5) / step.amount * 1.8 - 0.9 + (random() - 0.5) * 0.16, late: random() * 0.5, long: 0.55 + random() * 0.6 }));
  return (ctx, ms) => {
    const shown = smooth(step.lasts, step.lasts * 0.8, ms), half = widenThin(ctx, step.size * scale * 1.2, 3) / 2;
    for (const { side, late, long } of runs) {
      const slid = easeOut((ms / step.opensMs - late) / 2);
      if (slid <= 0.02) continue;
      const x = anchor.x + side * anchor.radius, rim = Math.sqrt(1 - side * side) * anchor.radius, top = anchor.y + rim * 0.72, far = anchor.radius * long * slid;
      drawFilm(ctx, [wrapSpine(Array.from({ length: 10 }, (_, part) => ({ x: x + Math.sin(part * 0.7 + late * 9) * half * 0.35, y: top + far * part / 9, half: half * (part > 6 ? 1.2 + Math.sin((part - 6) / 4 * Math.PI) * 0.5 : mix(0.6, 0.85, part / 6)) * (part === 9 ? 0.7 : 1) })))], half * 0.7, matter(shown, 1));
    }
  };
}

function planBubble({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const radius = Math.max(step.size * scale, anchor.radius * 1.18);
  return (ctx, ms) => {
    const grown = easeOut(ms / step.opensMs), popped = smooth(step.lasts * 0.94, step.lasts, ms), reach = radius * grown * (1 + popped * 0.18), wobble = 0.018 + 0.05 * (1 - grown);
    const ring = (size: number) => traceRing(64, (turn) => reach * size * (1 + wobble * Math.sin(turn * 3 + ms / 190 + seed) + wobble * 0.6 * Math.sin(turn * 5 - ms / 260))).map(({ x, y }) => ({ x: anchor.x + x, y: anchor.y + y })), { palette, alpha } = matter(grown * (1 - popped), 1);
    drawGlow(ctx, anchor, reach * 2.5, palette.body, 0.25 * alpha);
    drawFilm(ctx, [ring(1), ring(0.9)], radius * 0.06, matter(alpha, 1.2));
    for (const [turn, long, size] of [[-2.35, 0.55, 0.075], [0.7, 0.3, 0.045]] as const) {
      ctx.save();
      ctx.globalAlpha *= 0.85 * alpha;
      ctx.lineCap = "round";
      ctx.lineWidth = widenThin(ctx, radius * size, 2);
      ctx.strokeStyle = palette.core;
      ctx.beginPath();
      ctx.arc(anchor.x, anchor.y, reach * 0.8, turn - long / 2, turn + long / 2);
      ctx.stroke();
      ctx.restore();
    }
  };
}

const FORMS: Record<LiquidStep["form"], { layer?: PaintLayer; plan: (pour: Pour) => LiquidDrawer }> = {
  pool: { layer: "ground", plan: planPool }, crown: { plan: planCrown }, stream: { layer: "air", plan: planStream },
  jets: { layer: "air", plan: planJets }, runs: { plan: planRuns }, bubble: { plan: planBubble }, globe: { layer: "air", plan: planGlobe },
  whirlpool: { layer: "ground", plan: planWhirlpool }, breaker: { layer: "air", plan: planBreaker }, roller: { layer: "air", plan: planRollers }, mire: { layer: "ground", plan: planMire },
};

const BREAKS_MS = 900;
/// Куля лопнула: вода падає важкими краплями й розтікається мокрою плямою.
function spillGlobe(ctx: CanvasRenderingContext2D, { x, y }: Spot, gap: number, radius: number, drops: readonly { turn: number; far: number; size: number; late: number }[], share: number, palette: EffectPalette): void {
  const wet = smooth(0.2, 0.5, share) * smooth(1, 0.7, share);
  for (let pool = 0; pool < 5; pool++) stampSprite(ctx, findSprite("blot", pool, [palette.dark, mixColors(palette.dark, palette.edge, 0.5)]), { x: x + Math.cos(pool * 2.4) * radius * 0.45, y: y + Math.sin(pool * 2.4) * radius * 0.4, size: radius * (1.1 + share), angle: pool, alpha: 0.4 * wet });
  for (const { turn, far, size, late } of drops) {
    const life = (share - late * 0.5) / 0.7;
    if (life <= 0 || life >= 1) continue;
    const reach = radius * far * easeOut(life * 1.3), fallen = gap * (1 - life ** 2), landed = smooth(0.8, 1, life);
    stampSprite(ctx, findSprite("blot", Math.round(turn * 5), [palette.edge, palette.body, palette.core]), { x: x + Math.cos(turn) * reach, y: y + Math.sin(turn) * reach - fallen, size: widenThin(ctx, radius * size * (2 + landed * 2), 3), angle: turn, stretch: 1 - landed * 0.4, alpha: 0.9 * (1 - landed) });
  }
}

/// Велика куля води згори: темний заломлений край, просвічена середина, світляна пляма на землі навпроти блику.
function planGlobe({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const radius = Math.max(step.size * scale, anchor.radius * 1.3), gap = (step.lift ?? 0) * LIFT, random = createRandom(seed);
  const bubbles = Array.from({ length: Math.round(6 + step.foam * 26) }, () => ({ turn: random() * FULL_TURN, far: random() * 0.62, size: 0.02 + random() * 0.035, late: random() }));
  const drops = step.breaks ? Array.from({ length: 34 }, () => ({ turn: random() * FULL_TURN, far: 0.25 + random() ** 0.6 * 1.25, size: 0.05 + random() * 0.09, late: random() * 0.3 })) : [];
  return (ctx, ms) => {
    const burstsAt = step.lasts - (step.breaks ? BREAKS_MS : 380), grown = easeOut(ms / step.opensMs), bursts = smooth(burstsAt, burstsAt + (step.breaks ? 160 : 380), ms), shown = smooth(0, 180, ms) * (1 - bursts), reach = radius * mix(0.35, 1, grown) * (1 + bursts * 0.25), slack = 0.02 + 0.07 * (1 - grown) + bursts * 0.08;
    const { palette } = matter(1, 1), at = { x: anchor.x, y: anchor.y - gap - radius * 0.1 };
    if (step.breaks && ms > burstsAt) spillGlobe(ctx, { x: anchor.x, y: anchor.y }, gap, radius, drops, (ms - burstsAt) / BREAKS_MS, palette);
    const ring = (size: number) => traceRing(72, (turn) => reach * size * (1 + slack * Math.sin(turn * 3 + ms / 230 + seed) + slack * 0.7 * Math.sin(turn * 5 - ms / 310) + slack * 0.4 * Math.sin(turn * 2 + ms / 470))).map(({ x, y }) => ({ x: at.x + x, y: at.y + y }));
    drawShade(ctx, { x: anchor.x + radius * 0.24 + gap * 0.5, y: anchor.y + radius * 0.24 }, reach * 2.7, "#02060c", 0.55 * shown);
    drawGlow(ctx, { x: anchor.x + radius * 0.52 + gap * 0.5, y: anchor.y + radius * 0.6 }, reach * 1.15, palette.core, 0.4 * shown);
    drawFilm(ctx, [ring(1)], radius * 0.1, { ...matter(shown, 1.1), clear: Math.max(step.clear, 0.86) });
    ctx.save();
    ctx.globalAlpha *= shown;
    const depth = ctx.createRadialGradient(at.x - reach * 0.12, at.y - reach * 0.12, reach * 0.45, at.x, at.y, reach);
    for (const [stop, color] of [[0, `${palette.edge}00`], [0.5, `${palette.edge}30`], [0.84, `${palette.dark}d0`], [0.94, `${palette.dark}f0`], [0.975, `${palette.body}ff`], [1, `${palette.dark}c0`]] as const) depth.addColorStop(stop, color);
    ctx.fillStyle = depth;
    ctx.beginPath();
    ring(0.985).forEach(({ x, y }) => ctx.lineTo(x, y));
    ctx.fill();
    ctx.lineCap = "round";
    /// Світло пройшло крізь воду й зібралося навпроти блику: серп, ширший посередині.
    for (const [far, wide, alpha] of [[0.8, 0.13, 0.4], [0.84, 0.05, 0.85]] as const) {
      const sway = Math.sin(ms / 620) * 0.12;
      ctx.globalAlpha = shown * alpha;
      ctx.strokeStyle = palette.core;
      ctx.lineWidth = widenThin(ctx, radius * wide, 1);
      ctx.beginPath();
      ctx.arc(at.x, at.y, reach * far, 0.35 + sway, 1.3 + sway * 0.6);
      ctx.stroke();
    }
    ctx.restore();
    for (const { turn, far, size, late } of bubbles) {
      const life = (ms / 1900 + late) % 1, out = far + life * 0.28;
      drawBubble(ctx, { x: at.x + Math.cos(turn + life) * reach * out, y: at.y + Math.sin(turn + life) * reach * out }, widenThin(ctx, radius * size, 1.4), palette, shown * grown * Math.sin(life * Math.PI) * 0.8);
    }
    stampSprite(ctx, findSprite("glow", 0, ["#ffffff", "#ffffff"]), { x: at.x - reach * 0.44, y: at.y - reach * 0.5, size: reach * 0.62, stretch: 0.5, angle: -0.75, alpha: 0.9 * shown });
    drawShade(ctx, { x: at.x - reach * 0.1, y: at.y - reach * 0.7 }, reach * 0.14, "#ffffff", 0.9 * shown);
  };
}

/// Дві краплі летять поруч, тягнуться одна до одної й далі летять однією пружною.
export function drawMergingDrops(ctx: CanvasRenderingContext2D, { x, y }: Spot, angle: number, radius: number, flown: number, ms: number, palette: EffectPalette): void {
  const apart = radius * 3.2 * (1 - smooth(0.12, 0.62, flown)), joined = smooth(0.5, 0.66, flown), spring = Math.sin((flown - 0.6) * 26) * 0.3 * smooth(0.56, 0.64, flown) * smooth(1.15, 0.62, flown), matter: Matter = { palette, clear: 0.45, alpha: 1, shine: 1.2 };
  const [aside, ahead] = [{ x: -Math.sin(angle), y: Math.cos(angle) }, { x: Math.cos(angle), y: Math.sin(angle) }];
  drawGlow(ctx, { x, y }, radius * 9, palette.body, 0.5);
  if (joined >= 1) return drawDrop(ctx, { x, y, radius: radius * 1.3, angle, stretch: 1.12 + spring }, matter);
  const swing = Math.sin(ms / 70) * radius * 0.25, neck = smooth(radius * 1.9, radius * 1.1, apart), reach = apart + radius * mix(1, 1.3, joined);
  const outline = [...traceRing(48, (turn) => {
    const across = Math.abs(Math.cos(turn));
    return mix(radius * mix(0.35, 1.3, joined), reach, across ** mix(2.6, 1, joined)) * (1 + spring * 0.4);
  })].map((spot) => ({ x: x + aside.x * spot.x + ahead.x * (spot.y * 1.1 + swing * spot.x / reach), y: y + aside.y * spot.x + ahead.y * (spot.y * 1.1 + swing * spot.x / reach) }));
  if (neck > 0) return drawFilm(ctx, [outline], radius * 0.55, matter);
  for (const side of [-1, 1]) drawDrop(ctx, { x: x + aside.x * side * apart + ahead.x * side * swing, y: y + aside.y * side * apart + ahead.y * side * swing, radius, angle, stretch: 1.3 + Math.sin(ms / 48 + side) * 0.12 }, matter);
}

interface Drop extends Spot { radius: number; angle: number; stretch: number }

function drawDrop(ctx: CanvasRenderingContext2D, { x, y, radius, angle, stretch }: Drop, matter: Matter): void {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)], contour = Array.from({ length: 18 }, (_, part) => {
    const turn = part / 18 * FULL_TURN, along = Math.cos(turn) * radius * stretch, across = Math.sin(turn) * radius / Math.sqrt(stretch) * (1 + Math.cos(turn) * 0.18);
    return { x: x + cos * along - sin * across, y: y + sin * along + cos * across };
  });
  drawFilm(ctx, [contour], radius * 0.4, matter);
  drawGlow(ctx, { x: x - radius * 0.32, y: y - radius * 0.34 }, radius * 1.1, matter.palette.core, matter.alpha);
}

const GLEAMS = [2.6, 2.1, 0.7, 4.3, 1.5, 3.2];
/// Спільне тіло рідини: мʼяка тінь під нею, прозора товща, що темнішає до країв, і рвані відблиски на ближньому гребені. Суцільний обвід робив воду наліпкою.
export function drawFilm(ctx: CanvasRenderingContext2D, contours: readonly Contour[], rim: number, { palette: { core, body, edge, dark }, clear, alpha, shine }: Matter): void {
  if (alpha <= 0.01) return;
  const path = new Path2D(), thick = widenThin(ctx, rim, 2.2);
  for (const contour of contours) traceSmooth(path, contour);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineCap = "round";
  const base = ctx.globalAlpha, paint = (color: string, strength: number, shift: number, width = 0) => {
    ctx.save();
    ctx.translate(shift, shift);
    ctx.globalAlpha = base * Math.min(1, strength);
    if (width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke(path);
    } else {
      ctx.fillStyle = color;
      ctx.fill(path, "evenodd");
    }
    ctx.restore();
  };
  paint("#000000", 0.14, thick * 0.35, thick * 0.9);
  paint("#000000", 0.2, thick * 0.6);
  paint(mixColors(body, edge, 0.4), 0.82 - clear * 0.45, 0);
  ctx.clip(path, "evenodd");
  for (const wide of [2.6, 1.7, 0.9, 0.4]) paint(mixColors(edge, dark, 0.55), 0.2, -thick * 0.12, thick * wide);
  for (const wide of [1.5, 0.8]) paint(body, 0.32, thick * 0.55, thick * wide);
  ctx.setLineDash(GLEAMS.map((part) => part * thick));
  paint(mixColors(core, body, 0.3), 0.4 * shine, thick * 0.6, thick * 0.42);
  paint(core, 0.85 * shine, thick * 0.55, thick * 0.17);
  ctx.setLineDash([]);
  ctx.restore();
}

function drawBubble(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, { core, body, dark }: EffectPalette, alpha: number): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineWidth = radius * 0.32;
  for (const [color, size] of [[dark, 1.12], [core, 0.92]] as const) {
    ctx.beginPath();
    ctx.arc(x, y, radius * size, 0, FULL_TURN);
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  drawGlow(ctx, { x: x - radius * 0.3, y: y - radius * 0.3 }, radius * 1.1, body, 0.8);
  ctx.restore();
}

function traceSmooth(path: Path2D, points: Contour): void {
  const middle = (index: number): [number, number] => {
    const here = points[index % points.length], next = points[(index + 1) % points.length];
    return [(here.x + next.x) / 2, (here.y + next.y) / 2];
  };
  path.moveTo(...middle(points.length - 1));
  points.forEach(({ x, y }, index) => path.quadraticCurveTo(x, y, ...middle(index)));
  path.closePath();
}

export const traceRing = (parts: number, measureReach: (turn: number) => number): Spot[] => Array.from({ length: parts }, (_, part) => {
  const turn = part / parts * FULL_TURN, reach = measureReach(turn);
  return { x: Math.cos(turn) * reach, y: Math.sin(turn) * reach };
});

/// Край калюжі нерівний: шматок колеса шуму, тож початок сходиться з кінцем.
function planRim(seed: number, parts: number, rough: number): Spot[] {
  const noise = buildNoise(seed);
  return traceRing(parts, (turn) => 1 - rough / 4 + (noise(Math.cos(turn) * 1.5 + 3, Math.sin(turn) * 1.5 + 3) - 0.5) * rough);
}

function scatter({ x, y }: Spot, radius: number, random: () => number): Spot {
  const turn = random() * FULL_TURN, far = radius * Math.sqrt(random());
  return { x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far };
}

function wrapSpine(spine: readonly (Spot & { half: number })[]): Spot[] {
  const sides = spine.map(({ x, y, half }, part) => {
    const next = spine[Math.min(spine.length - 1, part + 1)], before = spine[Math.max(0, part - 1)], long = Math.hypot(next.x - before.x, next.y - before.y) || 1;
    return { x, y, across: -(next.y - before.y) / long * half, down: (next.x - before.x) / long * half };
  });
  return [...sides.map(({ x, y, across, down }) => ({ x: x + across, y: y + down })), ...sides.toReversed().map(({ x, y, across, down }) => ({ x: x - across, y: y - down }))];
}
