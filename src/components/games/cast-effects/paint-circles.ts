import { type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, tracePath, type EffectPalette } from "./effect-brushes";
import { drawTrail } from "./paint-energy";
import { drawMatter } from "./paint-signs";
import { isWeapon } from "./paint-weapons";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, listHotColors, widenThin, type Anchor, type StepOf, type StepPainter } from "./painting";

type CirclesStep = StepOf<"circles">;
type CirclesPaint = (ctx: CanvasRenderingContext2D, ms: number) => void;

const FULL_TURN = Math.PI * 2;
const BREAK_MS = 380;
const onArc = ({ x, y }: Spot, radius: number, angle: number): Spot => ({ x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });
const listArc = (centre: Spot, radius: number, from: number, to: number, parts: number): Spot[] => Array.from({ length: parts + 1 }, (_, part) => onArc(centre, radius, mix(from, to, part / parts)));

/// Накреслене коло — випалений слід, крізь який пробивається жар. Коло довкола фігури чи аури — живі пасма, що облітають її, а не обруч.
export const paintCircles: StepPainter<"circles"> = (step, show, seed) => isUnderWeapon(step, show) ? [] : findAnchors(step, show).map((anchor) => {
  const { palette, recipe } = show.presentation, isGround = step.form === "sigil", isBurntIn = isGround && step.place !== "source" && recipe !== "aura" && (step.isRune || step.corners > 2), lasts = step.breaksAt === undefined ? step.lasts : Math.min(step.lasts, step.breaksAt + BREAK_MS);
  const paint = isBurntIn ? burnSigil(step, anchor, palette, createRandom(seed)) : findBodyCircles(step)(step, anchor, palette, createRandom(seed));
  return { layer: isGround ? "ground" : findBodyLayer(anchor), startsAt: anchor.startsAt, lasts, paint };
});

/// Згори викликана зброя лежить просто на колі, і коло перебиває її обрис.
const isUnderWeapon = ({ form, place }: CirclesStep, show: Parameters<StepPainter<"circles">>[1]) => form === "sigil" && show.presentation.steps.some((other) => other.kind === "figure" && other.place === place && isWeapon(other.form));

type DrawCircles = (step: CirclesStep, anchor: Anchor, palette: EffectPalette, random: () => number) => CirclesPaint;
const findBodyCircles = ({ form, corners, place }: CirclesStep): DrawCircles => {
  if (form === "crown") return corners > 2 ? closeThorns : floatHalo;
  return form === "wrap" && place !== "center" ? climbBody : circleWisps;
};

const THORN_PARTS = 10;
/// Прокляття вганяє в жертву стільки шипів, скільки в корони кутів. Три гнуться гаками довкола тіла, чотири стають прямим хрестом: різні й без кольору.
const closeThorns: DrawCircles = (step, anchor, palette, random) => {
  const { corners } = step, isHooked = corners === 3, hot = listHotColors(palette), soot = [palette.dark, palette.dark, palette.edge] as const;
  const thorns = Array.from({ length: corners }, (_, corner) => ({ turn: -Math.PI / 2 + (corner + (isHooked ? 0 : 0.5) + (random() - 0.5) * 0.14) / corners * FULL_TURN, long: 0.88 + random() * 0.24, late: corner * 70 + random() * 40 }));
  return (ctx, ms) => {
    const shown = fadeInOut(ms, step.lasts, 140, step.lasts * 0.35);
    for (const [corner, { turn, long, late }] of thorns.entries()) {
      const drives = easeOut((ms - late) / 260), tip = anchor.radius * mix(1.75, 0.72, drives) + 0.02 * Math.sin(ms / 230 + corner), root = tip + anchor.radius * 1.25 * long, hook = isHooked ? 1.15 : 0.1;
      const spine = Array.from({ length: THORN_PARTS + 1 }, (_, part) => {
        const share = part / THORN_PARTS;
        return onArc(anchor, mix(tip, root, share), turn + hook * share ** 1.4 + Math.sin(share * 7 + ms / 260 + corner) * 0.03 * share);
      });
      for (let part = 3; part <= THORN_PARTS; part++) stampSprite(ctx, findSprite("smoke", part + corner, [...soot]), { ...spine[part], size: anchor.radius * mix(0.3, 1.05, part / THORN_PARTS), angle: part + ms / 1400, alpha: mix(0.3, 0.8, part / THORN_PARTS) * shown });
      fillThorn(ctx, spine, anchor.radius * 0.26, 0, mixColors(palette.dark, "#000000", 0.45), 0.95 * shown);
      fillThorn(ctx, spine, anchor.radius * 0.26, 0.8, palette.body, 0.75 * shown);
      stampSprite(ctx, findSprite("mist", corner, hot), { ...spine[1], size: anchor.radius * 0.55, angle: corner + ms / 900, alpha: 0.6 * shown });
      drawGlow(ctx, spine[0], widenThin(ctx, anchor.radius * 0.42, 8), palette.core, mix(1, 0.6, drives) * shown);
    }
  };
};

