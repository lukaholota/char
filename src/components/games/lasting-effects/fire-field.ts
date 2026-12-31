import { createRandom, walkPolyline, type EffectGround, type EffectMark } from "@/rules/map-effects";
import type { LastingEffect } from "@/rules/lasting-effects";
import { mix, mixColors, smooth, type EffectPalette } from "../cast-effects/effect-brushes";
import { pickByLevel, type PreparedEffect } from "./effect-look";

const TILE = 256;
/// Упоперек полумʼя шум удвічі щільніший за поле, інакше вигин язиків видно сходинками.
const TILE_ACROSS = TILE * 2;
const MARK_TEXELS = 19;
const NOISE_PER_MARK = 24;
const UP = -Math.PI / 2;

type Box = { left: number; top: number; width: number; height: number };
/// Один вогонь — одне поле жару. Де горить, наскільки гаряче й як легко рветься, пораховано раз; щокадру повз нього лише пливе шум.
export type FireField = Box & {
  columns: number;
  rows: number;
  active: Uint32Array;
  fuel: Uint8Array;
  across: Uint16Array;
  along: Uint16Array;
  ramp: Uint32Array;
  pace: number;
  shift: number;
};

let tiles: [Uint8Array, Uint8Array] | null = null;

/// Безшовний шум, витягнутий уздовж полумʼя: язики довші, ніж ширші.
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
  return Uint8Array.from({ length: TILE_ACROSS * TILE }, (_, index) => {
    const [x, y] = [(index % TILE_ACROSS) / TILE_ACROSS, Math.floor(index / TILE_ACROSS) / TILE];
    const value = octaves.reduce((sum, octave) => sum + read(octave, x, y) * octave.weight, 0) / total;
    return smooth(0.27, 0.73, value) * 255;
  });
}

const findTiles = () => (tiles ??= [buildTile(11, 15, 4), buildTile(23, 26, 8)]);

const packColor = (hex: string, alpha: number) => ((Math.round(alpha * 255) << 24) | (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)) >>> 0;

/// Найгарячіші місця виходять за 255: далі колір світлішає дедалі повільніше, а не застигає пласкою плямою.
const RAMP_STEPS = 360;
const softenPeak = (heat: number) => (heat < 0.7 ? heat : 1 - 0.3 * Math.exp((0.7 - heat) / 0.3));

function buildRamp(colors: readonly string[]): Uint32Array {
  return Uint32Array.from({ length: RAMP_STEPS }, (_, step) => {
    const heat = step / 255;
    const place = softenPeak(heat) ** 1.2 * (colors.length - 1);
    const low = Math.min(colors.length - 2, Math.floor(place));
    return packColor(mixColors(colors[low], colors[low + 1], place - low), smooth(0, 0.3, heat) * 0.97);
  });
}

export function measureFlames({ marks }: EffectGround, effect: LastingEffect) {
  const size = marks.reduce((sum, mark) => sum + mark.size, 0) / marks.length;
  const isWindy = effect.heading !== null;
  const direction = effect.heading === null ? UP : (effect.heading * Math.PI) / 180;
  return { size, direction, height: size * pickByLevel(effect.power, [1.1, 1.6, 2.2, 2.7, 3.2]) * (isWindy ? 1.25 : 1) };
}

/// Випадкові осередки площі лишають край рваним лапами; ряд уздовж контуру тримає намальовану форму.
const lightRim = ({ outline }: EffectGround, size: number): EffectMark[] => walkPolyline(outline, size).map(({ x, y }, index) => ({ x, y, size, seed: index * 7919 + 1 }));

