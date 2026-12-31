import { measure, scatterField, type CastShow, type ShownToken, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findCrossingMs, findFlightMs } from "@/rules/world3d/spells/effect-timing";
import { BOLT_JUMP_MS, buildBolt, buildBoltTwigs, drawGlow, drawShade, findSprite, isBlackFire, mix, mixColors, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { drawChip, drawLeaf } from "./chips";
import { drawMergingDrops } from "./paint-liquids";
import { paintSnowballs } from "./paint-snowballs";
import { paintStream } from "./paint-stream";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, findHand, findStepField, hasCloud, listGoals, listHotColors, listLeaps, listMarks, widenThin, type Painting, type StepOf, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2;

const TRAIL_PARTS = 16;
/// Снаряд зривається з руки малим і дорогою набирає повної ваги.
const LEAVES_HAND_SHARE = 0.55;

/// Кожен постріл летить своїм шляхом; хвіст тане від початку, коли голова вже влучила.
export const paintFlight: StepPainter<"flight"> = (step, show, seed) => {
  const { head: look } = step;
  if (look === "stream") return paintStream(step, show, seed);
  if (look === "snowballs") return paintSnowballs(step, show, seed);
  if (!show.source) return [];
  const { palette } = show.presentation;
  const shots = (step.course === "back" ? listReturns(step, show, show.source) : listShots(step, show, show.source)).map(({ start, goal, flightMs, side, startsAt }, index): Painting => {
    const findPoint = planPath(step, start, goal, side, seed + index);
    const fullWidth = step.width * 1.45, lasts = flightMs + step.tailMs;
    return {
      layer: "air", startsAt, lasts,
      paint: (ctx, ms) => {
        const flown = Math.min(1, ms / flightMs), width = fullWidth * mix(LEAVES_HAND_SHARE, 1, flown), head = findPoint(flown), fading = smooth(lasts, flightMs, ms);
        const tailEnd = Math.min(0.995, Math.max(0, (ms / flightMs - step.tailMs / flightMs * 0.75) / (flown < 1 ? 1 : 1 + (lasts - flightMs) / flightMs * 0.25))), trail = Array.from({ length: TRAIL_PARTS + 1 }, (_, part) => findPoint(mix(flown, tailEnd, part / TRAIL_PARTS)));
        const before = findPoint(Math.max(0, flown - 0.04)), angle = Math.atan2(head.y - before.y, head.x - before.x);
        if (look === "drops") {
          if (flown < 1) drawMergingDrops(ctx, head, angle, widenThin(ctx, step.width * DROP_SCALE, 6.5), flown, ms, palette);
          return;
        }
        drawTrail(ctx, trail, widenThin(ctx, width, 2.6) * (0.3 + 0.7 * fading), step.head, palette, fading);
        if (flown >= 1) return;
        if (step.path === "arc") drawShade(ctx, { x: head.x, y: mix(start.y, goal.y, flown) }, width * 5, "#000000", 0.35);
        if (step.carries) drawChip(ctx, step.carries.chip, { ...head, angle: angle + ms / 90, size: step.carries.size * 2.2 }, palette);
        else HEADS[look](ctx, head, angle, widenThin(ctx, width, 3), ms, palette);
      },
    };
  });
  return [...shots, ...markHits(step, show, seed)];
};

/// Скільки слідів лишає заряд на самій цілі та який завширшки кожен проти фігури.
const HIT_TRACES: Partial<Record<StepOf<"flight">["head"], { count: number; size: number }>> = { dart: { count: 3, size: 0.42 }, void: { count: 1, size: 0.8 } };
const TRACE_MS = 1300;
/// Ледь видна підпалина з боку удару: край ще жевріє, а тоді все згасає.
function markHits({ head }: StepOf<"flight">, { marks, towards, presentation: { palette } }: CastShow, seed: number): Painting[] {
  const trace = HIT_TRACES[head];
  if (!trace) return [];
  return marks.filter(({ isHurt }) => isHurt).map((mark, index): Painting => {
    const random = createRandom(seed + index * 7), spots = Array.from({ length: trace.count }, (_, spot) => ({ turn: towards + Math.PI + (trace.count > 1 ? (spot - 1) * 0.95 : 0) + (random() - 0.5) * 0.5, far: mark.radius * (0.35 + random() * 0.25), angle: random() * 6, size: mark.radius * trace.size * (0.85 + random() * 0.4) }));
    return {
      layer: "top", startsAt: mark.impactAt, lasts: TRACE_MS,
      paint: (ctx, ms) => {
        const left = smooth(0, 60, ms) * smooth(TRACE_MS, 350, ms), heat = smooth(TRACE_MS * 0.6, 80, ms);
        for (const [spot, { turn, far, angle, size }] of spots.entries()) {
          const at = { x: mark.x + Math.cos(turn) * far, y: mark.y + Math.sin(turn) * far };
          drawGlow(ctx, at, size * 1.9, palette.edge, 0.55 * heat);
          stampSprite(ctx, findSprite("blot", spot + seed, [palette.dark, palette.dark]), { ...at, size: size * 1.15, angle, stretch: 0.75, alpha: 0.6 * left });
          stampSprite(ctx, findSprite("mist", spot, [palette.body, palette.core]), { ...at, size: size * 0.7, angle, stretch: 0.6, alpha: 0.8 * heat });
        }
      },
    };
  });
}


interface Shot { start: Spot; goal: Spot; flightMs: number; side: number; startsAt: number }

function listShots(step: StepOf<"flight">, show: CastShow, source: ShownToken): Shot[] {
  const start = findHand(show, source);
  return listGoals(step, show).map((goal, index, { length }) => {
    const flightMs = Math.max(60, findFlightMs(step, measure(source, goal)));
    return { start, goal, flightMs, side: index - (length - 1) / 2, startsAt: goal.impactAt - flightMs };
  });
}

/// Після дотику іскра вертається в долоню, а непарні перельоти знову ведуть до цілі.
function listReturns(step: StepOf<"flight">, show: CastShow, source: ShownToken): Shot[] {
  const hand = findHand(show, source);
  return listMarks(show, step.when).flatMap((mark) => {
    const flightMs = findCrossingMs(step, measure(source, mark));
    return Array.from({ length: step.crossings ?? 1 }, (_, index) => ({
      ...(index % 2 ? { start: hand, goal: mark } : { start: mark, goal: hand }), flightMs, side: index % 2 ? 1 : -1, startsAt: mark.impactAt + step.at + index * (flightMs + step.gapMs),
    }));
  });
}

/// Крапля завбільшки з кулак згори губиться в траві.
const DROP_SCALE = 3.4;
const ARC_LIFT = 0.16;

function planPath(step: StepOf<"flight">, start: Spot, goal: Spot, side: number, seed: number): (share: number) => Spot {
  const [dx, dy] = [goal.x - start.x, goal.y - start.y], length = Math.hypot(dx, dy) || 1, sway = createRandom(seed)() - 0.5;
  const fan = step.path === "wander" ? Math.sign(side || 1) * Math.min(3, 0.8 + length * 0.13) * (0.6 + Math.abs(side) * 0.45) : 0;
  return (share) => {
    const t = Math.max(0, share), bow = 3 * t * (1 - t) ** 2 * 1.9 * fan + Math.sin(t * Math.PI * 3) * (step.path === "wander" ? 0.12 * sway * length ** 0.5 : 0);
    const lift = step.path === "arc" ? Math.sin(t * Math.PI) * Math.min(3, length * ARC_LIFT) : 0;
    return { x: start.x + dx * t - dy / length * bow, y: start.y + dy * t + dx / length * bow - lift };
  };
}

export function drawTrail(ctx: CanvasRenderingContext2D, trail: readonly Spot[], width: number, head: StepOf<"flight">["head"], palette: EffectPalette, alpha: number): void {
  const passes = head === "void" ? [[4.4, palette.edge, 0.3, true], [2.9, palette.edge, 0.5, true], [1.9, palette.body, 0.8, true], [1.15, palette.dark, 0.95, false]] as const
    : [[3.8, palette.dark, 0.2, false], [4.6, palette.edge, 0.22, true], [3, palette.edge, 0.42, true], [1.7, palette.body, 0.8, true], [0.8, palette.core, 0.95, true]] as const;
  ctx.save();
  const base = ctx.globalAlpha * alpha;
  for (const [scale, color, strength, isGlow] of passes) {
    ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
    ctx.fillStyle = color;
    ctx.globalAlpha = base * strength;
    ctx.beginPath();
    tracePath(ctx, taperRibbon(trail, width * scale / 2));
    ctx.fill();
  }
  ctx.restore();
}

const NOSE = [0, 0.7, 0.92, 1];
/// Стрічка, що від голови сходить на вістря.
function taperRibbon(trail: readonly Spot[], half: number): Spot[] {
  const sides = trail.map((spot, part) => {
    const next = trail[Math.min(trail.length - 1, part + 1)], before = trail[Math.max(0, part - 1)], long = measure(before, next) || 1, wide = half * (1 - part / (trail.length - 1)) ** 0.7 * NOSE[Math.min(part, NOSE.length - 1)];
    return { spot, x: -(next.y - before.y) / long * wide, y: (next.x - before.x) / long * wide };
  });
  return [...sides.map(({ spot, x, y }) => ({ x: spot.x + x, y: spot.y + y })), ...sides.reverse().map(({ spot, x, y }) => ({ x: spot.x - x, y: spot.y - y }))];
}

/// Чорне полумʼя летить вістрям язика, а не вузлом.
function drawBlackTip(ctx: CanvasRenderingContext2D, spot: Spot, angle: number, width: number, ms: number, { core, edge, dark }: EffectPalette): void {
  for (const lick of [0, 1, 2]) {
    const lean = angle + (lick - 1) * 0.16 + Math.sin(ms / 45 + lick * 2) * 0.1, size = width * (9 - Math.abs(lick - 1) * 2.5);
    const flame = { x: spot.x - Math.cos(lean) * size * 0.3, y: spot.y - Math.sin(lean) * size * 0.3, stretch: 0.5, angle: lean };
    stampSprite(ctx, findSprite("tongue", lick + ms / 70, [core, edge]), { ...flame, size: size * 1.3, alpha: 0.8, isGlow: true });
    stampSprite(ctx, findSprite("tongue", lick + ms / 70, [dark, "#000000"]), { ...flame, size });
  }
}

type HeadDrawer = (ctx: CanvasRenderingContext2D, spot: Spot, angle: number, width: number, ms: number, palette: EffectPalette) => void;
const HEADS: Record<Exclude<StepOf<"flight">["head"], "stream" | "drops" | "snowballs">, HeadDrawer> = {
  flame: (ctx, spot, angle, width, ms, palette) => {
    const hot = listHotColors(palette);
    drawGlow(ctx, spot, width * 11, palette.edge, 0.7);
    stampSprite(ctx, findSprite("tongue", ms / 60, hot), { x: spot.x - Math.cos(angle) * width * 2.4, y: spot.y - Math.sin(angle) * width * 2.4, size: width * 8, stretch: 0.7, angle: angle + Math.PI });
    stampSprite(ctx, findSprite("flame", ms / 50, hot), { ...spot, size: width * 5, angle: ms / 70 });
    drawGlow(ctx, spot, width * 4.5, palette.core, 1);
  },
  dart: (ctx, spot, angle, width, _, palette) => {
    const back = { x: spot.x - Math.cos(angle) * width * 6, y: spot.y - Math.sin(angle) * width * 6 };
    drawGlow(ctx, spot, width * 13, palette.body, 0.75);
    strokeGlowLine(ctx, [[back, spot]], { width: width * 1.5, palette });
    drawGlow(ctx, spot, width * 5, palette.core, 1);
  },
  /// Темний вузол зі світлою крайкою; перед ним стиснуте повітря.
  void: (ctx, spot, angle, width, ms, palette) => {
    if (isBlackFire(palette)) return drawBlackTip(ctx, spot, angle, width, ms, palette);
    const pulse = 1 + 0.12 * Math.sin(ms / 28);
    drawGlow(ctx, spot, width * 9, palette.body, 0.8);
    stampSprite(ctx, findSprite("flame", ms / 45, [palette.edge, palette.body, palette.core]), { ...spot, size: width * 5.4 * pulse, angle: ms / 60, alpha: 0.9 });
    ctx.save();
    ctx.translate(spot.x, spot.y);
    ctx.rotate(angle);
    ctx.fillStyle = palette.dark;
    ctx.strokeStyle = palette.core;
    ctx.lineWidth = widenThin(ctx, width * 0.28, 1.6);
    ctx.beginPath();
    ctx.ellipse(0, 0, width * 1.35 * pulse, width * 1.05 / pulse, 0, 0, FULL_TURN);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha *= 0.65;
    ctx.beginPath();
    ctx.arc(-width * 0.9, 0, width * 3.4, -0.62, 0.62);
    ctx.stroke();
    ctx.restore();
  },
  shaft: (ctx, spot, angle, width, _, palette) => {
    const back = { x: spot.x - Math.cos(angle) * 1.5, y: spot.y - Math.sin(angle) * 1.5 };
    strokeGlowLine(ctx, [[back, spot]], { width, palette });
    drawGlow(ctx, spot, width * 7, palette.core, 0.9);
  },
  orb: (ctx, spot, _, width, ms, palette) => {
    drawShade(ctx, spot, width * 8, palette.dark, 0.5);
    drawGlow(ctx, spot, width * 9, palette.edge, 0.7);
    stampSprite(ctx, findSprite("flame", 1, listHotColors(palette)), { ...spot, size: width * 4.4, angle: ms / 110 });
    drawGlow(ctx, spot, width * 4, palette.core, 1);
  },
};

/// Чорний промінь — той самий рваний струмінь чорного полумʼя: тіло темне, світиться лише край.
const paintVoidBeam: StepPainter<"beam"> = (step, show, seed) => {
  const { presentation } = show, { palette } = presentation;
  const stream: StepOf<"flight"> = { kind: "flight", from: "flight", at: 0, path: "straight", head: "stream", width: step.width * VOID_SHARE, tailMs: step.lasts, metersPerSecond: 60, minMs: 120, maxMs: 240, gapMs: 0, burns: "black", when: step.when };
  return paintStream(stream, { ...show, presentation: { ...presentation, palette: { ...palette, body: mixColors(palette.edge, palette.core, 0.45) } } }, seed).map((painting) => ({ ...painting, startsAt: painting.startsAt + step.at }));
};
const VOID_SHARE = 0.55;

export const paintBeam: StepPainter<"beam"> = (step, show, seed) => {
  if (!show.source) return [];
  const { path } = step;
  if (step.along === "links") return paintLinks(step, show, seed);
  if (path === "void") return paintVoidBeam(step, show, seed);
  const { field, presentation: { palette } } = show, hand = findHand(show, show.source);
  const goals = step.along === "volume" && field && field.shape !== "circle"
    ? [{ x: field.origin.x + Math.cos(field.angle) * field.meters, y: field.origin.y + Math.sin(field.angle) * field.meters }]
    : show.marks.length ? findAnchors({ ...step, place: "targets" }, show) : [field?.centre ?? show.aim];
  const start = step.along === "volume" && field && field.shape !== "circle" && measure(show.source, field.origin) > show.source.radius ? field.origin : hand;
  return goals.filter((goal) => measure(start, goal) > 0.2).map((goal, index) => ({
    layer: "air", startsAt: findAnchors({ ...step, place: "source" }, show)[0].startsAt, lasts: step.lasts + BEAM_AFTERGLOW_MS,
    paint: (ctx, ms) => BEAMS[path](ctx, { start, goal, ms, step, palette, seed: seed + index * 71 }),
  }));
};

const EARTHED_METERS = 0.8;
/// Розряд іде крізь ціль у землю й перескакує на сусідів, а від них теж у землю.
function paintLinks(step: StepOf<"beam">, show: CastShow, seed: number): Painting[] {
  const { path } = step, [struck] = findAnchors({ ...step, place: "targets" }, show);
  if (!struck || path === "void") return [];
  const leaps = listLeaps(show, step.when).map(({ next }) => next), earth = ({ x, y, radius }: ShownToken, index: number) => {
    const angle = show.towards + (index % 2 ? 1 : -1) * (0.7 + index * 0.5), at = (far: number) => ({ x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far });
    return { start: at(radius * 0.9), goal: at(radius + EARTHED_METERS) };
  };
  return [...leaps.map((next) => ({ start: struck, goal: next })), ...[struck, ...leaps, struck].map(earth)].map(({ start, goal }, index) => ({
    layer: "air", startsAt: struck.startsAt, lasts: step.lasts + BEAM_AFTERGLOW_MS, paint: (ctx, ms) => BEAMS[path](ctx, { start, goal, ms, step, palette: show.presentation.palette, seed: seed + index * 71 }),
  }));
}

const BEAM_AFTERGLOW_MS = 420;
interface BeamShot { start: Spot; goal: Spot; ms: number; step: StepOf<"beam">; palette: EffectPalette; seed: number }

const strokeSoft = (ctx: CanvasRenderingContext2D, line: readonly Spot[], width: number, color: string, alpha: number, isGlow = false) => {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  tracePath(ctx, line);
  ctx.stroke();
  ctx.restore();
};

const BEAMS: Record<Exclude<StepOf<"beam">["path"], "void">, (ctx: CanvasRenderingContext2D, shot: BeamShot) => void> = {
  jagged: (ctx, { start, goal, ms, step, palette, seed }) => {
    const isStraight = step.along === "volume", width = widenThin(ctx, step.width * (isStraight ? 0.55 : 0.9), 2.2), length = measure(start, goal), jump = Math.floor(Math.min(ms, step.lasts * 0.7) / BOLT_JUMP_MS);
    const bolt = buildChannel(start, goal, seed + jump * 97, isStraight ? 0.06 : 0.2), after = smooth(step.lasts + BEAM_AFTERGLOW_MS, step.lasts * 0.6, ms);
    strokeSoft(ctx, bolt, width * 5, palette.edge, 0.4 * after, true);
    strokeSoft(ctx, bolt, width * 2, palette.edge, 0.85 * after, true);
    const live = smooth(step.lasts, step.lasts * 0.62, ms) * (0.75 + 0.25 * Math.sin(ms / 17));
    strokeGlowLine(ctx, buildBoltTwigs(bolt, step.branches, Math.min(2.6, length * 0.2), seed + jump), { width: width * 0.42, palette, alpha: live * 0.9 });
    if (isStraight) strokeGlowLine(ctx, [buildChannel(start, goal, seed + jump * 97 + 41, 0.4)], { width: width * 0.3, palette, alpha: live * 0.8 });
    strokeGlowLine(ctx, [bolt], { width, palette, alpha: live });
  },
  woven: (ctx, { start, goal, ms, step, palette }) => {
    const alpha = fadeInOut(ms, step.lasts, 70, step.lasts * 0.5), reach = easeOut(ms / 160), length = measure(start, goal), angle = Math.atan2(goal.y - start.y, goal.x - start.x), wide = widenThin(ctx, step.width * 3.4, 9);
    const at = (share: number): Spot => ({ x: mix(start.x, goal.x, share), y: mix(start.y, goal.y, share) });
    strokeSoft(ctx, [start, at(reach)], wide * 1.5, palette.dark, 0.22 * alpha);
    for (const phase of [0, Math.PI]) {
      const strand = twistLine(start, goal, phase + ms / 130, wide * 0.42, reach);
      strokeSoft(ctx, strand, wide * 0.6, palette.edge, 0.3 * alpha, true);
      strokeSoft(ctx, strand, wide * 0.2, palette.body, 0.6 * alpha, true);
    }
    /// Сила тече до цілі згустками, а не лежить рівною смугою.
    const clots = Math.max(5, Math.round(length * 1.7));
    for (let clot = 0; clot < clots; clot++) {
      const along = (clot / clots + ms / 620) % 1;
      if (along > reach) continue;
      stampSprite(ctx, findSprite("tongue", clot, listHotColors(palette)), { ...at(along), size: wide * (3.2 + clot % 3), stretch: 0.34 + clot % 2 * 0.1, angle: angle + Math.sin(ms / 120 + clot * 2) * 0.1, alpha: alpha * smooth(0, 0.08, along) * (clot % 2 ? 0.55 : 0.85), isGlow: clot % 3 > 0 });
    }
    drawGlow(ctx, at(reach), wide * 4, palette.body, 0.6 * alpha);
  },
  vine: (ctx, { start, goal, ms, step, palette }) => {
    const alpha = smooth(step.lasts, step.lasts * 0.7, ms), grown = easeOut(ms / 260), width = widenThin(ctx, step.width * 1.2, 2.4);
    for (const strand of [0, 1]) {
      const line = twistLine(start, goal, strand * Math.PI, 0.2, grown);
      strokeSoft(ctx, line, width * 2, palette.dark, alpha);
      strokeSoft(ctx, line, width, palette.edge, alpha);
      strokeSoft(ctx, line, width * 0.4, palette.body, alpha);
      line.forEach((spot, index) => index % 5 === 2 && drawLeaf(ctx, { ...spot, angle: index * 2.4 + strand }, 0.26, palette, alpha));
    }
  },
};

const CHANNEL_KINK_METERS = 1.7;
/// Прямий канал із дрібним різким зламом: здаля пряма, зблизька зигзаг.
function buildChannel(start: Spot, goal: Spot, seed: number, sway: number): Spot[] {
  const random = createRandom(seed), length = measure(start, goal), parts = Math.max(1, Math.round(length / CHANNEL_KINK_METERS)), aside = Math.min(sway, length * 0.03);
  const knots = Array.from({ length: parts + 1 }, (_, part) => {
    const share = part / parts, away = part === 0 || part === parts ? 0 : (random() - 0.5) * 2 * aside;
    return { x: mix(start.x, goal.x, share) - (goal.y - start.y) / length * away, y: mix(start.y, goal.y, share) + (goal.x - start.x) / length * away };
  });
  return knots.slice(1).flatMap((knot, part) => buildBolt(knots[part], knot, seed + part * 7, Math.min(0.13, sway * 0.75), 3).slice(part ? 1 : 0));
}

function twistLine(start: Spot, goal: Spot, phase: number, spread: number, reach: number): Spot[] {
  const [dx, dy] = [goal.x - start.x, goal.y - start.y], length = Math.hypot(dx, dy) || 1, parts = 28;
  return Array.from({ length: parts + 1 }, (_, part) => {
    const share = part / parts * reach, away = Math.sin(share * length * 2.2 + phase) * spread * Math.sin(Math.PI * Math.min(1, share * 1.02));
    return { x: start.x + dx * share - dy / length * away, y: start.y + dy * share + dx / length * away };
  });
}

/// Спалах світить на все довкола, але ніколи не вибілює мапу.
const BRIGHTEST_FLASH = 0.55;
/// Сама ціль блимає лише мить, щоб її обличчя й здоровʼя читалися далі.
const BLINK_MS = 170;

export const paintFlash: StepPainter<"flash"> = (step, show) => findAnchors(step, show).flatMap((anchor): Painting[] => [{
  layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
  paint: (ctx, ms) => {
    /// Підлогу під стовпом світла вже освітлює він сам.
    const alpha = (hasCloud(show, "shaft") ? 0.15 : 1) * Math.min(BRIGHTEST_FLASH, 0.2 + step.strength * 0.09) * smooth(step.lasts, 0, ms) ** 1.6, across = Math.min(step.meters, 16) * 1.7;
    drawGlow(ctx, anchor, across, show.presentation.palette.body, alpha);
    drawGlow(ctx, anchor, across * 0.4, show.presentation.palette.core, alpha);
  },
}, ...(step.place === "targets" ? [{
  layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: BLINK_MS,
  paint: (ctx: CanvasRenderingContext2D, ms: number) => drawGlow(ctx, anchor, anchor.radius * 2.6, show.presentation.palette.core, Math.min(BRIGHTEST_FLASH, 0.15 + step.strength * 0.15) * smooth(BLINK_MS, 0, ms)),
}] : [])]);

const MOST_SPARKS = 230;
const PLAIN_REACH_METERS = 1.4;
const findDebrisColors = ({ dark }: EffectPalette): EffectPalette => ({ core: mixColors(dark, "#d8c8ae", 0.7), body: mixColors(dark, "#8a7a64", 0.65), edge: mixColors(dark, "#4c4136", 0.6), dark: "#0c0a08" });
/// Уламок має барву свого кроку, а не всієї палітри: інакше сім кольорів призми зливаються в один.
const tintChips = (palette: EffectPalette, tint: keyof EffectPalette): EffectPalette => ({ core: mixColors(palette[tint], "#ffffff", 0.55), body: palette[tint], edge: mixColors(palette[tint], "#000000", 0.35), dark: mixColors(palette[tint], "#000000", 0.8) });

export const paintSparks: StepPainter<"sparks"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const random = createRandom(seed + anchor.index * 41), { palette } = show.presentation, { field } = show, isBody = step.place !== "center", scale = isBody ? Math.min(2, findBodyScale(anchor)) : 1;
  const isWide = step.place === "center" && field !== null, reach = isWide ? (field.shape === "circle" ? field.meters : field.width / 2) : PLAIN_REACH_METERS * scale;
  /// Над спокійною зоною пелюстки поодинокі й ледь обертаються.
  const isDrifting = isWide && step.chip === "petal" && step.form === "rise";
  const opensMs = step.opensMs ?? 0, lives = Math.max(120, step.lasts - opensMs), isLight = step.chip === "petal" || step.chip === "leaf" || step.chip === "feather", launched = Math.ceil(Math.min(MOST_SPARKS, step.amount) * (isDrifting ? DRIFTING_SHARE : isLight ? LIGHT_SHARE : 1));
  const spread = isWide ? scatterField(field, launched, random, 0.2) : [];
  const motes = Array.from({ length: launched }, (_, index) => ({ turn: random() * FULL_TURN, side: random() - 0.5, push: 0.35 + random() * 0.65, bornAt: random() * (isLight ? lives * 0.4 : opensMs * 0.7), life: lives * (0.55 + random() * 0.45), size: 0.6 + random() * 0.8, seat: spread[index] }));
  /// Уздовж стіни кожна тріска злітає зі свого місця: з однієї точки вона читалася б вибухом.
  const findHub = ({ seat }: { seat?: Spot }) => (show.isWall && seat ? seat : anchor);
  /// Від фігури розлітається з її краю: кинуте з середини летіло б просто крізь обличчя.
  const leaves = isBody && !isWide ? anchor.radius * 0.85 : 0;
  const farthest = Math.min(step.speed * lives / 1000 * 0.45 * scale, (isWide ? (show.isWall ? field.width : field.meters) : reach * 2.4) * 1.12);
  /// Важкий уламок падає на півдорозі життя й далі лежить; збитий із землі має її барви.
  const isHeavy = step.chip !== undefined && step.pull >= 5, isSand = step.chip === "grain" && !isHeavy, chipColors = step.tint === "dark" ? findDebrisColors(palette) : tintChips(palette, step.tint);
  /// Гостре летить вістрям уперед: навскіс кинуті леза читалися розсипаними олівцями.
  const isPointed = !isHeavy && (step.chip === "blade" || step.chip === "shard");
  type Mote = (typeof motes)[number];
  const place = (mote: Mote, share: number): Spot => {
    const out = easeOut(share), far = leaves + farthest * mote.push * out, hub = findHub(mote);
    if (step.form === "rise") {
      const seat = mote.seat ?? { x: anchor.x + Math.cos(mote.turn) * reach * mote.push * 0.75, y: anchor.y + Math.sin(mote.turn) * reach * mote.push * 0.75 };
      return { x: seat.x + Math.sin(share * 5 + mote.turn) * 0.12, y: seat.y - share * Math.min(2.2, step.speed * 0.6 + 0.4) };
    }
    if (step.form === "swirl") {
      const wide = reach * mote.push * (0.65 + 0.5 * out), angle = mote.turn + share * 4.2;
      return { x: hub.x + Math.cos(angle) * wide, y: hub.y + Math.sin(angle) * wide };
    }
    if (step.form === "inward") return { x: hub.x + Math.cos(mote.turn + share) * reach * 1.7 * mote.push * (1 - out), y: hub.y + Math.sin(mote.turn + share) * reach * 1.7 * mote.push * (1 - out) };
    if (step.form === "cone" && isWide && field.shape !== "circle") {
      const lane = field.shape === "cone" ? 0 : mote.side * field.width, angle = field.angle + (field.shape === "cone" ? mote.side * 0.92 : 0);
      return { x: field.origin.x + Math.cos(angle) * far - Math.sin(field.angle) * lane, y: field.origin.y + Math.sin(angle) * far + Math.cos(field.angle) * lane };
    }
    const angle = step.form === "ball" ? mote.turn : show.towards + mote.side * (step.form === "cone" ? 1.1 : 2.2);
    return { x: hub.x + Math.cos(angle) * far, y: hub.y + Math.sin(angle) * far };
  };
  return {
    layer: isBody ? findBodyLayer(anchor) : "air", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const flying = motes.flatMap((mote) => {
        const share = (ms - mote.bornAt) / mote.life;
        return share > 0 && share < 1 ? [{ mote, share }] : [];
      });
      if (step.chip) {
        for (const { mote, share } of flying) drawChip(ctx, step.chip, { ...place(mote, isHeavy ? Math.min(1, share * 2) : share), angle: isPointed ? findHeading(place(mote, share), place(mote, share + 0.02)) : mote.turn + (isHeavy ? easeOut(share * 2) : share) * (isDrifting ? 1.4 : 5), size: Math.min(step.chip === "blade" ? LONGEST_BLADE : LARGEST_CHIP, isSand ? Math.max(0.06, step.size * 1.25) : Math.max(0.13, step.size * 2.4)) * mote.size, alpha: smooth(1, 0.6, share) * smooth(0, 0.12, share) }, chipColors);
        return;
      }
      if (step.form === "rise" || step.form === "swirl") return drawMotes(ctx, flying.map(({ mote, share }) => ({ ...place(mote, share), share, size: mote.size })), step.size, palette[step.tint], palette);
      drawStreaks(ctx, flying.map(({ mote, share }) => ({ ...shortenStreak(place(mote, Math.max(0, share - 0.07)), place(mote, share)), share })), Math.min(0.05, Math.max(0.03, step.size * 1.1)), palette[step.tint], palette);
    },
  };
});