/// `lit` звужує шип до освітленого боку: 0 — усе тіло, ближче до 1 — тонша смуга світла вздовж краю.
function fillThorn(ctx: CanvasRenderingContext2D, spine: Spot[], wide: number, lit: number, color: string, alpha: number): void {
  const sides = spine.map((spot, index) => {
    const before = spine[Math.max(0, index - 1)], after = spine[Math.min(spine.length - 1, index + 1)], long = Math.hypot(after.x - before.x, after.y - before.y) || 1, share = index / (spine.length - 1);
    const half = wide * Math.sin(share ** 0.7 * Math.PI), across = { x: (before.y - after.y) / long * half, y: (after.x - before.x) / long * half };
    return [{ x: spot.x + across.x, y: spot.y + across.y }, { x: spot.x + across.x * (2 * lit - 1), y: spot.y + across.y * (2 * lit - 1) }];
  });
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  tracePath(ctx, [...sides.map(([near]) => near), ...sides.map(([, far]) => far).toReversed()]);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const HALO_PARTS = 22;
/// Німб висить над головою: згори його видно вище обличчя сплющеним колом, що мерехтить і сіє світло вниз.
const floatHalo: DrawCircles = (step, anchor, palette, random) => {
  const wide = Math.max(anchor.radius * 0.8, step.radius * findBodyScale(anchor)), parts = Array.from({ length: HALO_PARTS }, random), hot = listHotColors(palette);
  return (ctx, ms) => {
    const shown = fadeInOut(ms, step.lasts, 260, step.lasts * 0.3), lands = easeOut(ms / 520), middle = { x: anchor.x, y: anchor.y - anchor.radius * mix(2, 1.18, lands) + Math.sin(ms / 460) * 0.03 };
    const at = (turn: number): Spot => ({ x: middle.x + Math.cos(turn) * wide, y: middle.y + Math.sin(turn) * wide * 0.36 });
    stampSprite(ctx, findSprite("glow", 0, [palette.edge, palette.edge]), { ...middle, size: wide * 3.4, stretch: 0.6, alpha: 0.5 * shown, isGlow: true });
    for (const [part, roll] of parts.entries()) {
      const turn = (part + roll * 0.7) / HALO_PARTS * FULL_TURN + ms / 2600, glint = 0.55 + 0.45 * Math.sin(ms / 140 + roll * 20);
      stampSprite(ctx, findSprite("mist", part, hot), { ...at(turn), size: wide * (0.26 + roll * 0.26), stretch: 0.6, angle: turn + Math.PI / 2, alpha: 0.65 * glint * shown });
    }
    for (let arc = 0; arc < 5; arc++) {
      const from = arc / 5 * FULL_TURN + ms / 1100 + parts[arc], long = 1 + parts[arc + 5] * 0.5;
      drawTrail(ctx, Array.from({ length: 9 }, (_, part) => at(from - part / 8 * long)), widenThin(ctx, wide * 0.15, 2.2), "orb", palette, 0.85 * shown);
    }
  };
};

const CLIMB_PARTS = 26, CLIMB_MS = 900, CLIMB_TURN = 6.4;
/// Чари обвивають тіло знизу вгору. Видно лише ту частину витка, що йде перед фігурою: цілий виток на пласкій фішці читався як закреслення.
const climbBody: DrawCircles = (step, anchor, palette, random) => {
  const reach = anchor.radius * 1.18, hot = listHotColors(palette), amount = step.count + 1, streams = Array.from({ length: amount }, (_, index) => ({ turn: index / amount * FULL_TURN + random() * 0.6, late: index * 130 + random() * 60, wide: 0.94 + random() * 0.14 }));
  return (ctx, ms) => {
    const ends = smooth(step.lasts, step.lasts * 0.72, ms);
    for (const { turn, late, wide } of streams) {
      const head = (ms - late) / CLIMB_MS;
      if (head <= 0) continue;
      const left = ends * smooth(2, 1.3, head);
      const coil = Array.from({ length: CLIMB_PARTS + 1 }, (_, part) => {
        const up = Math.min(1.3, Math.max(0, head - part / CLIMB_PARTS * 0.62)), angle = turn + up * CLIMB_TURN, slim = reach * mix(1.1, 0.86, up) * wide;
        return { x: anchor.x + Math.cos(angle) * slim, y: anchor.y + Math.sin(angle) * slim * 0.42 + anchor.radius * mix(0.75, -1, up), front: Math.sin(angle) };
      });
      for (let part = 1; part <= CLIMB_PARTS; part += 3) stampSprite(ctx, findSprite("mist", part, hot), { ...coil[part], size: anchor.radius * (0.3 + part / CLIMB_PARTS * 0.4), angle: part + turn, alpha: 0.5 * left * (1 - part / CLIMB_PARTS) * smooth(-0.4, 0.4, coil[part].front) });
      for (const run of splitFront(coil)) drawTrail(ctx, run, widenThin(ctx, anchor.radius * 0.08, 1.7), "orb", palette, 0.9 * left);
      if (head < 1.3 && coil[0].front > 0) drawGlow(ctx, coil[0], widenThin(ctx, anchor.radius * 0.36, 7), palette.core, 0.8 * left * coil[0].front);
    }
  };
};

function splitFront<Point extends Spot & { front: number }>(coil: Point[]): Point[][] {
  const runs: Point[][] = [[]];
  for (const point of coil) {
    if (point.front > -0.1) runs[0].unshift(point);
    else if (runs[0].length) runs.unshift([]);
  }
  return runs.filter((run) => run.length > 2).map((run) => run.toReversed());
}

const WISP_PARTS = 18;
const MOST_WISP_METERS = 0.2;
/// Жила в пасмі рветься на шматки різної товщини: суцільна дуга читалася як намальований обруч.
const VEINS = [[0, 0.34, 1], [0.28, 0.6, 0.6], [0.66, 0.95, 0.4]] as const;
/// Вінець згори — те саме коло голови, тож він іде по краю фігури, щоб не закрити обличчя.
const SNUG_SHARES: Record<Exclude<CirclesStep["form"], "sigil">, number> = { wrap: 1.14, crown: 0.94, palm: 0 };

function circleWisps(step: CirclesStep, anchor: Anchor, palette: EffectPalette, random: () => number): CirclesPaint {
  const form = step.form === "sigil" ? "wrap" : step.form, isPalm = form === "palm", scale = step.place === "center" ? 1 : findBodyScale(anchor);
  const radius = isPalm ? step.radius * scale : Math.max(form === "wrap" ? step.radius * scale : 0, anchor.radius * SNUG_SHARES[form]), count = Math.min(6, step.count + 1);
  const wisps = Array.from({ length: count }, (_, index) => ({ turn: (index + random() * 0.6) / count * FULL_TURN, reach: radius * (0.78 + random() * 0.36), long: 0.7 + random() * 1.1, pace: 420 + random() * 260, late: random() * 220, phase: random() * 6, drift: (random() - 0.35) * 0.7 }));
  const thick = Math.min(MOST_WISP_METERS, radius * (isPalm ? 0.2 : 0.1)), hot = listHotColors(palette);
  return (ctx, ms) => {
    const broken = step.breaksAt === undefined ? 0 : smooth(0, BREAK_MS, ms - step.breaksAt), shown = fadeInOut(ms, step.lasts, 160, Math.min(700, step.lasts * 0.45)) * (1 - broken);
    drawGlow(ctx, anchor, radius * 2.9, palette.edge, (radius > 3 ? 0.18 : 0.4) * shown);
    for (const [index, { turn, reach, long, pace, late, phase, drift }] of wisps.entries()) {
      const grown = easeOut((ms - late) / 380);
      if (grown <= 0) continue;
      const head = turn + ms / pace;
      const stream = Array.from({ length: WISP_PARTS + 1 }, (_, part) => {
        const back = part / WISP_PARTS, angle = head - back * long * grown;
        return onArc(anchor, reach * (1 + back * drift + 0.07 * Math.sin(angle * 5 + phase) + 0.04 * Math.sin(ms / 170 + back * 9) + back * broken * 1.6) * mix(1.5, 1, grown), angle);
      });
      for (let part = 1; part <= WISP_PARTS; part += 2) {
        const back = part / WISP_PARTS, size = Math.min(1.5, radius * 0.8) * (0.45 + 0.75 * Math.sin(Math.min(1, back * 1.5) * Math.PI / 2));
        stampSprite(ctx, findSprite("mist", part + index, hot), { ...stream[part], size, angle: head * 0.6 + part, alpha: 0.6 * shown * grown * (1 - back) ** 0.7 });
      }
      for (const [from, to, share] of VEINS) drawTrail(ctx, stream.slice(Math.floor(from * WISP_PARTS), Math.ceil(to * WISP_PARTS) + 1), widenThin(ctx, thick * share, 1.6), "orb", palette, shown * grown * (0.3 + 0.25 * Math.sin(ms / 90 + phase + from * 8)));
      drawGlow(ctx, stream[0], widenThin(ctx, thick * 3.4, 8), palette.core, 0.6 * shown);
    }
  };
}

const CHUNK_POINTS = 3;
const HEATS = [0.3, 0.62, 1] as const;

function burnSigil(step: CirclesStep, anchor: Anchor, palette: EffectPalette, random: () => number): CirclesPaint {
  const radius = Math.max(step.radius * (step.place === "center" ? 1 : findBodyScale(anchor)), step.place === "center" ? 0 : anchor.radius * 1.4), grain = Array.from({ length: 64 }, random), tilt = random() * FULL_TURN;
  const grooves = Array.from({ length: step.count }, (_, index) => traceGroove(anchor, radius * (1 - index * 0.2), tilt + index, step.corners)).flat(), runes = step.isRune ? listRunes(anchor, radius * 0.9, radius * 0.13, tilt) : [];
  const steam = Array.from({ length: 9 }, (_, index) => ({ angle: (index + random()) / 9 * FULL_TURN, far: radius * (0.75 + random() * 0.3), late: random() * 500, variant: index, size: radius * (0.5 + random() * 0.35) }));
  const width = Math.min(0.1, Math.max(0.05, radius * 0.03));
  return (ctx, ms) => {
    const broken = step.breaksAt === undefined ? 0 : smooth(0, BREAK_MS, ms - step.breaksAt), grown = easeOut(ms / 460), shown = smooth(0, 120, ms) * smooth(step.lasts, step.lasts * 0.6, ms) * (1 - broken), heat = smooth(120, 460, ms) * smooth(step.lasts * 0.85, step.lasts * 0.4, ms) * (1 - broken) * (step.isRune ? 0.8 : 0.5);
    const drawn = [...grooves.map((line) => line.slice(0, Math.max(2, Math.ceil(line.length * grown)))), ...(grown > 0.8 ? runes : [])];
    ctx.save();
    ctx.globalAlpha *= shown;
    drawShade(ctx, anchor, radius * 2.7, palette.dark, 0.38);
    drawMatter(ctx, [{ meters: width, lines: drawn }], { matter: "burnt" }, palette, grain);
    ctx.restore();
    drawGlow(ctx, anchor, radius * 2.7, palette.edge, 0.42 * heat);
    runHeat(ctx, drawn, width, palette, heat, ms);
    for (const { angle, far, late, variant, size } of steam) {
      const share = (ms - late) / Math.max(400, step.lasts - late);
      if (share > 0 && share < 1) stampSprite(ctx, findSprite("mist", variant, listHotColors(palette)), { ...onArc(anchor, far, angle), y: anchor.y + Math.sin(angle) * far - share * radius * 0.35, size: size * (0.7 + share * 0.8), angle: angle + share, alpha: 0.34 * fadeInOut(share, 1, 0.25, 0.6) * (1 - broken) });
    }
  };
}

/// Жар біжить слідом нерівно: одні ділянки спалахують, інші вже пригасли.
function runHeat(ctx: CanvasRenderingContext2D, lines: readonly (readonly Spot[])[], width: number, palette: EffectPalette, heat: number, ms: number): void {
  if (heat <= 0.01) return;
  const buckets: Spot[][][] = HEATS.map(() => []);
  lines.forEach((line, row) => {
    for (let at = 0; at < line.length - 1; at += CHUNK_POINTS) {
      const wave = 0.5 + 0.3 * Math.sin(at * 0.55 + row * 2.1 - ms / 150) + 0.3 * Math.sin(at * 0.23 - row + ms / 310);
      if (wave > 0.12) buckets[wave > 0.75 ? 2 : wave > 0.42 ? 1 : 0].push(line.slice(at, at + CHUNK_POINTS + 1));
    }
  });
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalCompositeOperation = "lighter";
  const base = ctx.globalAlpha * heat;
  buckets.forEach((chunks, index) => {
    ctx.beginPath();
    for (const chunk of chunks) tracePath(ctx, chunk);
    for (const [scale, px, color, alpha] of [[5.5, 5, palette.edge, 0.22], [2.4, 2.4, palette.body, 0.5], [0.8, 0.8, palette.core, 0.85]] as const) {
      ctx.lineWidth = widenThin(ctx, width * scale, px);
      ctx.strokeStyle = color;
      ctx.globalAlpha = base * alpha * HEATS[index];
      ctx.stroke();
    }
  });
  ctx.restore();
}

/// Рука веде коло нерівно, а сторони фігури всередині — рівними короткими відрізками, щоб жар біг і ними.
function traceGroove(centre: Spot, radius: number, tilt: number, corners: number): Spot[][] {
  const circle = Array.from({ length: 73 }, (_, part) => onArc(centre, radius * (1 + 0.012 * Math.sin(part * 0.9 + tilt) + 0.01 * Math.sin(part * 0.37)), tilt + part / 72 * FULL_TURN));
  if (corners < 3) return [circle];
  const skip = corners >= 5 ? Math.floor((corners - 1) / 2) : 1, tips = Array.from({ length: corners + 1 }, (_, corner) => onArc(centre, radius * 0.96, tilt + corner * skip / corners * FULL_TURN));
  return [circle, tips.slice(1).flatMap((tip, side) => Array.from({ length: 12 }, (_, part) => ({ x: mix(tips[side].x, tip.x, part / 12), y: mix(tips[side].y, tip.y, part / 12) }))).concat(tips[corners])];
}

const RUNE_STROKES: [number, number][][] = [[[-0.4, -1], [-0.4, 1]], [[-0.4, -0.6], [0.5, 0]], [[0.4, -1], [0.4, 0.8]], [[-0.4, 0.2], [0.4, -0.5]], [[-0.4, 0.4], [0.5, 1]]];
const traceRune = (letter: number, middle: Spot, size: number, angle: number): Spot[] => RUNE_STROKES[letter % RUNE_STROKES.length].map(([side, up]) => onArc(onArc(middle, side * size, angle + Math.PI / 2), up * size * 0.6, angle));
const listRunes = (centre: Spot, radius: number, size: number, tilt: number): Spot[][] => Array.from({ length: 10 }, (_, index) => tilt + index / 10 * FULL_TURN).flatMap((angle, index) => [0, 1, 2].map((stroke) => traceRune(index * 2 + stroke * (index % 3 + 1), onArc(centre, radius, angle), size, angle)));
