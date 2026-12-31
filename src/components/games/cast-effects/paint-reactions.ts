import type { CastMark, CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawShade, smooth } from "./effect-brushes";
import { LIFT } from "./draw-solid";
import { copyToken } from "./paint-doubles";
import { findAnchors, findBodyScale, type Painting, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2;
const FLINCH = { after: 60, lasts: 330, meters: 0.17 };
const SHAKE = { every: 190, meters: 0.075, turns: [1.2, -1.9] };

/// Саму фігуру показ не рухає: її вигляд здригається зверху, а жетон під ним лишається на своєму місці.
export const paintReactions: StepPainter<"react"> = (step, show) => findAnchors(step, show).map((anchor): Painting => {
  if (step.motion === "freeze") return { layer: "top", startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => drawStillness(ctx, anchor, smooth(0, 140, ms) * smooth(step.lasts, step.lasts - 400, ms)) };
  if (step.motion === "vanish") return paintVanish(show, anchor, step.course ?? "up", step.lasts);
  if (step.motion === "lift") return paintLift(show, anchor, step.strength, step.lasts);
  const kick = SHAKE.meters * step.strength * findBodyScale(anchor), away = findWay(show, anchor);
  return step.motion === "flinch" ? paintFlinch(show, anchor, anchor.startsAt, step.strength) : {
    layer: "top", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const beat = Math.floor(ms / SHAKE.every), far = kick * (1 - smooth(0.35, 1, ms % SHAKE.every / SHAKE.every)) * smooth(step.lasts, step.lasts * 0.5, ms), turn = away + SHAKE.turns[beat % 2];
      drawShifted(ctx, show, anchor, { x: Math.cos(turn) * far, y: Math.sin(turn) * far });
    },
  };
});

const BITS = 7;
const CRUMBLES_MS = 700;
const RETURNS_MS = 420;

/// Жетон розсипається шматками від одного краю, його місце лишається темним, а під кінець шматки сходяться назад.
function paintVanish(show: CastShow, anchor: ReturnType<typeof findAnchors>[number], course: "up" | "down", lasts: number): Painting {
  const { x, y, radius } = anchor, drawToken = copyToken(anchor), random = createRandom(Math.round(x * 97 + y * 31)), side = radius * 2.1 / BITS;
  const bits = Array.from({ length: BITS * BITS }, (_, index) => {
    const [across, down] = [index % BITS - (BITS - 1) / 2, Math.floor(index / BITS) - (BITS - 1) / 2], turn = Math.atan2(down, across) + (random() - 0.5) * 1.6;
    return { x: across * side, y: down * side, late: (course === "up" ? 0.5 - down / BITS : 0.5 + down / BITS) * 0.6 + random() * 0.12, far: radius * (0.5 + random() * 1.1), turn, spin: (random() - 0.5) * 3 };
  });
  return {
    layer: "top", startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      const gone = Math.min(ms / CRUMBLES_MS, (lasts - ms) / RETURNS_MS), hidden = smooth(0, 0.1, gone);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#05070a";
      ctx.save();
      ctx.globalAlpha *= 0.6 * hidden;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.03, 0, FULL_TURN);
      ctx.fill();
      ctx.restore();
      for (const bit of bits) {
        const left = smooth(bit.late, bit.late + 0.28, gone);
        if (left >= 1) continue;
        ctx.save();
        ctx.globalAlpha *= hidden * (1 - left);
        ctx.translate(bit.x + Math.cos(bit.turn) * bit.far * left, bit.y + Math.sin(bit.turn) * bit.far * left - left * radius * 0.4);
        ctx.rotate(bit.spin * left);
        ctx.beginPath();
        ctx.rect(-side / 2, -side / 2, side * 1.02, side * 1.02);
        ctx.clip();
        ctx.translate(-bit.x, -bit.y);
        drawToken(ctx, radius, show.presentation.palette);
        ctx.restore();
      }
      ctx.restore();
    },
  };
}

const LIFT_LANDS_MS = 220;

/// Піднятий ближчий до глядача: жетон більшає, а тінь відходить убік і мʼякшає, доки він не впаде назад.
function paintLift(show: CastShow, anchor: ReturnType<typeof findAnchors>[number], meters: number, lasts: number): Painting {
  const { x, y, radius } = anchor, drawToken = copyToken(anchor), most = Math.min(1, meters) * findBodyScale(anchor);
  return {
    layer: "top", startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      const up = most * smooth(0, Math.min(700, lasts * 0.35), ms) * (1 - smooth(lasts - LIFT_LANDS_MS, lasts - 40, ms) ** 2), sway = Math.sin(ms / 420) * 0.06 * up;
      if (up < 0.01) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = "#05070a";
      ctx.globalAlpha *= 0.4;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.03, 0, FULL_TURN);
      ctx.fill();
      ctx.restore();
      drawShade(ctx, { x: x + up * 0.62, y: y + up * 0.52 }, radius * (2.5 + up * 0.9), "#000000", 0.85 - up * 0.3);
      ctx.save();
      ctx.translate(x + sway, y - up * LIFT * 0.6);
      ctx.rotate(sway * 0.8);
      drawToken(ctx, radius * (1 + up * 0.22), show.presentation.palette);
      ctx.restore();
    },
  };
}

/// Удар відкидає вигляд цілі геть від заклинача ривком і повільніше вертає.
export function paintFlinch(show: CastShow, mark: CastMark | (Spot & { radius: number; key: string }), startsAt: number, strength: number): Painting {
  const away = findWay(show, mark), kick = FLINCH.meters * strength * findBodyScale(mark);
  return {
    layer: "top", startsAt: startsAt + FLINCH.after, lasts: FLINCH.lasts,
    paint: (ctx, ms) => {
      const far = kick * smooth(0, 45, ms) * (1 - smooth(90, FLINCH.lasts, ms));
      drawShifted(ctx, show, mark, { x: Math.cos(away) * far, y: Math.sin(away) * far });
    },
  };
}

const findWay = ({ source, towards }: CastShow, spot: Spot) => (source && Math.hypot(spot.x - source.x, spot.y - source.y) > 0.1 ? Math.atan2(spot.y - source.y, spot.x - source.x) : towards);

function drawShifted(ctx: CanvasRenderingContext2D, show: CastShow, mark: Parameters<typeof copyToken>[0], { x, y }: Spot): void {
  if (Math.hypot(x, y) < 0.004) return;
  ctx.save();
  ctx.translate(mark.x + x, mark.y + y);
  copyToken(mark)(ctx, mark.radius, show.presentation.palette);
  ctx.restore();
}

/// Завмерле тіло: барви блякнуть, світло лягає нерухомим косим блиском.
function drawStillness(ctx: CanvasRenderingContext2D, { x, y, radius }: Spot & { radius: number }, alpha: number): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, FULL_TURN);
  ctx.clip();
  ctx.fillStyle = "#5b6470";
  ctx.globalAlpha *= 0.34;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  const sheen = ctx.createLinearGradient(-radius, -radius, radius, radius);
  for (const [stop, color] of [[0, "#ffffff00"], [0.36, "#ffffff00"], [0.44, "#ffffffcc"], [0.5, "#ffffff22"], [0.56, "#ffffff88"], [0.62, "#ffffff00"]] as const) sheen.addColorStop(stop, color);
  ctx.fillStyle = sheen;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
}
