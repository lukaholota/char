import { measure, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findFlightMs } from "@/rules/world3d/spells/effect-timing";
import { buildNoise, drawGlow, mix, smooth, tracePath } from "./effect-brushes";
import { findHand, listGoals, widenThin, type Painting, type StepPainter } from "./painting";
import { drawTongue } from "./paint-tongues";

const SLICES_PER_METER = 9, MOST_SLICES = 170;
const LICK_MS = 380;
/// Товщина струменя міряна тілом людини, а не клітинкою.
const JET_SCALE = 1.5;
/// Струмінь входить у фігуру, але не закриває обличчя.
const SINKS_SHARE = 0.72;

/// Скільки метрів над ціллю видно, як падає полумʼя згори.
const FALLS_FROM = { x: 0.7, y: -3.6 };

/// Суцільний струмінь полумʼя від руки до цілі, а з course "fall" — згори просто на неї: рветься вперед, тримається, а тоді розпадається на клапті.
export const paintStream: StepPainter<"flight"> = (step, show, seed) => {
  const { source, presentation: { palette } } = show, burns = step.burns ?? "bright", noise = buildNoise(seed);
  if (!source) return [];
  const hand = findHand(show, source), isFalling = step.course === "fall";
  return listGoals(step, show).map((goal, index): Painting => {
    const start = isFalling ? { x: goal.x + FALLS_FROM.x, y: goal.y + FALLS_FROM.y } : hand, whole = measure(start, goal) || 1, length = Math.max(whole * 0.3, whole - (goal.radius ?? 0) * SINKS_SHARE), way = { x: (goal.x - start.x) / whole, y: (goal.y - start.y) / whole }, angle = Math.atan2(way.y, way.x);
    const flightMs = Math.max(60, findFlightMs(step, measure(source, goal))), lasts = flightMs + step.tailMs, random = createRandom(seed + index);
    const licks = Array.from({ length: Math.min(34, Math.round(length * 3.2)) }, () => ({ along: random(), side: random() < 0.5 ? -1 : 1, lean: 0.2 + random() * 0.55, size: 3.4 + random() * 3.4, late: random() * LICK_MS }));
    const findSpine = (along: number, ms: number) => (noise(along * 0.75 - ms / 230, index * 5 + 3) - 0.5) * 0.36 * smooth(0, 0.9, along) * smooth(length + 0.2, length - 0.9, along);
    const place = (along: number, aside: number): Spot => ({ x: start.x + way.x * along - way.y * aside, y: start.y + way.y * along + way.x * aside });
    return {
      layer: "air", startsAt: goal.impactAt - flightMs, lasts,
      paint: (ctx, ms) => {
        const reach = Math.min(1, ms / flightMs) * length, burnt = smooth(flightMs + step.tailMs * 0.3, lasts, ms), width = widenThin(ctx, step.width * JET_SCALE, 4.5), parts = Math.min(MOST_SLICES, Math.max(12, Math.round(reach * SLICES_PER_METER)));
        const slices = Array.from({ length: parts + 1 }, (_, part) => {
          const along = part / parts * reach, held = smooth(burnt * 1.2 - 0.2, burnt * 1.2, noise(along * 1.1 - ms / 420, 20)) * (0.45 + 0.55 * smooth(0, 0.8, along)) * smooth(reach + 0.02, reach - 0.7, along) ** 0.7;
          const half = (side: number) => width * held * (0.32 + noise(along * 1.5 - ms / 120, 40) * 0.5 + (noise(along * 5 - ms / 75, 50 + side * 6) - 0.4) * 0.9);
          return { along, spine: findSpine(along, ms), left: Math.max(0, half(-1)), right: Math.max(0, half(1)), held };
        });
        const outline = (rim: number, scale: number) => [...slices.map(({ along, spine, left, held }) => place(along, spine - left * scale - rim * held)), ...slices.toReversed().map(({ along, spine, right, held }) => place(along, spine + right * scale + rim * held))];
        const fill = (rim: number, scale: number, color: string, alpha: number, isGlow = false) => {
          ctx.save();
          ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
          ctx.globalAlpha *= alpha;
          ctx.fillStyle = color;
          ctx.beginPath();
          tracePath(ctx, outline(rim, scale));
          ctx.fill();
          ctx.restore();
        };
        fill(width * 0.9, 1.4, palette.body, 0.2, true);
        fill(width * 0.42, 1.15, palette.body, 0.5, true);
        fill(width * 0.16, 1.05, burns === "black" ? palette.body : palette.edge, 1);
        fill(0, burns === "black" ? 0.92 : 0.85, burns === "black" ? palette.dark : palette.body, 1);
        if (burns === "bright") fill(0, 0.42, palette.core, 0.95);
        for (const { along, side, lean, size, late } of licks) {
          const root = along * length, age = ((ms + late) % LICK_MS) / LICK_MS;
          if (root > reach - 0.1 || noise(root * 1.1 - ms / 420, 20) < burnt * 1.2) continue;
          drawTongue(ctx, { ...place(root + age * 0.3, findSpine(root, ms) + side * width * 0.2), angle: angle + side * lean * (0.6 + age * 0.6), size: width * size * (0.7 + age * 0.5), variant: Math.round(along * 90) + Math.floor(age * 3), alpha: smooth(0, 0.2, age) * smooth(1, 0.5, age) }, burns, palette);
        }
        if (ms < flightMs) drawTongue(ctx, { ...place(reach - width * 3, findSpine(reach, ms)), angle, size: width * 8, variant: Math.floor(ms / 60), alpha: 1 }, burns, palette);
        drawGlow(ctx, isFalling ? goal : start, mix(0.9, 0.5, burnt) * (isFalling ? 2.4 * smooth(flightMs * 0.7, flightMs, ms) : 1), palette.body, 0.45 * (1 - burnt));
      },
    };
  });
};
