import type { Spot } from "@/rules/cast-show";
import { drawShade, mixColors, stampSprite, type EffectPalette } from "./effect-brushes";
import { carveHand, moldFigure } from "./molded";

/// Мʼяка долоня під тим, що вона тримає чи гоїть: лише тепла форма, ніколи не головний предмет.
export function drawPalm(ctx: CanvasRenderingContext2D, { x, y, angle, size }: Spot & { angle: number; size: number }, { dark, edge, body, core }: EffectPalette, alpha: number): void {
  const hand = moldFigure({ name: "hand", carve: carveHand, colors: [mixColors(edge, dark, 0.7), edge, body, core], heart: 0.72 });
  drawShade(ctx, { x: x + size * 0.06, y: y + size * 0.1 }, size * 1.5, dark, 0.45 * alpha);
  stampSprite(ctx, hand, { x: x - Math.cos(angle) * size * 0.2, y: y - Math.sin(angle) * size * 0.2, size: size * 2, angle, alpha });
}