export function buildFireField({ ground, effect, palette, seed }: PreparedEffect, mostTexels: number): FireField {
  const { isStrip } = ground;
  const { size, direction, height } = measureFlames(ground, effect);
  const [cos, sin] = [Math.cos(direction), Math.sin(direction)];
  const marks = isStrip ? ground.marks : [...ground.marks, ...lightRim(ground, size * 0.65)];
  const spill = size * 2.2;
  const spread = isStrip ? 1.05 : 1.4;
  const [left, top] = [Math.min(...marks.map(({ x }) => x + Math.min(0, cos * height * 1.35))) - spill, Math.min(...marks.map(({ y }) => y + Math.min(0, sin * height * 1.35))) - spill];
  const [width, bottom] = [Math.max(...marks.map(({ x }) => x + Math.max(0, cos * height * 1.35))) + spill - left, Math.max(...marks.map(({ y }) => y + Math.max(0, sin * height * 1.35))) + spill];
  const texel = Math.max(size / MARK_TEXELS, Math.sqrt((width * (bottom - top)) / mostTexels));
  const [columns, rows] = [Math.ceil(width / texel), Math.ceil((bottom - top) / texel)];

  const cold = new Float32Array(columns * rows).fill(1);
  const embers = new Float32Array(columns * rows);
  for (const mark of marks) {
    const random = createRandom(mark.seed);
    const [reach, half] = [height * (0.65 + random() * 0.7), mark.size * spread];
    const far = { x: mark.x + cos * reach, y: mark.y + sin * reach };
    const toColumn = (x: number) => Math.min(columns - 1, Math.max(0, Math.floor((x - left) / texel)));
    const toRow = (y: number) => Math.min(rows - 1, Math.max(0, Math.floor((y - top) / texel)));
    for (let row = toRow(Math.min(mark.y, far.y) - half); row <= toRow(Math.max(mark.y, far.y) + half); row += 1) {
      for (let column = toColumn(Math.min(mark.x, far.x) - half); column <= toColumn(Math.max(mark.x, far.x) + half); column += 1) {
        const dx = left + (column + 0.5) * texel - mark.x;
        const dy = top + (row + 0.5) * texel - mark.y;
        const forward = dx * cos + dy * sin;
        const aside = dy * cos - dx * sin;
        const climb = Math.max(0, forward / reach);
        if (climb >= 1) continue;
        const narrow = half * (1 - 0.55 * climb);
        const near = 1 - Math.hypot(aside / narrow, Math.min(0, forward) / half);
        if (near <= 0) continue;
        const index = row * columns + column;
        cold[index] *= 1 - smooth(0, isStrip ? 0.75 : 0.95, near) * (1 - climb) ** 0.9 * 0.9;
        embers[index] = Math.max(embers[index], smooth(0, 1, 1 - Math.hypot(dx, dy) / (mark.size * 0.95)));
      }
    }
  }

  const active = Uint32Array.from(cold.keys()).filter((index) => cold[index] < 0.985);
  const scale = (texel / size) * NOISE_PER_MARK;
  const project = (steps: number, read: (column: number, row: number) => number) => Uint16Array.from(active, (index) => Math.round(read(index % columns, Math.floor(index / columns)) * scale * steps) & (TILE * steps - 1));
  return {
    left, top, width: columns * texel, height: rows * texel, columns, rows, active,
    fuel: Uint8Array.from(active, (index) => Math.min(255, ((1 - cold[index]) * 0.86 + embers[index] * 0.14) * 255)),
    across: project(2, (column, row) => -sin * column + cos * row),
    along: project(1, (column, row) => cos * column + sin * row),
    ramp: buildRamp(buildHotColors(palette)),
    pace: pickByLevel(effect.speed, [0.4, 0.65, 1, 1.4, 1.9]),
    shift: seed * 97,
  };
}

/// Два шари шуму пливуть з різною швидкістю, тож візерунок не повторюється на око.
export function burnFireField({ active, fuel, across, along, ramp, pace, shift }: FireField, ms: number, pixels: Uint32Array) {
  const [slow, quick] = findTiles();
  const time = (ms / 1000) * pace;
  const [drift, rush] = [Math.round(time * 62), Math.round(time * 104)];
  const sway = Int16Array.from({ length: TILE }, (_, row) => Math.round(Math.sin((row / TILE) * Math.PI * 8 - time * 3.1 + shift) * 6.8));
  for (let index = 0; index < active.length; index += 1) {
    const row = along[index];
    const column = across[index] + shift;
    const bend = sway[row];
    const slowShare = slow[(((row - drift) & 255) << 9) | ((column + bend) & 511)] * 153;
    const quickShare = quick[(((row - rush) & 255) << 9) | ((column + 71 - bend) & 511)] * 126;
    const heat = ((fuel[index] * (19_712 + slowShare + quickShare)) >> 16) - (((255 - fuel[index]) * 56) >> 8);
    pixels[active[index]] = heat <= 0 ? 0 : ramp[heat];
  }
}

const buildHotColors = ({ core, body, edge, dark }: EffectPalette) => [mixColors(edge, dark, 0.45), edge, mixColors(edge, body, 0.6), body, mixColors(body, core, 0.35), core];
