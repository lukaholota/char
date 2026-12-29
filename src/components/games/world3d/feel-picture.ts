import type { Steps } from "@/rules/world3d/movement/steps";

/// Фактуру отримує лише гладка картинка: намальована мапа вже має свою, а барва сама нічого не доводить — вода на ній така сама сіра, як камінь.
/// Перепад яскравості сусідніх точок: у гладких мап він до 0.03, у намальованих від 0.2.
const SMOOTH = [0.15, 0.07] as const;
/// Менші точки тонуть у чорному довкіллі підземель.
const DARK = 0.05;
/// Наскільки шви вздовж однієї осі мають переважати, щоб брунатне було дошками, а не ґрунтом.
const PLANKED = [0.25, 0.45] as const;
/// Між барвами лишається смуга, де картинка чиста: фактура ніколи не міняється на іншу впритул. Дошки червоніші за стежку, але не червоні, як килим.
export const LEAD = { colored: [0.12, 0.24], greener: [0.02, 0.06], redder: [0, 0.06], yellower: [0.1, 0.18], wooden: [0.17, 0.21], grey: [0.12, 0.06] } as const;
/// Довша сторона зменшеної копії, за якою судимо про всю картинку.
export const FEEL_SIDE = 384;
const LAWN_CELL = 4;
/// Судимо за кожною другою точкою рядка й стовпця: повний обхід зупиняв би телефон на чверть секунди.
const STRIDE = 2;

type Tone = readonly [number, number, number];
/// planked — певність, що брунатне тут дошки; isAcross — вони тягнуться згори донизу картинки; findLawn — яскравість луки в цьому місці, 0 — не лука; lawnTone — її середня барва.
export type PictureFeel = { smooth: number; planked: number; isAcross: boolean; findLawn: ((u: number, v: number) => number) | null; lawnTone: Tone | null };

const smoothstep = ([from, to]: readonly [number, number], at: number) => {
  const share = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

export function findStuff([red, green, blue]: readonly [number, number, number]) {
  const most = Math.max(red, green, blue) + 0.02;
  return {
    green: smoothstep(LEAD.colored, (green - blue) / most) * smoothstep(LEAD.greener, (green - red) / most),
    brown: smoothstep(LEAD.colored, (red - blue) / most) * smoothstep(LEAD.redder, (red - green) / most) * smoothstep(LEAD.yellower, (green - blue) / most),
    wood: smoothstep(LEAD.wooden, (red - green) / most) * smoothstep(LEAD.yellower, (green - blue) / most),
    grey: smoothstep(LEAD.grey, (most - 0.02 - Math.min(red, green, blue)) / most),
  };
}

export function* feelPictureSteps(pixels: ArrayLike<number>, width: number, height: number): Steps<PictureFeel> {
  const read = (x: number, y: number) => [0, 1, 2].map((channel) => pixels[(y * width + x) * 4 + channel] / 255) as [number, number, number];
  const tone = (x: number, y: number) => { const at = (y * width + x) * 4; return (pixels[at] + pixels[at + 1] + pixels[at + 2]) / 765; };
  const changes: number[] = [];
  let [along, across] = [0, 0];
  for (let y = 0; y < height - 1; y += STRIDE) {
    for (let x = 0; x < width - 1; x += STRIDE) {
      const own = tone(x, y);
      if (own < DARK) continue;
      const [right, down] = [tone(x + 1, y) - own, tone(x, y + 1) - own];
      changes.push((Math.abs(right) + Math.abs(down)) / (own + 0.02));
      if (findStuff(read(x, y)).wood < 0.5) continue;
      along += down ** 2;
      across += right ** 2;
    }
    yield;
  }
  const smooth = changes.length ? smoothstep(SMOOTH, Float32Array.from(changes).sort()[changes.length >> 1]) : 0;
  return { smooth, planked: smoothstep(PLANKED, Math.abs(along - across) / (along + across || 1)), isAcross: across > along, ...(smooth > 0.5 ? yield* mapLawnSteps(read, width, height) : NO_LAWN) };
}

const NO_LAWN = { findLawn: null, lawnTone: null };

/// Множник, що дає луці відтінок живої трави й лишає її яскравість.
export function matchGrass(lawn: Tone, grass: Tone): Tone {
  const change = grass.map((channel, index) => channel / lawn[index]);
  const bright = lawn.reduce((sum, channel) => sum + channel, 0) / lawn.reduce((sum, channel, index) => sum + channel * change[index], 0);
  return change.map((channel) => channel * bright) as [number, number, number];
}

function* mapLawnSteps(read: (x: number, y: number) => [number, number, number], width: number, height: number): Steps<Pick<PictureFeel, "findLawn" | "lawnTone">> {
  const [columns, rows] = [width, height].map((side) => Math.ceil(side / LAWN_CELL));
  const lawn: number[] = [];
  const sums: [number, number, number] = [0, 0, 0];
  for (let index = 0; index < columns * rows; index += 1) {
    const [left, top] = [(index % columns) * LAWN_CELL, Math.floor(index / columns) * LAWN_CELL];
    const spots = [0, STRIDE].flatMap((down) => [0, STRIDE].map((right) => read(Math.min(width - 1, left + right), Math.min(height - 1, top + down))));
    const middle = [0, 1, 2].map((channel) => spots.reduce((sum, spot) => sum + spot[channel], 0) / spots.length) as [number, number, number];
    const isLawn = findStuff(middle).green > 0.5;
    lawn.push(isLawn ? (middle[0] + middle[1] + middle[2]) / 3 : 0);
    if (isLawn) middle.forEach((value, channel) => (sums[channel] += value));
    if (!left) yield;
  }
  const count = lawn.filter(Boolean).length;
  if (!count) return NO_LAWN;
  const findLawn = (u: number, v: number) => (u >= 0 && v >= 0 && u < 1 && v < 1 ? lawn[Math.floor((v * height) / LAWN_CELL) * columns + Math.floor((u * width) / LAWN_CELL)] : 0);
  return { findLawn, lawnTone: [sums[0] / count, sums[1] / count, sums[2] / count] };
}
