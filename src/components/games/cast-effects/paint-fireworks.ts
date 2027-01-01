import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { LIFT } from "./draw-solid";
import { drawGlow, findSprite, mix, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { easeOut, findAnchors, widenThin, type StepPainter } from "./painting";

const RISES_MS = 450, SPREADS_MS = 1500, SMOKES_MS = 1300;
const STREAKS = 46, TAIL = 5;
const FALLS_METERS = 1.1;
const GOLDEN_TURN = Math.PI * (3 - Math.sqrt(5));

interface Shell { ground: Spot; heart: Spot; bornAt: number; size: number; tint: string; streaks: { angle: number; far: number; pace: number; isPale: boolean }[] }

/// Ракети злітають одна за одною й лопаються над мапою: іскри гаснуть, падаючи, а під ними спалахує земля.
export const paintFireworks: StepPainter<"fireworks"> = (step, show, seed) => findAnchors({ ...step, place: "center" }, show).slice(0, 1).map((anchor) => {
  const random = createRandom(seed), { palette } = show.presentation, tints = [palette.body, palette.edge, mixColors(palette.core, palette.body, 0.4)];
  const shells = Array.from({ length: step.shells }, (_, index): Shell => {
    const turn = index * GOLDEN_TURN + random(), far = index ? step.meters * (0.45 + 0.55 * random()) : 0, ground = { x: anchor.x + Math.cos(turn) * far, y: anchor.y + Math.sin(turn) * far };
    return {
      ground, heart: { x: ground.x + (random() - 0.5) * 0.5, y: ground.y - step.height * LIFT * (0.8 + random() * 0.4) }, bornAt: index * step.gapMs, size: step.size * (0.8 + random() * 0.35), tint: tints[index % tints.length],
      streaks: Array.from({ length: STREAKS }, (_, streak) => ({ angle: streak * GOLDEN_TURN + random() * 0.3, far: Math.sqrt((streak + 0.5) / STREAKS) * (0.78 + random() * 0.36), pace: 0.8 + random() * 0.5, isPale: random() > 0.7 })),
    };
  });
  return { layer: "air", startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => shells.forEach((shell) => drawShell(ctx, shell, ms - shell.bornAt, palette)) };
});

function drawShell(ctx: CanvasRenderingContext2D, shell: Shell, age: number, palette: EffectPalette): void {
  if (age <= 0 || age >= RISES_MS + SPREADS_MS + SMOKES_MS) return;
  if (age < RISES_MS) return drawRocket(ctx, shell, age / RISES_MS, palette);
  const burst = age - RISES_MS, { ground, heart, size, tint } = shell, smoke = smooth(120, 600, burst) * smooth(SPREADS_MS + SMOKES_MS, SPREADS_MS * 0.6, burst);
  drawGlow(ctx, ground, size * 3.4, tint, 0.55 * smooth(900, 60, burst));
  for (let puff = 0; puff < 4; puff++) stampSprite(ctx, findSprite("smoke", puff, ["#26222a", mixColors("#6d6872", tint, 0.25)]), { x: heart.x + Math.cos(puff * 2.1) * size * 0.3 + burst / 6000, y: heart.y + Math.sin(puff * 2.1) * size * 0.25, size: size * (0.7 + burst / 2600), angle: puff + burst / 4000, alpha: 0.26 * smoke });
  drawGlow(ctx, heart, size * mix(1.1, 2.4, easeOut(burst / 160)), palette.core, 0.95 * smooth(260, 0, burst));
  if (burst < SPREADS_MS) drawStreaks(ctx, shell, burst, palette);
}

function drawRocket(ctx: CanvasRenderingContext2D, { ground, heart, bornAt }: Shell, share: number, { core, body }: EffectPalette): void {
  for (let part = 9; part >= 0; part--) {
    const at = share - part * 0.035;
    if (at <= 0) continue;
    const risen = easeOut(at), wobble = Math.sin(at * 14 + bornAt) * 0.05;
    drawGlow(ctx, { x: mix(ground.x, heart.x, risen) + wobble, y: mix(ground.y, heart.y, risen) }, widenThin(ctx, 0.3 - part * 0.02, 5), part ? body : core, 1 - part * 0.09);
  }
}

function drawStreaks(ctx: CanvasRenderingContext2D, { heart, size, tint, streaks }: Shell, burst: number, { core }: EffectPalette): void {
  const findSpot = ({ angle, far, pace }: Shell["streaks"][number], ms: number): Spot => {
    const life = Math.max(0, ms) / SPREADS_MS, reach = (1 - Math.exp(-5.5 * life * pace)) * size * far;
    return { x: heart.x + Math.cos(angle) * reach, y: heart.y + Math.sin(angle) * reach * 0.92 + life ** 2 * FALLS_METERS * pace };
  };
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const base = ctx.globalAlpha;
  for (const streak of streaks) {
    const left = smooth(SPREADS_MS * Math.min(1, 0.72 + streak.pace * 0.22), SPREADS_MS * 0.4, burst), twinkle = burst > SPREADS_MS * 0.45 ? 0.55 + 0.45 * Math.sin(burst / 28 + streak.angle * 7) : 1;
    if (left <= 0) continue;
    ctx.strokeStyle = streak.isPale ? core : tint;
    for (let part = 0; part < TAIL; part++) {
      const from = findSpot(streak, burst - part * 45), to = findSpot(streak, burst - (part + 1) * 45);
      ctx.globalAlpha = base * left * twinkle * (1 - part / TAIL);
      ctx.lineWidth = widenThin(ctx, 0.055 * (1 - part * 0.15), 1.5);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}