/// Пелюсток менше й злітають вони поодинці: згори густа розсипка читається конфеті.
const LIGHT_SHARE = 0.4;
const DRIFTING_SHARE = 0.14;
/// Більша за це тріска вже читається окремою річчю.
const LARGEST_CHIP = 0.42;
const LONGEST_BLADE = 0.85;
const findHeading = (from: Spot, to: Spot) => Math.atan2(to.y - from.y, to.x - from.x);

/// Те, що повільно здіймається, світиться м’якою цяткою, а не рискою.
function drawMotes(ctx: CanvasRenderingContext2D, motes: readonly (Spot & { share: number; size: number })[], size: number, tint: string, palette: EffectPalette): void {
  const across = widenThin(ctx, Math.max(0.13, size * 5), 7);
  for (const { share, size: own, ...spot } of motes) {
    const alpha = smooth(0, 0.15, share) * smooth(1, 0.55, share);
    drawGlow(ctx, spot, across * own * 1.7, palette.edge, alpha * 0.7);
    drawGlow(ctx, spot, across * own * 0.8, tint, alpha);
    drawGlow(ctx, spot, across * own * 0.4, palette.core, alpha);
  }
}

/// Іскри одного віку малюються одним шляхом: сотня іскор коштує як три лінії.
const LONGEST_STREAK = 0.6;
function shortenStreak(from: Spot, to: Spot): { from: Spot; to: Spot } {
  const long = measure(from, to), kept = Math.min(1, LONGEST_STREAK / Math.max(0.001, long));
  return { from: { x: mix(to.x, from.x, kept), y: mix(to.y, from.y, kept) }, to };
}

