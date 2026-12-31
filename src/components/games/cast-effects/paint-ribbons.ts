import { turnPoint, type CastShow, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { LIFT } from "./draw-solid";
import { findSprite, mix, mixColors, smooth, stampSprite, tracePath, type EffectPalette } from "./effect-brushes";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, widenThin, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

type RibbonStep = StepOf<"ribbon">;
interface Band { points: readonly Spot[]; wide: number; tint: string; alpha: number }

const FULL_TURN = Math.PI * 2;
const PARTS = 40;
const BODY_METERS = 1.8;

/// Повітря саме прозоре: його видно з тонкого світлого краю, мʼякої тіні під ним і пилу, який воно несе.
export const paintRibbons: StepPainter<"ribbon"> = (step, show, seed) => findAnchors(step, show).flatMap((anchor) => COURSES[step.course](step, show, anchor, seed));

const COURSES: Record<RibbonStep["course"], (step: RibbonStep, show: CastShow, anchor: Anchor, seed: number) => Painting[]> = { rings: paintCoils, spiral: paintCoils, front: paintFront, silk: paintSilk, ripple: paintRipples };

/// «rings» на мапі — розірвані пориви на різній відстані, «spiral» — лійка, що ширшає догори: кола стосом читалися обручами.
/// Крізь вихор видно землю й речі в ньому: щільні смуги виглядали б залізними обручами.
const SPIRAL_SHEER = 0.5;
function paintCoils(step: RibbonStep, show: CastShow, anchor: Anchor, seed: number): Painting[] {
  const random = createRandom(seed + anchor.index), { palette } = show.presentation, tint = palette[step.tint], scale = findBodyScale(anchor), isRings = step.course === "rings", reach = step.to * BODY_METERS * 0.62;
  const bands = Array.from({ length: step.count }, (_, index) => ({ share: (index + 1) / step.count, turn: (index + random() * 0.4) / step.count * FULL_TURN, speed: step.turns * (0.85 + random() * 0.3), wide: step.width * (0.8 + random() * 0.4) }));
  const grit = Array.from({ length: 26 }, () => ({ turn: random() * FULL_TURN, far: 0.8 + random() * 0.5, level: random(), speed: 0.7 + random() * 0.7 }));
  const paintHalf = (isNear: boolean) => (ctx: CanvasRenderingContext2D, ms: number) => {
    const alpha = fadeInOut(ms, step.lasts, 260, 700);
    if (isNear) for (const { turn, far, level, speed } of grit) {
      const angle = turn + ms / 1000 * step.turns * speed * FULL_TURN, up = level * reach * easeOut(ms / step.opensMs);
      stampSprite(ctx, findSprite("smoke", 0, listDust(palette)), { x: anchor.x + Math.cos(angle) * step.radius * far * scale, y: anchor.y + Math.sin(angle) * step.radius * far * scale - up * LIFT * scale, size: widenThin(ctx, 0.09 * scale, 5), alpha: alpha * 0.75 });
    }
    bands.forEach(({ share, turn, speed, wide }, index) => {
      const late = isRings ? (1 - share) * step.opensMs * 0.5 : 0, grown = easeOut((ms - late) / step.opensMs), radius = step.radius * scale * (isRings ? 0.72 + 0.55 * share : 1), loops = (isRings ? 0.36 + 0.16 * (index % 2) : 0.7) * grown, from = turn + ms / 1000 * speed * FULL_TURN;
      if (grown <= 0) return;
      const points = Array.from({ length: PARTS + 1 }, (_, part) => {
        const along = part / PARTS, angle = from + along * loops * FULL_TURN, up = (isRings ? share * grown : along * grown) * reach * scale, girth = radius * (1 + Math.sin(angle * 3 + index) * 0.035) * (isRings ? 0.88 + along * 0.24 : (0.5 + along * 0.75) * (0.8 + share * 0.35));
        return { x: anchor.x + Math.cos(angle) * girth, y: anchor.y + Math.sin(angle) * girth - (up - reach * scale * 0.4) * LIFT, isNear: Math.sin(angle) > -0.25 };
      });
      for (const run of splitRuns(points, isNear)) drawBand(ctx, { points: run, wide: wide * scale * 0.8, tint, alpha: alpha * (isRings ? 1 : SPIRAL_SHEER) }, palette);
    });
  };
  const moment = { startsAt: anchor.startsAt, lasts: step.lasts };
  return [{ ...moment, layer: "ground", paint: paintHalf(false) }, { ...moment, layer: findBodyLayer(anchor), paint: paintHalf(true) }];
}

const SILK_TILTS = [0.24, -0.42, 0.34, -0.2, 0.46, -0.3], SILK_LOOPS = 5 / FULL_TURN, SILK_PARTS = 96, SILK_TINTS = 48;

/// Шовк щільний: кожна стрічка на своїй висоті й нахилі, перекручується та ловить світло складками, а сусідня біжить назустріч.
function paintSilk(step: RibbonStep, show: CastShow, anchor: Anchor, seed: number): Painting[] {
  const random = createRandom(seed + anchor.index), { palette } = show.presentation, scale = findBodyScale(anchor), reach = step.to * BODY_METERS * 0.62;
  const tint = palette[step.tint], tints = Array.from({ length: SILK_TINTS + 1 }, (_, share) => mixColors(share * 2 < SILK_TINTS ? mixColors(tint, palette.dark, 0.5) : tint, share * 2 < SILK_TINTS ? tint : mixColors(tint, "#ffffff", 0.45), share * 2 / SILK_TINTS % 1));
  const bands = Array.from({ length: step.count }, (_, index) => ({ level: 0.45 + 0.55 * index / Math.max(1, step.count - 1), radius: step.radius * (0.82 + 0.12 * (index % 3)) * scale, tilt: SILK_TILTS[index % SILK_TILTS.length], speed: (index % 2 ? -1 : 1) * step.turns * (0.75 + random() * 0.5), wide: step.width * (0.85 + random() * 0.3) * scale, turn: (index + random() * 0.4) / step.count * FULL_TURN }));
  const paintHalf = (isNear: boolean) => (ctx: CanvasRenderingContext2D, ms: number) => {
    const age = ms / 1000, grown = easeOut(ms / step.opensMs), alpha = fadeInOut(ms, step.lasts, step.opensMs * 0.5, step.lasts * 0.25);
    for (const { level, radius, tilt, speed, wide, turn } of bands) {
      const points = Array.from({ length: SILK_PARTS + 1 }, (_, part) => {
        const along = part / SILK_PARTS, angle = turn + (along * SILK_LOOPS * Math.sign(speed) + age * speed) * FULL_TURN, up = level * reach + tilt * Math.sin(angle + turn), far = radius * (1.5 - 0.5 * grown) * (1 + 0.07 * Math.sin(angle * 3 + age * 1.4));
        return { x: anchor.x + Math.cos(angle) * far, y: anchor.y + Math.sin(angle) * far - (up - reach * 0.4) * scale * LIFT, isNear: Math.sin(angle) > -0.25, along };
      });
      for (const run of splitRuns(points, isNear)) drawCloth(ctx, run, { wide, alpha, twist: turn - age * 1.6 }, tints);
    }
  };
  const moment = { startsAt: anchor.startsAt, lasts: step.lasts };
  return [{ ...moment, layer: "ground", paint: paintHalf(false) }, { ...moment, layer: findBodyLayer(anchor), paint: paintHalf(true) }];
}

/// Клаптик за клаптиком: де тканина стає ребром, вона вужча й темніша, де розгортається — ширша й світла.
function drawCloth(ctx: CanvasRenderingContext2D, points: readonly (Spot & { along: number })[], { wide, alpha, twist }: { wide: number; alpha: number; twist: number }, tints: readonly string[]): void {
  const least = widenThin(ctx, 0, 0.6), findHalf = (along: number) => wide * (0.32 + 0.3 * Math.sin(along * 7 + twist)) * smooth(0, 0.2, along) * smooth(1, 0.8, along) + least;
  const rim = (index: number, side: number): Spot => {
    const before = points[Math.max(0, index - 1)], after = points[Math.min(points.length - 1, index + 1)], long = Math.hypot(after.x - before.x, after.y - before.y) || 1, away = side * findHalf(points[index].along) / long;
    return { x: points[index].x - (after.y - before.y) * away, y: points[index].y + (after.x - before.x) * away };
  };
  const left = points.map((_, index) => rim(index, 1)), right = points.map((_, index) => rim(index, -1));
  ctx.save();
  ctx.globalAlpha *= alpha * 0.92;
  for (let index = 0; index < points.length - 1; index++) {
    const next = Math.min(index + 2, points.length - 1), fold = 0.52 + 0.34 * Math.sin(points[index].along * 21 + twist * 1.7);
    ctx.fillStyle = tints[Math.round(fold * SILK_TINTS)];
    ctx.beginPath();
    tracePath(ctx, [left[index], left[index + 1], left[next], right[next], right[index + 1], right[index]]);
    ctx.fill();
  }
  ctx.restore();
}

const listDust = ({ dark, body }: EffectPalette): string[] => [mixColors(dark, "#6d6256", 0.6), mixColors(body, "#b3a48e", 0.6), "#e9dfcd"];

/// Дальня половина обходить фігуру ззаду, ближня — спереду.
function splitRuns<Point extends Spot & { isNear: boolean }>(points: readonly Point[], isNear: boolean): Point[][] {
  const runs: Point[][] = [[]];
  for (const [index, point] of points.entries()) {
    if (point.isNear === isNear || points[index - 1]?.isNear === isNear || points[index + 1]?.isNear === isNear) runs[runs.length - 1].push(point);
    else if (runs[runs.length - 1].length) runs.push([]);
  }
  return runs.filter(({ length }) => length > 2);
}

function drawBand(ctx: CanvasRenderingContext2D, { points, wide, tint, alpha }: Band, { dark, core }: EffectPalette): void {
  const layers = [[0.12, 1.25, dark, 0.28], [0, 1, mixColors(tint, dark, 0.35), 0.3], [-0.12, 0.62, tint, 0.38], [-0.4, 0.16, mixColors(core, "#ffffff", 0.6), 0.85]] as const;
  ctx.save();
  const base = ctx.globalAlpha * alpha;
  for (const [aside, share, color, strength] of layers) {
    ctx.globalAlpha = base * strength;
    ctx.fillStyle = color;
    ctx.beginPath();
    tracePath(ctx, widenBand(points, aside * wide, Math.max(share * wide, widenThin(ctx, 0, 1.4))));
    ctx.fill();
  }
  ctx.restore();
}

/// Стрічка сходить нанівець з обох кінців.
function widenBand(points: readonly Spot[], aside: number, wide: number): Spot[] {
  const [left, right]: [Spot[], Spot[]] = [[], []];
  points.forEach((point, index) => {
    const before = points[Math.max(0, index - 1)], after = points[Math.min(points.length - 1, index + 1)], long = Math.hypot(after.x - before.x, after.y - before.y) || 1, normal = { x: -(after.y - before.y) / long, y: (after.x - before.x) / long };
    const half = wide / 2 * Math.sin(Math.PI * mix(0.03, 0.97, index / (points.length - 1))) ** 0.7;
    left.push({ x: point.x + normal.x * (aside + half), y: point.y + normal.y * (aside + half) });
    right.unshift({ x: point.x + normal.x * (aside - half), y: point.y + normal.y * (aside - half) });
  });
  return [...left, ...right];
}

const PUFFS = 16;

/// Сторчова стіна повітря йде від заклинача: вигнутий світлий гребінь, тінь за ним і пил, який вона мете перед собою.
function paintFront(step: RibbonStep, show: CastShow, anchor: Anchor, seed: number): Painting[] {
  const { field, presentation: { palette } } = show, random = createRandom(seed), path = field?.meters ?? step.radius, across = field ? (field.shape === "circle" ? field.meters * 2 : field.width) : step.radius, origin = field && field.shape !== "circle" ? field.origin : anchor, angle = field && field.shape !== "circle" ? field.angle : show.towards;
  const puffs = Array.from({ length: PUFFS }, (_, index) => ({ side: (index + 0.5) / PUFFS * 2 - 1, late: random() * 0.12, size: 0.8 + random() * 0.7, turn: random() * FULL_TURN }));
  const place = (along: number, side: number): Spot => {
    const turned = turnPoint(along, side, angle);
    return { x: origin.x + turned.x, y: origin.y + turned.y };
  };
  return Array.from({ length: step.count }, (_, index): Painting => {
    const late = index * 90, lasts = step.lasts - late;
    return {
      layer: "air", startsAt: anchor.startsAt + late, lasts,
      paint: (ctx, ms) => {
        const gone = easeOut(ms / step.opensMs), alpha = fadeInOut(ms, lasts, 50, lasts * 0.55), front = path * (1 - index * 0.14) * gone, wide = across * mix(0.35, 1, smooth(0, 0.4, gone)), bow = Math.min(front * 0.6, path * 0.2);
        const points = Array.from({ length: PARTS + 1 }, (_, part) => { const side = part / PARTS * 2 - 1; return place(front - bow * side * side, side * wide / 2); });
        if (!index) for (const { side, late: lag, size, turn } of puffs) stampSprite(ctx, findSprite("smoke", Math.round(turn * 9), listDust(palette)), { ...place(Math.max(0, front - bow * side * side - path * (0.05 + lag)), side * wide / 2), size: step.width * 3.4 * size * mix(0.5, 1.2, gone), angle: turn + ms / 700, alpha: alpha * 0.6 });
        drawBand(ctx, { points, wide: step.width * (index ? 1.6 : 2.6), tint: palette[step.tint], alpha }, palette);
      },
    };
  });
}

/// Хвилі голосу: уперед летять дугами-півмісяцями, на місці розходяться рваними уривками, щоб не складатися в кільця.
function paintRipples(step: RibbonStep, show: CastShow, anchor: Anchor, seed: number): Painting[] {
  const random = createRandom(seed + anchor.index), { palette } = show.presentation, gap = (step.lasts - step.opensMs) / Math.max(1, step.count - 1), isAimed = step.turns > 0;
  return Array.from({ length: step.count }, (_, index): Painting => {
    const arcs = isAimed ? [{ middle: show.towards + (random() - 0.5) * 0.2, sweep: 2, far: 1 }] : Array.from({ length: 3 }, (_, part) => ({ middle: (part + random() * 0.6) / 3 * FULL_TURN, sweep: 0.9 + random() * 0.6, far: 0.8 + random() * 0.35 }));
    return {
      layer: "air", startsAt: anchor.startsAt + index * gap, lasts: step.opensMs,
      paint: (ctx, ms) => {
        const share = ms / step.opensMs, grown = 1 - (1 - share) ** 2, radius = step.radius * (1 - index * 0.06) * Math.max(grown, 0.08), flown = step.turns * grown, alpha = smooth(0, 0.12, share) * smooth(1, 0.45, share);
        for (const { middle, sweep, far } of arcs) {
          const points = Array.from({ length: PARTS + 1 }, (_, part) => {
            const angle = middle + (part / PARTS - 0.5) * sweep, away = radius * far * (1 + Math.sin(angle * 5 + index) * 0.04);
            return { x: anchor.x + Math.cos(show.towards) * flown + Math.cos(angle) * away, y: anchor.y + Math.sin(show.towards) * flown + Math.sin(angle) * away };
          });
          drawBand(ctx, { points, wide: step.width * (1 + grown * 1.6), tint: palette[step.tint], alpha }, palette);
        }
      },
    };
  });
}
