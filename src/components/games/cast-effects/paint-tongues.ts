import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import type { BodyPart, FlameMatter } from "@/rules/world3d/spells/effect-steps";
import { drawGlow, findSprite, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { findAnchors, findBodyLayer, findBodyScale, listHotColors, widenThin, type Painting, type StepOf, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2, GOLDEN_TURN = Math.PI * (3 - Math.sqrt(5));
const TONGUE_MS = 620;

export interface Tongue extends Spot { angle: number; size: number; variant: number; alpha: number }

/// Один язик від кореня до вістря. Чорне полумʼя непрозоре, світиться лише його рваний край.
export function drawTongue(ctx: CanvasRenderingContext2D, { x, y, angle, size, variant, alpha }: Tongue, burns: FlameMatter, palette: EffectPalette): void {
  const at = { x: x + Math.cos(angle) * size * 0.38, y: y + Math.sin(angle) * size * 0.38, angle, stretch: 0.62 }, isBlack = burns === "black";
  stampSprite(ctx, findSprite("tongue", variant, isBlack ? [palette.body, palette.body] : [palette.edge, palette.body]), { ...at, size: size * 1.2, alpha: alpha * (isBlack ? 0.75 : 0.5), isGlow: true });
  stampSprite(ctx, findSprite("tongue", variant, isBlack ? [palette.body, palette.dark, palette.dark, "#000000"] : listHotColors(palette)), { ...at, size, alpha });
}

/// Де на пласкій фігурі горить частина тіла: обличчя посередині лишається чистим.
const RIMS: Record<BodyPart, number> = { body: 0.9, feet: 1.08, shoulders: 0.86, head: 0.5 };
/// Полумʼя на мапі здіймається до верхнього краю, тож язики водночас ідуть від тіла й угору.
const RISES = 0.8;
const WHOLE_LEAST = 22;

const ROW_LEAST = 34;
const ROW_SMOKES_MS = 1000;
/// Вогняна стіна згори: пасмо язиків уздовж лінії чи кільця, що під кінець гасне в дим.
const paintRow = (step: StepOf<"tongues">, row: NonNullable<StepOf<"tongues">["row"]>, show: CastShow, seed: number): Painting[] => findAnchors({ ...step, place: "center" }, show).slice(0, 1).map((anchor) => {
  const random = createRandom(seed), { palette } = show.presentation, wall = show.field?.shape === "line" ? show.field : null, { centre } = wall ?? { centre: anchor }, along = wall?.angle ?? show.towards + Math.PI / 2, meters = row.shape === "ring" ? show.field?.meters ?? row.meters : wall?.meters ?? row.meters, burnsMs = step.lasts - ROW_SMOKES_MS;
  const count = Math.max(ROW_LEAST, step.amount), roots = Array.from({ length: count }, (_, index) => {
    const share = (index + random()) / count, aside = (random() - 0.5) * 2 * step.spread, turn = share * FULL_TURN;
    const spot = row.shape === "ring" ? { x: centre.x + Math.cos(turn) * (meters + aside), y: centre.y + Math.sin(turn) * (meters + aside) } : { x: centre.x + Math.cos(along) * meters * (share - 0.5) - Math.sin(along) * aside, y: centre.y + Math.sin(along) * meters * (share - 0.5) + Math.cos(along) * aside };
    return { ...spot, size: step.size * (0.34 + random() * 0.3), beat: random(), pace: 0.8 + random() * 0.5, variant: index };
  }).sort((one, other) => one.y - other.y);
  return {
    layer: "air", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const burns = smooth(0, 260, ms) * smooth(burnsMs, burnsMs - 400, ms), smokes = smooth(burnsMs - 500, burnsMs, ms) * smooth(step.lasts, burnsMs, ms);
      for (const { x, y, size, beat, pace, variant } of roots) {
        const life = ms / TONGUE_MS * pace + beat, share = life % 1;
        if (burns) {
          drawGlow(ctx, { x, y }, size * 1.7, palette.edge, 0.3 * burns);
          drawTongue(ctx, { x, y: y - size * 0.3 * share, angle: -Math.PI / 2 + Math.sin(ms / 160 + beat * 9) * 0.35, size: widenThin(ctx, size, 13) * (0.55 + 0.6 * Math.sin(Math.PI * share)), variant: variant + Math.floor(life), alpha: burns * smooth(0, 0.2, share) * smooth(1, 0.6, share) }, step.burns, palette);
        }
        if (smokes && variant % 2) stampSprite(ctx, findSprite("smoke", variant, ["#1c1a1a", "#5a5452"]), { x, y: y - size * (1 - smokes) * 0.8, size: size * (1.2 + beat), angle: beat * FULL_TURN, alpha: 0.4 * smokes });
      }
    },
  };
});

export const paintTongues: StepPainter<"tongues"> = (step, show, seed) => step.row ? paintRow(step, step.row, show, seed) : findAnchors(step, show).map((anchor) => {
  const random = createRandom(seed + anchor.index * 31), { palette } = show.presentation, isBody = step.place === "targets" || step.place === "source", scale = step.place === "center" ? 1 : findBodyScale(anchor), lives = Math.min(TONGUE_MS, step.lasts);
  /// Живий вогонь охоплює все тіло від ступень, решта лиже лише край.
  const isWhole = isBody && step.burns === "bright" && (step.on ?? "body") === "body";
  const amount = isWhole ? Math.max(step.amount, WHOLE_LEAST) : step.amount;
  const tongues = Array.from({ length: amount }, (_, index) => {
    const isShoulder = isBody && step.on === "shoulders", turn = isShoulder ? show.towards + (index % 2 ? 1 : -1) * Math.PI / 2 + random() * 0.6 - 0.3 : index * GOLDEN_TURN + random() * 0.5;
    const far = isBody ? anchor.radius * (isWhole ? 0.66 + random() * 0.44 : RIMS[step.on ?? "body"]) : step.spread * scale * (0.5 + random() * 0.5), lean = isBody ? 1 : 0.35;
    return { x: anchor.x + Math.cos(turn) * far, y: anchor.y + Math.sin(turn) * far, angle: Math.atan2(Math.sin(turn) * lean - RISES, Math.cos(turn) * lean), size: step.size * scale * (0.75 + random() * 0.5) * (isBody ? 1.2 : 1.6), bornAt: index / amount * (step.lasts - lives), variant: index, sway: random() * FULL_TURN };
  });
  return {
    layer: isBody && step.on === "feet" ? "ground" : findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      if (step.burns === "bright") drawGlow(ctx, anchor, (step.size + step.spread) * scale * 3, palette.edge, 0.4 * smooth(0, 120, ms) * smooth(step.lasts, step.lasts - 250, ms));
      for (const { bornAt, size, sway, variant, ...root } of tongues) {
        const share = (ms - bornAt) / lives;
        if (share <= 0 || share >= 1) continue;
        const grown = 0.45 + 0.65 * Math.sin(Math.PI * Math.min(1, share * 1.15) ** 0.7);
        drawTongue(ctx, { x: root.x, y: root.y - size * 0.25 * share, angle: root.angle + Math.sin(ms / 85 + sway) * 0.2, size: widenThin(ctx, size, 13) * grown, variant: variant + Math.floor(share * 4), alpha: smooth(0, 0.14, share) * smooth(1, 0.55, share) }, step.burns, palette);
      }
    },
  };
});
