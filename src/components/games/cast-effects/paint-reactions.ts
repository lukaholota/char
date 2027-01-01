import type { CastMark, CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawShade, findSprite, mix, mixColors, smooth, stampSprite } from "./effect-brushes";
import { LIFT } from "./draw-solid";
import { copyToken } from "./paint-doubles";
import { byDistance, findAnchors, findBodyScale, listMarks, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

type ReactStep = StepOf<"react">;

const FULL_TURN = Math.PI * 2;
const FLINCH = { after: 60, lasts: 330, meters: 0.17 };
const SHAKE = { every: 190, meters: 0.075, turns: [1.2, -1.9] };

/// Саму фігуру показ не рухає: її вигляд здригається зверху, а жетон під ним лишається на своєму місці.
export const paintReactions: StepPainter<"react"> = (step, show) => findAnchors(step, show).map((anchor) => REACTIONS[step.motion](step, show, anchor));

const REACTIONS: Record<ReactStep["motion"], (step: ReactStep, show: CastShow, anchor: Anchor) => Painting> = {
  freeze: ({ lasts }, _show, anchor) => ({ layer: "top", startsAt: anchor.startsAt, lasts, paint: (ctx, ms) => drawStillness(ctx, anchor, smooth(0, 140, ms) * smooth(lasts, lasts - 400, ms)) }),
  vanish: ({ course, lasts }, show, anchor) => paintVanish(show, anchor, course ?? "up", lasts),
  lift: ({ strength, lasts }, show, anchor) => paintLift(show, anchor, strength, lasts),
  sink: ({ strength, lasts }, show, anchor) => paintSink(show, anchor, strength, lasts),
  flinch: ({ strength }, show, anchor) => paintFlinch(show, anchor, anchor.startsAt, strength),
  shake: paintShake, bend: paintCringe, brawl: paintBrawl,
  cover: paintCringe, glance: ({ strength }, show, anchor) => paintFlinch(show, anchor, anchor.startsAt, strength), shove: ({ strength }, show, anchor) => paintFlinch(show, anchor, anchor.startsAt, strength * 2), swipe: paintBrawl,
};

const CRINGE = { every: 760, meters: 0.1, tilt: 0.2, shrink: 0.07 };
/// Згинається від болю: корчиться хвилями, щоразу менша й перехилена на інший бік.
function paintCringe({ strength, lasts }: ReactStep, show: CastShow, anchor: Anchor): Painting {
  const drawToken = copyToken(anchor), scale = findBodyScale(anchor);
  return {
    layer: "top", startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      const wave = (ms % CRINGE.every) / CRINGE.every, pain = smooth(0, 0.18, wave) * smooth(1, 0.4, wave) * strength * smooth(lasts, lasts - 300, ms), side = Math.floor(ms / CRINGE.every) % 2 ? 1 : -1;
      if (pain < 0.01) return;
      ctx.save();
      ctx.translate(anchor.x + Math.sin(ms / 23) * 0.015 * pain * scale, anchor.y + CRINGE.meters * pain * scale);
      ctx.rotate(side * CRINGE.tilt * pain);
      ctx.scale(1 - CRINGE.shrink * pain * 0.4, 1 - CRINGE.shrink * pain);
      drawToken(ctx, anchor.radius, show.presentation.palette);
      ctx.restore();
    },
  };
}

const BRAWL = { every: 620, meters: 0.32 };
/// Кидається на найближчого з інших уражених; самому битися нема з ким.
function paintBrawl({ strength, lasts }: ReactStep, show: CastShow, anchor: Anchor): Painting {
  const [rival] = listMarks(show).filter(({ key }) => key !== anchor.key).sort(byDistance(anchor)), away = rival ? Math.atan2(rival.y - anchor.y, rival.x - anchor.x) : 0, every = Math.min(BRAWL.every, lasts), late = anchor.index % 2 && lasts > every ? every / 2 : 0;
  return {
    layer: "top", startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      const swing = Math.floor((ms - late) / every), wave = (ms - late) % every / every;
      if (!rival || ms < late || (swing + 1) * every + late > lasts) return;
      const far = (smooth(0.12, 0.3, wave) * smooth(0.8, 0.36, wave) * 1.25 - smooth(0, 0.1, wave) * smooth(0.22, 0.12, wave) * 0.3) * BRAWL.meters * strength * findBodyScale(anchor), turn = away + (swing % 2 ? 0.3 : -0.3);
      drawShifted(ctx, show, anchor, { x: Math.cos(turn) * far, y: Math.sin(turn) * far });
    },
  };
}

function paintShake({ strength, lasts }: ReactStep, show: CastShow, anchor: Anchor): Painting {
  const kick = SHAKE.meters * strength * findBodyScale(anchor), away = findWay(show, anchor);
  return {
    layer: "top", startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      const beat = Math.floor(ms / SHAKE.every), far = kick * (1 - smooth(0.35, 1, ms % SHAKE.every / SHAKE.every)) * smooth(lasts, lasts * 0.5, ms), turn = away + SHAKE.turns[beat % 2];
      drawShifted(ctx, show, anchor, { x: Math.cos(turn) * far, y: Math.sin(turn) * far });
    },
  };
}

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

const SINKS_MS = 900;
/// Затягнутий у воду чи багно: жетон меншає й темніє, край поринає в речовину, а під кінець фігура виринає.
function paintSink(show: CastShow, anchor: Anchor, meters: number, lasts: number): Painting {
  const { x, y, radius } = anchor, drawToken = copyToken(anchor), { palette } = show.presentation, most = Math.min(1, meters * 1.6);
  return {
    layer: "top", startsAt: anchor.startsAt, lasts,
    paint: (ctx, ms) => {
      const down = most * smooth(0, SINKS_MS, ms) * smooth(lasts, lasts - SINKS_MS * 0.7, ms), sway = Math.sin(ms / 380) * 0.05 * down;
      if (down < 0.01) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.04, 0, FULL_TURN);
      ctx.fillStyle = mixColors(palette.dark, palette.edge, 0.3);
      ctx.globalAlpha *= smooth(0, 0.2, down);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.translate(sway, down * radius * 0.12);
      ctx.rotate(sway);
      drawToken(ctx, radius * (1 - down * 0.24), palette);
      ctx.restore();
      drawShade(ctx, { x: 0, y: radius * 0.75 }, radius * 2.1, palette.dark, 0.75 * down);
      for (let ripple = 0; ripple < 3; ripple++) {
        const life = (ms / 1500 + ripple / 3) % 1;
        stampSprite(ctx, findSprite("ring", ripple, [palette.edge, palette.body]), { x: 0, y: 0, size: radius * mix(1.9, 3.1, life), angle: ripple * 2, alpha: 0.5 * down * Math.sin(Math.PI * life) });
      }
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
