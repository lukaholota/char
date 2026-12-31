import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findSprite, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, listMarks, listNearby, type Anchor, type StepPainter } from "./painting";

interface Breath { from: Spot; to: Spot; size: number; bow: number; seed: number }

const WISPS = 7;
const LIPS_SHARE = 0.72;
/// Два струмені з ніздрів розходяться, щоб читалися саме двома.
const SNORT_SPREAD = 0.55;
/// Подих на зріст людини згори був би за палець завширшки.
const BREATH_SCALE = 1.7;

const stepAlong = ({ x, y }: Spot, angle: number, far: number): Spot => ({ x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far });
const aimAt = (from: Spot, to: Spot) => Math.atan2(to.y - from.y, to.x - from.x);

/// Пара, як узимку: вузька біля губ, далі ширшає, рветься на пасма й тане.
function drawBreath(ctx: CanvasRenderingContext2D, { from, to, size, bow, seed }: Breath, share: number, { edge, body, core }: EffectPalette, isGathering = false, glow = 0): void {
  const random = createRandom(seed), angle = aimAt(from, to), white = 1 - glow, colors = [mixColors(edge, body, 0.6), mixColors(body, "#eef3f6", 0.55 * white), mixColors(core, "#ffffff", 0.5 * white)];
  for (let wisp = 0; wisp < WISPS; wisp++) {
    const [late, reach, aside, spin] = [random() * 0.32, 0.5 + random() * 0.5, random() - 0.5, random()], life = (share - late) / 0.68;
    if (life <= 0 || life >= 1) continue;
    const flown = easeOut(life) * reach, along = isGathering ? 1 - flown / reach : flown, off = (bow * Math.sin(along * Math.PI) + aside * along * 0.9) * size;
    stampSprite(ctx, findSprite("mist", wisp, colors), {
      x: from.x + (to.x - from.x) * along - Math.sin(angle) * off, y: from.y + (to.y - from.y) * along + Math.cos(angle) * off,
      size: size * (0.45 + 1.15 * along), stretch: 0.66, angle: angle + aside * 0.8 + spin * life, alpha: 0.62 * smooth(0, 0.14, life) * smooth(1, 0.4, life),
    });
  }
}

export const paintBreaths: StepPainter<"breath"> = (step, show, seed) => {
  const { palette } = show.presentation;
  return findAnchors(step, show).flatMap((anchor) => Array.from({ length: step.breaths }, (_, index) => ({
    layer: step.course === "across" ? "air" as const : findBodyLayer(anchor), startsAt: anchor.startsAt + index * step.gapMs, lasts: step.lasts,
    paint: (ctx: CanvasRenderingContext2D, ms: number) => listBreaths(step, show, anchor).forEach((breath, part) => drawBreath(ctx, { ...breath, seed: seed + anchor.index * 31 + index * 7 + part }, ms / step.lasts, palette, step.course === "in", step.glow)),
  })));
};

function listBreaths({ course, meters, when }: Parameters<typeof paintBreaths>[0], show: CastShow, anchor: Anchor): Omit<Breath, "seed">[] {
  const size = Math.max(0.5, anchor.radius * 0.85);
  if (course === "across") return listMarks(show, when).filter(({ key }) => key !== anchor.key).map((mark) => {
    const angle = aimAt(anchor, mark);
    return { from: stepAlong(anchor, angle, anchor.radius * LIPS_SHARE), to: stepAlong(mark, angle + Math.PI, mark.radius * LIPS_SHARE), size, bow: 0.35 };
  });
  if (course === "snort") return [-1, 1].map((side) => {
    const angle = (anchor.key === show.source?.key || !show.source ? show.towards : aimAt(anchor, show.source)) + side * SNORT_SPREAD, from = stepAlong(anchor, angle, anchor.radius * LIPS_SHARE);
    return { from, to: stepAlong(from, angle, meters * BREATH_SCALE * findBodyScale(anchor) + anchor.radius * 0.6), size: size * 0.75, bow: side * 0.18 };
  });
  const isSource = anchor.key === show.source?.key, angle = isSource ? show.towards : show.source ? aimAt(anchor, show.source) : -Math.PI / 2, from = stepAlong(anchor, angle, anchor.radius * LIPS_SHARE);
  return [{ from, to: stepAlong(from, angle, meters * BREATH_SCALE * findBodyScale(anchor) + anchor.radius * 0.4), size, bow: 0.12 }];
}

/// Мова, яку чують сусіди: слова виходять парою з губ і розлітаються до кожного, хто поруч.
export const paintSpeech: StepPainter<"syllables"> = (step, show, seed) => findAnchors({ ...step, place: "source" }, show).map((anchor) => {
  const { palette } = show.presentation, listeners = listNearby(show), gap = step.lasts * 0.62 / step.count, flightMs = step.lasts - gap * (step.count - 1);
  const words = Array.from({ length: step.count }, (_, word): Breath => {
    const listener = listeners[word % Math.max(1, listeners.length)], angle = listener ? aimAt(anchor, listener) : show.towards + (word % 3 - 1) * 0.45, from = stepAlong(anchor, angle, anchor.radius * LIPS_SHARE);
    return { from, to: listener ? stepAlong(listener, angle + Math.PI, listener.radius) : stepAlong(from, angle, anchor.radius * 2.4), size: anchor.radius * 0.7, bow: word % 2 ? 0.7 : -0.7, seed: seed + word * 13 };
  });
  return { layer: "air", startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => words.forEach((word, index) => drawBreath(ctx, word, (ms - index * gap) / flightMs, palette)) };
});
