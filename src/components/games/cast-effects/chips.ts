import type { Spot } from "@/rules/cast-show";
import type { Chip } from "@/rules/world3d/spells/effect-steps";
import { mixColors, type EffectPalette } from "./effect-brushes";
import { drawShard } from "./shards";

interface Tossed extends Spot { angle: number; size: number; alpha?: number }

/// Дрібна річ у польоті: темний обвід, світле тіло й блік, щоб читалася на будь-якій мапі.
export function drawChip(ctx: CanvasRenderingContext2D, chip: Chip, { x, y, angle, size, alpha = 1 }: Tossed, { core, body, edge, dark }: EffectPalette): void {
  if (chip === "shard") return drawShard(ctx, { x, y, angle, length: size * 1.4, slim: 0.32, alpha }, { light: core, mid: body, shade: edge });
  /// Лезо чарів — скляна скалка: брусок із темним обводом читався олівцем.
  if (chip === "blade") return drawShard(ctx, { x, y, angle, length: size * 1.25, slim: 0.13, alpha: alpha * 0.9 }, { light: core, mid: body, shade: edge });
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  if (chip === "grain") {
    fillStone(ctx, size, { core, body, edge, dark });
    ctx.restore();
    return;
  }
  if (chip === "leaf" || chip === "petal" || chip === "feather") {
    fillBlade(ctx, size * 1.35, BLADE_WIDTHS[chip], angle, { core, body, edge, dark });
    ctx.restore();
    return;
  }
  const trace = CHIP_SHAPES[chip];
  for (const [color, scale] of [[dark, 1.25], [edge, 1], [body, 0.84]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    trace(ctx, size * scale);
    ctx.fill();
  }
  ctx.strokeStyle = core;
  ctx.lineWidth = size * 0.08;
  ctx.beginPath();
  ctx.moveTo(-size * 0.4, 0);
  ctx.lineTo(size * 0.5, 0);
  ctx.stroke();
  ctx.restore();
}

/// Камінець має темний бік і один освітлений злам.
function fillStone(ctx: CanvasRenderingContext2D, size: number, { body, edge, dark }: EffectPalette): void {
  const faces: [string, number, readonly (readonly [number, number])[]][] = [[dark, 1.15, STONE], [edge, 1, STONE], [body, 1, STONE_LIT_FACE]];
  for (const [color, scale, face] of faces) {
    ctx.fillStyle = color;
    ctx.beginPath();
    face.forEach(([along, across]) => ctx.lineTo(along * size * scale, across * size * scale));
    ctx.fill();
  }
}

const STONE = [[-0.58, 0.02], [-0.3, -0.3], [0.2, -0.34], [0.55, -0.06], [0.3, 0.27], [-0.22, 0.3]] as const;
const STONE_LIT_FACE = [[-0.5, 0], [-0.28, -0.26], [0.17, -0.3], [0.05, -0.02]] as const;

const BLADE_WIDTHS = { leaf: 0.5, petal: 0.72, feather: 0.26 } as const;
/// Пелюстка тонка: перевертається в польоті, один бік світліший за інший, під нею мʼяка тінь. Білі крапки з темним обводом читалися конфеті.
function fillBlade(ctx: CanvasRenderingContext2D, size: number, wide: number, angle: number, { body, edge, dark }: EffectPalette): void {
  const flip = Math.cos(angle * 1.7), open = wide * (0.25 + 0.75 * Math.abs(flip)), curl = size * 0.22 * Math.sin(angle * 1.3), alpha = ctx.globalAlpha;
  const fillHalf = (side: number, color: string, scale = 1) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size * 0.6 * scale, 0);
    ctx.quadraticCurveTo(-size * 0.1, side * size * open * scale + curl, size * 0.7 * scale, curl);
    ctx.quadraticCurveTo(0, curl * 0.7, -size * 0.6 * scale, 0);
    ctx.fill();
  };
  ctx.globalAlpha = alpha * 0.28;
  fillHalf(1, dark, 1.3);
  fillHalf(-1, dark, 1.3);
  ctx.globalAlpha = alpha;
  fillHalf(1, mixColors(edge, dark, 0.18));
  fillHalf(-1, mixColors(edge, body, flip > 0 ? 0.85 : 0.45));
}

const CHIP_SHAPES: Record<Exclude<Chip, "shard" | "blade" | "grain" | "leaf" | "petal" | "feather">, (ctx: CanvasRenderingContext2D, size: number) => void> = {
  card: (ctx, size) => {
    ctx.moveTo(-size * 0.5, -size * 0.28);
    ctx.quadraticCurveTo(-size * 0.05, -size * 0.46, size * 0.5, -size * 0.26);
    ctx.lineTo(size * 0.42, size * 0.2);
    ctx.quadraticCurveTo(size * 0.34, size * 0.36, size * 0.16, size * 0.33);
    ctx.quadraticCurveTo(-size * 0.1, size * 0.18, -size * 0.44, size * 0.34);
    ctx.closePath();
  },
  coin: (ctx, size) => ctx.ellipse(0, 0, size * 0.45, size * 0.38, 0, 0, Math.PI * 2),
};

export function drawLeaf(ctx: CanvasRenderingContext2D, { x, y, angle }: Spot & { angle: number }, size: number, { body, edge, dark }: EffectPalette, alpha: number): void {
  if (size <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  for (const [color, scale] of [[dark, 1.2], [edge, 1], [body, 0.6]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size * 0.2 * scale, 0);
    ctx.quadraticCurveTo(size * 0.45, -size * 0.55 * scale, size * scale, 0);
    ctx.quadraticCurveTo(size * 0.45, size * 0.55 * scale, -size * 0.2 * scale, 0);
    ctx.fill();
  }
  ctx.restore();
}
