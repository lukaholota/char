import { createRandom, type EffectGround } from "@/rules/map-effects";
import type { LastingEffect } from "@/rules/lasting-effects";
import { mix, mixColors, smooth } from "../cast-effects/effect-brushes";
import { pickByLevel, type PreparedEffect } from "./effect-look";

const TILE = 256;
const MARK_TEXELS = 13;
const UP = -Math.PI / 2;
/// Жар — цілі числа: на дробових прохід у рази дорожчий.
const FULL_HEAT = 1024;
const NEVER_LIGHTS = 30_000;

/// Один вогонь — одне поле жару, повернене так, що полумʼя в ньому завжди йде вгору рядками.
export type FireField = {
  left: number;
  top: number;
  width: number;
  height: number;
  turn: number;
  columns: number;
  rows: number;
  /// Скільки сплеску треба кожній точці, щоб зайнятися.
  threshold: Int16Array;
  /// Перша й остання точка кожного рядка, де є чому горіти.
  spans: Int16Array;
  heat: Int32Array;
  cooling: number;
  ramp: Uint32Array;
  pace: number;
  shift: number;
};

let tiles: { spots: Uint8Array; streaks: Uint8Array } | null = null;

/// Безшовний шум; cellsAcross і cellsAlong — скільки плям вміщає плитка.
function buildTile(seed: number, cellsAcross: number, cellsAlong: number): Uint8Array {
  const random = createRandom(seed);
  const octaves = [1, 2, 4].map((scale) => ({ wide: cellsAcross * scale, tall: cellsAlong * scale, weight: 1 / scale ** 1.1, lattice: Float32Array.from({ length: cellsAcross * cellsAlong * scale * scale }, random) }));
  const total = octaves.reduce((sum, { weight }) => sum + weight, 0);
  const read = ({ wide, tall, lattice }: (typeof octaves)[number], x: number, y: number) => {
    const [column, row] = [Math.floor(x * wide), Math.floor(y * tall)];
    const at = (right: number, down: number) => lattice[((row + down) % tall) * wide + ((column + right) % wide)];
    const [shareX, shareY] = [smooth(0, 1, x * wide - column), smooth(0, 1, y * tall - row)];
    return mix(mix(at(0, 0), at(1, 0), shareX), mix(at(0, 1), at(1, 1), shareX), shareY);
  };
  return Uint8Array.from({ length: TILE * TILE }, (_, index) => {
    const [x, y] = [(index % TILE) / TILE, Math.floor(index / TILE) / TILE];
    const value = octaves.reduce((sum, octave) => sum + read(octave, x, y) * octave.weight, 0) / total;
    return smooth(0.22, 0.78, value) * 255;
  });
}

const findTiles = () => (tiles ??= { spots: buildTile(11, 40, 40), streaks: buildTile(23, 56, 24) });

const packColor = (hex: string, alpha: number) => ((Math.round(alpha * 255) << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)) >>> 0;

function buildRamp(colors: readonly string[]): Uint32Array {
  return Uint32Array.from({ length: 256 }, (_, step) => {
    const place = (step / 255) ** 1.35 * (colors.length - 1);
    const low = Math.min(colors.length - 2, Math.floor(place));
    return packColor(mixColors(colors[low], colors[low + 1], place - low), smooth(0.02, 0.24, step / 255));
  });
}

export function measureFlames({ marks }: EffectGround, effect: LastingEffect) {
  const size = marks.reduce((sum, mark) => sum + mark.size, 0) / marks.length;
  const isWindy = effect.heading !== null;
  const direction = effect.heading === null ? UP : (effect.heading * Math.PI) / 180;
  return { size, direction, height: size * pickByLevel(effect.power, [1.1, 1.6, 2.2, 2.7, 3.2]) * (isWindy ? 1.25 : 1) };
}

