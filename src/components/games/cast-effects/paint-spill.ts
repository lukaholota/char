import { createRandom } from "@/rules/map-effects";
import type { CastShow, ShownToken } from "@/rules/cast-show";
import type { EffectRecipe, EffectStep } from "@/rules/world3d/spells/effect-steps";
import { drawGlow, drawShade, findSprite, mix, smooth, stampSprite } from "./effect-brushes";
import { easeOut, fadeInOut, listHotColors, type Painting } from "./painting";

const BODY_RECIPES: readonly EffectRecipe[] = ["curse", "boon", "voice", "touch", "body", "aura", "interrupt"];
const GROUND_KINDS: readonly EffectStep["kind"][] = ["crack", "crystals", "surface", "strands", "growth", "tongues"];
/// Вужче поле лишається під фігурою й з висоти мапи не читається.
const WIDE_METERS = 1.3;
const reachesGround = (step: EffectStep) => GROUND_KINDS.includes(step.kind) || ((step.kind === "cloud" || (step.kind === "wash" && step.look !== "light")) && (step.meters ?? WIDE_METERS) >= WIDE_METERS);

const SPILL_MS = 2400;
const PUFFS = 11;

/// Чари, що живуть на тілі, згори ховає сама фігура. Їхня сила витікає з-під неї на землю: прокляття стягується до жертви, а добро розходиться навсібіч.
export function spillFromBodies(show: CastShow): Painting[] {
  const { recipe, steps } = show.presentation;
  if (show.field || !BODY_RECIPES.includes(recipe) || steps.some(reachesGround)) return [];
  const bodies = show.marks.length ? show.marks.filter(({ outcome }) => outcome !== "miss") : show.source ? [{ ...show.source, impactAt: show.schedule.impact }] : [];
  return bodies.map((body, index): Painting => ({ layer: "ground", startsAt: body.impactAt, lasts: SPILL_MS, paint: spillMist(show, body, show.seed * 71 + index) }));
}

function spillMist({ presentation: { palette, recipe } }: CastShow, body: ShownToken, seed: number): Painting["paint"] {
  const random = createRandom(seed), isPulledIn = recipe === "curse", colors = isPulledIn ? [palette.dark, palette.edge, palette.body] : listHotColors(palette);
  const puffs = Array.from({ length: PUFFS }, (_, index) => ({ angle: (index + random() * 0.8) / PUFFS * Math.PI * 2, far: body.radius * (1.75 + random() * 0.95), size: body.radius * (1.5 + random() * 1.1), late: random() * 420, turn: 0.5 + random() * 0.7 }));
  return (ctx, ms) => {
    const pulse = smooth(0, 140, ms) * mix(1, 0.45, smooth(140, 620, ms)) * smooth(SPILL_MS, SPILL_MS * 0.6, ms);
    drawShade(ctx, body, body.radius * 4.4, palette.dark, 0.5 * fadeInOut(ms, SPILL_MS, 260, 900));
    drawGlow(ctx, body, body.radius * 6, palette.edge, 0.75 * pulse);
    drawGlow(ctx, body, body.radius * 3.8, palette.body, 0.7 * pulse);
    for (const [index, { angle, far, size, late, turn }] of puffs.entries()) {
      const lasts = SPILL_MS - late, share = (ms - late) / lasts;
      if (share <= 0 || share >= 1) continue;
      const moved = easeOut(share), reach = isPulledIn ? mix(far * 1.35, body.radius * 0.8, moved) : mix(body.radius * 0.7, far, moved), at = angle + turn * moved;
      stampSprite(ctx, findSprite("mist", index, colors), { x: body.x + Math.cos(at) * reach, y: body.y + Math.sin(at) * reach, size: size * (isPulledIn ? 1.25 - share * 0.4 : 0.7 + share * 0.7), angle: at + index, alpha: (isPulledIn ? 0.7 : 0.3) * fadeInOut(ms - late, lasts, 240, lasts * 0.42) });
    }
  };
}