function drawStreaks(ctx: CanvasRenderingContext2D, streaks: readonly { from: Spot; to: Spot; share: number }[], size: number, tint: string, palette: EffectPalette): void {
  ctx.save();
  for (const [youngest, oldest, alpha] of [[0, 0.4, 1], [0.4, 0.7, 0.75], [0.7, 1, 0.35]] as const) {
    const flying = streaks.filter(({ share }) => share >= youngest && share < oldest);
    for (const [scale, px, color, strength, isGlow] of [[2.6, 4, palette.edge, 0.45, true], [1.5, 2.2, palette.dark, 0.35, false], [1, 1.5, tint, 1, false]] as const) {
      const half = widenThin(ctx, size * scale, px) / 2;
      ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
      ctx.globalAlpha = alpha * strength;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const { from, to } of flying) {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        ctx.moveTo(from.x, from.y);
        ctx.arc(to.x, to.y, half, angle - Math.PI / 2, angle + Math.PI / 2);
        ctx.closePath();
      }
      ctx.fill();
    }
  }
  ctx.restore();
}

const VORTEX_ARMS = 3;
const WISP_SPOTS = [0.12, 0.28, 0.44, 0.6, 0.76, 0.92];

/// Вир: рукави пари закручуються в точку або розкручуються з неї.
export const paintVortex: StepPainter<"vortex"> = (step, show) => findAnchors(step, show).map((anchor) => {
  const { palette } = show.presentation, isWide = step.place === "center" && show.field?.shape === "circle";
  const reach = isWide ? findStepField(null, anchor, show, false).meters : anchor.radius * 2.6, vapour = [palette.edge, palette.body, palette.core];
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const share = ms / step.lasts, shown = fadeInOut(ms, step.lasts, step.lasts * 0.2, step.lasts * 0.4), wide = reach * (step.turn === 1 ? 1.15 - share * 0.8 : 0.35 + share * 0.8);
      const findArm = (arm: number, along: number) => {
        const angle = arm / VORTEX_ARMS * FULL_TURN + step.turn * (along * 3 + share * 5), far = wide * (0.3 + along * 0.7);
        return { x: anchor.x + Math.cos(angle) * far, y: anchor.y + Math.sin(angle) * far, angle };
      };
      drawShade(ctx, anchor, wide * 1.9, palette.dark, 0.4 * shown);
      for (let arm = 0; arm < VORTEX_ARMS; arm++) for (const along of WISP_SPOTS) {
        const spot = findArm(arm, along), ahead = findArm(arm, along + 0.08);
        stampSprite(ctx, findSprite("mist", arm + along * 10, vapour), { ...spot, size: wide * (0.5 + along * 0.4), stretch: 0.5, angle: Math.atan2(ahead.y - spot.y, ahead.x - spot.x), alpha: 0.6 * shown * (1.1 - along * 0.5) });
      }
    },
  };
});