export function buildFireField({ ground, effect, flameColors, seed }: PreparedEffect, mostTexels: number): FireField {
  const { size, direction, height } = measureFlames(ground, effect);
  const turn = direction - UP;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const reach = size * (ground.isStrip ? 0.8 : 1.15);
  const spots = ground.marks.map(({ x, y }) => ({ x: x * cos + y * sin, y: y * cos - x * sin }));
  const [xs, ys] = [spots.map(({ x }) => x), spots.map(({ y }) => y)];
  const [left, top] = [Math.min(...xs) - reach - height * 0.6, Math.min(...ys) - reach - height * 1.9];
  const [width, tall] = [Math.max(...xs) + reach + height * 0.6 - left, Math.max(...ys) + reach + size * 0.2 - top];
  const texel = Math.max(size / MARK_TEXELS, Math.sqrt((width * tall) / mostTexels));
  const [columns, rows] = [Math.ceil(width / texel), Math.ceil(tall / texel)];
  const bed = new Float32Array(columns * rows);
  for (const spot of spots) {
    const [middleX, middleY, wide] = [(spot.x - left) / texel, (spot.y - top) / texel, reach / texel];
    for (let row = Math.max(0, Math.floor(middleY - wide)); row < Math.min(rows, middleY + wide); row += 1) {
      for (let column = Math.max(0, Math.floor(middleX - wide)); column < Math.min(columns, middleX + wide); column += 1) {
        const index = row * columns + column;
        bed[index] = Math.max(bed[index], smooth(1, 0.35, Math.hypot(column - middleX, row - middleY) / wide));
      }
    }
  }
  const spans = new Int16Array(rows * 2);
  for (let row = 0; row < rows; row += 1) {
    const line = bed.subarray(row * columns, (row + 1) * columns);
    const first = line.findIndex((fuel) => fuel > 0);
    spans.set(first < 0 ? [columns, 0] : [first, line.findLastIndex((fuel) => fuel > 0)], row * 2);
  }
  const calm = ground.isStrip ? 1.12 : 1.18 + (height / size) * 0.06;
  return {
    left, top, width: columns * texel, height: rows * texel, turn, columns, rows, spans,
    threshold: Int16Array.from(bed, (fuel) => (fuel === 0 ? NEVER_LIGHTS : (calm + (1 - fuel) * 1.3) * FULL_HEAT)),
    heat: new Int32Array(columns * (rows + 1)),
    cooling: (texel / height) * FULL_HEAT,
    ramp: buildRamp(flameColors),
    pace: pickByLevel(effect.speed, [0.4, 0.65, 1, 1.4, 1.9]),
    shift: seed * 97,
  };
}

/// Знизу догори: осередки спалахують і гаснуть на місці, а жар від них підіймається, хилиться, холоне й рветься.
export function burnFireField({ threshold, spans, heat, columns, rows, cooling, ramp, pace, shift }: FireField, ms: number, pixels: Uint32Array) {
  const { spots, streaks } = findTiles();
  const time = (ms / 1000) * pace;
  const [sink, climb, rise] = [Math.round(time * 7), Math.round(time * 5.3), Math.round(time * 50)];
  const [leastCooling, streakCooling] = [Math.round(cooling * 128), Math.round(cooling * 2.6)];
  heat.fill(0);
  pixels.fill(0);
  let [hotFrom, hotTo] = [columns, 0];
  for (let row = rows - 1; row >= 0; row -= 1) {
    const from = Math.max(1, Math.min(spans[row * 2], hotFrom - 1));
    const to = Math.min(columns - 2, Math.max(spans[row * 2 + 1], hotTo + 1));
    [hotFrom, hotTo] = [columns, 0];
    const bend = Math.round((Math.sin((row + rise) * 0.085 + shift) * 0.3 + Math.sin((row + rise * 0.7) * 0.19 + shift * 3) * 0.2 - 0.56) * 256);
    const streakRow = ((row + rise) & 255) << 8;
    const swayRow = ((row + (rise >> 1)) & 255) << 8;
    const sinkingRow = ((row - sink) & 255) << 8;
    const climbingRow = ((row + climb + 90) & 255) << 8;
    for (let column = from; column <= to; column += 1) {
      const index = row * columns + column;
      const across = shift + column;
      const below = index + columns;
      const needed = threshold[index];
      if (needed === NEVER_LIGHTS && (heat[below] | heat[below - 1] | heat[below + 1]) === 0) continue;
      const streak = streaks[streakRow | (across & 255)];
      const sway = bend + ((streaks[swayRow | ((across + 128) & 255)] * 287) >> 8);
      const carried = sway < 0 ? heat[below] * (256 + sway) - heat[below - 1] * sway : heat[below] * (256 - sway) + heat[below + 1] * sway;
      let warmth = (carried - leastCooling - streak * streakCooling) >> 8;
      if (needed !== NEVER_LIGHTS) {
        const flare = (spots[sinkingRow | (across & 255)] + spots[climbingRow | ((across + 131 - climb) & 255)]) * 6 - needed;
        if (flare > warmth) warmth = flare > 1130 ? 1130 : flare;
      }
      if (warmth <= 0) continue;
      heat[index] = warmth;
      if (column < hotFrom) hotFrom = column;
      hotTo = column;
      const shown = (warmth * (118 + ((streak * 158) >> 8))) >> 10;
      if (shown >= 5) pixels[index] = ramp[shown > 255 ? 255 : shown];
    }
  }
}
