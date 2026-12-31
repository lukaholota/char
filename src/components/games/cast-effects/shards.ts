import type { Spot } from "@/rules/cast-show";
import type { CrystalMatter } from "@/rules/world3d/spells/effect-steps";
import { mixColors, type EffectPalette } from "./effect-brushes";

export interface ShardColors { light: string; mid: string; shade: string }
export interface Shard extends Spot { angle: number; length: number; slim: number; alpha: number }

export const SHARD_PALETTES: Record<CrystalMatter, (palette: EffectPalette) => ShardColors> = {
  ice: ({ core, body, edge }) => ({ light: core, mid: body, shade: edge }),
  stone: ({ dark }) => ({ light: "#c4b8a6", mid: "#857a6d", shade: mixColors(dark, "#3a332d", 0.6) }),
  molten: ({ core, body }) => ({ light: core, mid: body, shade: "#7a2408" }),
};

/// Скалка вістрям уперед: дві грані, освітлена й тіньова, та тінь на землі.
export function drawShard(ctx: CanvasRenderingContext2D, { x, y, angle, length, slim, alpha }: Shard, { light, mid, shade }: ShardColors): void {
  if (length <= 0 || alpha <= 0.01) return;
  const half = length * slim, isLitAbove = Math.cos(angle) + Math.sin(angle) * 0.4 > 0;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  const fillFace = (color: string, corners: readonly (readonly [number, number])[]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    corners.forEach(([along, across]) => ctx.lineTo(along * length, across * half));
    ctx.fill();
  };
  ctx.save();
  ctx.globalAlpha *= 0.32;
  ctx.translate(length * 0.05, length * 0.1);
  fillFace("#000000", [[-0.4, 0], [-0.1, -1], [0.6, 0], [-0.1, 1]]);
  ctx.restore();
  fillFace(isLitAbove ? mid : shade, [[-0.4, 0], [-0.1, -1], [0.6, 0]]);
  fillFace(isLitAbove ? shade : mid, [[-0.4, 0], [-0.1, 1], [0.6, 0]]);
  fillFace(light, [[-0.36, 0], [-0.06, isLitAbove ? -0.5 : 0.5], [0.58, 0]]);
  ctx.restore();
}
