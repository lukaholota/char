import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import type { BodyPart, FlameMatter } from "@/rules/world3d/spells/effect-steps";
import { drawGlow, findSprite, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { findAnchors, findBodyLayer, findBodyScale, listHotColors, widenThin, type StepPainter } from "./painting";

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

export const paintTongues: StepPainter<"tongues"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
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
