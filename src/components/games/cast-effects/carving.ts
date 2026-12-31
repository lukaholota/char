import { mix } from "./effect-brushes";
import { grey } from "./molded";

export type Ctx = CanvasRenderingContext2D;
export type At = readonly [along: number, aside: number];
/// stir — крок, помах чи звивина, −1…1; open — 0…1: розправлені крила, стиснуті пальці, розтулена паща чи повіки.
export interface BodyPose { stir: number; open: number }
/// span — ширина квадрата, у який вписано постать, у частках її зросту; eyes — де світяться очі; isFurry — чи має шерсть.
export interface BodyShape { span: number; eyes: readonly At[]; isFurry?: boolean; carve: (ctx: Ctx, pose: BodyPose) => void }

export const SIDES = [-1, 1] as const;

/// Опуклість: посередині висока, до країв сходить.
export function carveMound(ctx: Ctx, [x, y]: At, [long, wide]: At, height: number, turn = 0): void {
  const slope = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [stop, share] of [[0, 1], [0.55, 0.88], [0.85, 0.62], [1, 0.36]] as const) slope.addColorStop(stop, grey(height * share));
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(long, wide);
  ctx.fillStyle = slope;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

const TUBE_PROFILE = [[1, 0.42], [0.74, 0.74], [0.42, 1]] as const;

/// Кругла в перерізі кінцівка вздовж плавної лінії, що тоншає до кінчика.
export function carveTube(ctx: Ctx, path: readonly At[], [thick, thin]: At, height: number): void {
  const line = bendPath(path);
  for (const [scale, share] of TUBE_PROFILE) {
    ctx.fillStyle = grey(height * share);
    line.forEach(([x, y], index) => {
      ctx.beginPath();
      ctx.arc(x, y, mix(thick, thin, index / (line.length - 1)) * scale / 2, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

const BENDS = 9;
/// Плавна лінія через усі задані точки.
export function bendPath(path: readonly At[]): At[] {
  const at = (index: number) => path[Math.min(path.length - 1, Math.max(0, index))];
  return path.slice(1).flatMap((_, index) => Array.from({ length: BENDS }, (__, part): At => {
    const share = (part + (index ? 1 : 0)) / (index ? BENDS : BENDS - 1), [before, from, to, after] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    const run = (axis: 0 | 1) => 0.5 * (2 * from[axis] + (to[axis] - before[axis]) * share + (2 * before[axis] - 5 * from[axis] + 4 * to[axis] - after[axis]) * share ** 2 + (3 * from[axis] - before[axis] - 3 * to[axis] + after[axis]) * share ** 3);
    return [run(0), run(1)];
  }));
}

export function carveSpike(ctx: Ctx, [x, y]: At, [tipX, tipY]: At, wide: number, height: number): void {
  const long = Math.hypot(tipX - x, tipY - y) || 1, side = { x: -(tipY - y) / long * wide / 2, y: (tipX - x) / long * wide / 2 };
  ctx.fillStyle = grey(height);
  ctx.beginPath();
  ctx.moveTo(x + side.x, y + side.y);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(x - side.x, y - side.y);
  ctx.fill();
}

/// Темне поверх усього: ніс, зіниці, западини.
export function pressDark(ctx: Ctx, press: () => void): void {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  press();
  ctx.restore();
}

export const mixAt = (from: At, to: At, share: number): At => [mix(from[0], to[0], share), mix(from[1], to[1], share)];
