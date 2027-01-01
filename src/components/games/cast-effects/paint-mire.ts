import { scatterField } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { buildBolt, drawShade, findSprite, mix, mixColors, smooth, stampSprite, tracePath } from "./effect-brushes";
import type { LiquidDrawer, Pour } from "./paint-liquids";
import { easeOut, findStepField, widenThin } from "./painting";

const CRACKS = 9, CRACKS_MS = 700;
const MUDS = 30, BUBBLES = 20, SHINES = 24;

/// Камінь розмокає: спершу по ньому біжать тріщини, з них проступають темні плями, зливаються в грузьку твань і ліниво пухкають.
export function planMire({ show, step, anchor, seed, matter }: Pour): LiquidDrawer {
  const random = createRandom(seed), field = findStepField(show.field ? null : step.size, anchor, show, false), wide = Math.sqrt(field.meters * (field.shape === "circle" ? field.meters * 3 : field.meters));
  const cracks = scatterField(field, CRACKS, random, 0.3).map((spot, index) => {
    const turn = random() * Math.PI * 2, long = wide * (0.16 + random() * 0.14);
    return buildBolt(spot, { x: spot.x + Math.cos(turn) * long, y: spot.y + Math.sin(turn) * long }, seed + index, 0.22, 4);
  });
  const muds = scatterField(field, MUDS, random, 0.45).map((spot) => ({ spot, size: wide * (0.3 + random() * 0.16), turn: random() * 6.28, late: random() * 0.45 }));
  const shines = scatterField(field, SHINES, random, 0.9).map((spot) => ({ spot, size: wide * (0.05 + random() * 0.09), turn: random() * 0.7 - 0.35, pace: random() * 6.28 }));
  const bubbles = scatterField(field, BUBBLES, random, 0.9).map((spot) => ({ spot, late: random(), size: 0.2 + random() * 0.26 }));
  return (ctx, ms) => {
    const { palette } = matter(1, 1), wet = mixColors(palette.edge, palette.dark, 0.45), dries = smooth(step.lasts, step.lasts * 0.78, ms), soaked = easeOut(Math.max(0, ms - CRACKS_MS * 0.5) / step.opensMs);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = palette.dark;
    ctx.lineWidth = widenThin(ctx, 0.06, 1.4);
    ctx.globalAlpha *= dries * smooth(0, 120, ms) * 0.9;
    for (const crack of cracks) {
      ctx.beginPath();
      tracePath(ctx, crack.slice(0, Math.max(2, Math.ceil(crack.length * easeOut(ms / CRACKS_MS)))));
      ctx.stroke();
    }
    ctx.restore();
    for (const [index, { spot, size, turn, late }] of muds.entries()) {
      const grown = smooth(late, late + 0.55, soaked);
      stampSprite(ctx, findSprite("blot", index, [palette.dark, palette.dark]), { ...spot, size: size * mix(0.35, 1.12, grown), angle: turn, alpha: 0.9 * grown * dries });
    }
    for (const [index, { spot, size, turn, late }] of muds.entries()) {
      const grown = smooth(late + 0.1, late + 0.65, soaked);
      stampSprite(ctx, findSprite("blot", index + 1, [wet, wet]), { ...spot, size: size * mix(0.3, 0.94, grown), angle: turn, alpha: 0.8 * grown * dries });
    }
    for (const { spot, size, turn, pace } of shines) {
      const glint = 0.5 + 0.5 * Math.sin(ms / 900 + pace);
      stampSprite(ctx, findSprite("mist", 1, [palette.core, palette.body]), { x: spot.x + Math.sin(ms / 1300 + pace) * 0.08, y: spot.y, size, stretch: 0.16, angle: turn, alpha: (0.35 + 0.5 * glint) * smooth(0.6, 1, soaked) * dries });
    }
    for (const { spot, late, size } of bubbles) {
      const life = (ms / 1900 + late) % 1, swells = smooth(0, 0.6, life), bursts = smooth(0.6, 1, life), shown = smooth(0.6, 1, soaked) * dries;
      if (shown <= 0.01) continue;
      if (!bursts) {
        drawShade(ctx, spot, size * 1.5 * swells, palette.dark, 0.7 * shown);
        stampSprite(ctx, findSprite("mist", 3, [palette.core, palette.body]), { x: spot.x - size * 0.16, y: spot.y - size * 0.16, size: size * 0.55 * swells, alpha: 0.7 * shown });
      }
      stampSprite(ctx, findSprite("ring", 2, [palette.body, wet]), { ...spot, size: size * (bursts ? mix(1.1, 2.7, bursts) : swells * 1.1), alpha: shown * (bursts ? 0.75 * (1 - bursts) : 0.6) });
    }
  };
}
