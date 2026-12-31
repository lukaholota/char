import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawGlow, drawShade, mix, smooth, tracePath } from "./effect-brushes";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, widenThin, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2;
const RELEASE_MS = 260;
const NEEDLES = 15;
const CURLS = 6;
const MOST_THREADS = 14;
const THREAD_PARTS = 5;

/// Рвані нитки спіраллю стягуються до долоні, а на зриві сила вибухає нерівними голками й одразу гасне.
export const paintGather: StepPainter<"gather"> = (step, show, seed) => findAnchors({ ...step, place: "hand" }, show).map((anchor) => {
  const random = createRandom(seed), size = step.size * findBodyScale(anchor) * 1.25, { palette } = show.presentation, leansTo = random() * FULL_TURN;
  const at = (turn: number, far: number): Spot => ({ x: anchor.x + Math.cos(turn) * far * size, y: anchor.y + Math.sin(turn) * far * size });
  const threads = Array.from({ length: Math.min(MOST_THREADS, Math.ceil(step.motes * 0.6)) }, (_, index) => ({ turn: index * 2.4 + random(), reach: 2.2 + random() * 2.6, late: random() * 0.5, long: 0.1 + random() * 0.16, wide: 0.6 + random() * 0.7 }));
  const curls = Array.from({ length: CURLS }, (_, index) => ({ turn: (index + random() * 0.8) / CURLS * FULL_TURN, far: 0.5 + random() * 0.7, bend: 0.7 + random() * 0.9, beat: random() * FULL_TURN }));
  const needles = Array.from({ length: NEEDLES }, () => {
    const turn = random() * FULL_TURN, leans = 0.55 + 0.45 * Math.cos(turn - leansTo);
    return { turn, far: (2 + random() ** 2 * 4.6) * mix(0.65, 1.15, leans), wide: 0.1 + random() * 0.12, late: random() * 0.12 };
  });
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts + RELEASE_MS,
    paint: (ctx, ms) => {
      const share = Math.min(1, ms / step.lasts), burst = Math.max(0, (ms - step.lasts) / RELEASE_MS);
      const strokeTorn = (points: readonly Spot[], meters: number, alpha: number) => {
        for (const [color, wide, seen] of [[palette.body, 2.6, 0.45], [palette.core, 1, 1]] as const) {
          ctx.strokeStyle = color;
          ctx.globalAlpha = alpha * seen;
          ctx.lineWidth = widenThin(ctx, meters, 1.5) * wide;
          ctx.beginPath();
          tracePath(ctx, points);
          ctx.stroke();
        }
      };
      drawShade(ctx, anchor, size * 4.5, palette.dark, 0.5 * share * (1 - burst));
      ctx.save();
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.globalCompositeOperation = "lighter";
      if (!burst) {
        for (const { turn, reach, late, long, wide } of threads) {
          const drawn = (share - late) / (1 - late);
          if (drawn <= 0) continue;
          strokeTorn(Array.from({ length: THREAD_PARTS + 1 }, (_, part) => {
            const along = Math.min(1, drawn ** 1.6 + long * part / THREAD_PARTS * (0.5 + drawn));
            return at(turn + step.swirl * along * 2.6, mix(reach, 0.35, along));
          }), size * 0.09 * wide, smooth(0, 0.2, drawn) * smooth(1, 0.86, drawn));
        }
        for (const { turn, far, bend, beat } of curls) {
          const flicker = 0.55 + 0.45 * Math.sin(ms / 48 + beat), grown = far * (0.4 + share * 0.9) * (0.8 + flicker * 0.3), spin = turn + step.swirl * ms / 260;
          strokeTorn(Array.from({ length: THREAD_PARTS + 1 }, (_, part) => at(spin + bend * part / THREAD_PARTS, grown * (0.35 + 0.75 * part / THREAD_PARTS))), size * 0.08, smooth(0.15, 0.7, share) * flicker);
        }
      }
      for (const { turn, far, wide, late } of burst ? needles : []) {
        const flown = easeOut((burst - late) / 0.24), faded = (1 - burst) ** 1.6;
        if (flown <= 0) continue;
        const from = at(turn, far * smooth(0.12, 1, burst) * 0.7), to = at(turn, far * flown), half = widenThin(ctx, size * wide, 3) * 0.5 * (1 - burst * 0.6), aside = { x: -Math.sin(turn) * half, y: Math.cos(turn) * half }, belly = { x: mix(from.x, to.x, 0.3), y: mix(from.y, to.y, 0.3) };
        for (const [color, broad, seen] of [[palette.body, 2.4, 0.6], [palette.core, 1, 1]] as const) {
          ctx.fillStyle = color;
          ctx.globalAlpha = faded * seen;
          ctx.beginPath();
          tracePath(ctx, [from, { x: belly.x + aside.x * broad, y: belly.y + aside.y * broad }, to, { x: belly.x - aside.x * broad, y: belly.y - aside.y * broad }]);
          ctx.fill();
        }
      }
      ctx.restore();
      drawGlow(ctx, anchor, size * (burst ? 5 : 0.9 + share * 1.5), palette.body, burst ? 0.55 * (1 - burst) ** 2 : 0.5 * share);
      drawGlow(ctx, anchor, size * (burst ? 2.1 : 0.4 + share * 0.7), palette.core, burst ? (1 - burst) ** 2 : share);
    },
  };
});
