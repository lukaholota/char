import { createRandom } from "@/rules/map-effects";

/// Пензлі для вогню, блискавки, диму й сяйва на пласкій мапі. Одиниця довжини — та, у якій уже стоїть `ctx`.
/// Нічого не памʼятають між кадрами: малюнок залежить лише від часу й зерна.

export interface EffectPalette { core: string; body: string; edge: string; dark: string }
export interface Spot { x: number; y: number }
export type SpriteLook = "glow" | "flame" | "tongue" | "smoke" | "mist" | "blot" | "ring";

const SPRITE_PX: Record<SpriteLook, number> = { glow: 64, flame: 128, tongue: 128, smoke: 128, mist: 128, blot: 160, ring: 192 };
export const SPRITE_VARIANTS = 4;
const MOST_SPRITES = 220;

interface SpriteShape { size: number; density: Float32Array; light: Float32Array | null }
const shapes = new Map<string, SpriteShape>();
const sprites = new Map<string, HTMLCanvasElement>();

const clamp = (value: number) => Math.min(1, Math.max(0, value));
export const smooth = (from: number, to: number, value: number) => {
  const share = clamp((value - from) / (to - from));
  return share * share * (3 - 2 * share);
};
export const mix = (from: number, to: number, share: number) => from + (to - from) * share;

type Noise = (x: number, y: number) => number;
const noises = new Map<number, Noise>();
export function buildNoise(seed: number): Noise {
  const noise = noises.get(seed) ?? weaveNoise(seed);
  noises.set(seed, noise);
  return noise;
}

const easeCell = (share: number) => share * share * (3 - 2 * share);
function weaveNoise(seed: number): Noise {
  const random = createRandom(seed);
  const lattice = Float32Array.from({ length: 4096 }, random);
  const at = (x: number, y: number) => lattice[((y & 63) << 6) | (x & 63)];
  const readOctave = (x: number, y: number) => {
    const left = Math.floor(x), top = Math.floor(y);
    const across = easeCell(x - left), down = easeCell(y - top);
    return mix(mix(at(left, top), at(left + 1, top), across), mix(at(left, top + 1), at(left + 1, top + 1), across), down);
  };
  return (x, y) => readOctave(x + 64, y + 64) * 0.53 + readOctave(x * 2 + 80, y * 2 + 91) * 0.27 + readOctave(x * 4 + 97, y * 4 + 71) * 0.13 + readOctave(x * 8 + 70, y * 8 + 66) * 0.07;
}

type DensityReader = (noise: (x: number, y: number) => number, x: number, y: number) => number;

/// x та y від −1 до 1; на краю картинки густина завжди нуль.
const DENSITIES: Record<SpriteLook, DensityReader> = {
  glow: (_, x, y) => clamp(1 - Math.hypot(x, y)) ** 2.2,
  flame: (noise, x, y) => {
    const warp = noise(x * 1.6 + 5, y * 1.6 + 9) - 0.5;
    const ridge = 1 - Math.abs(noise(x * 2.6 + warp * 3.4, y * 2.6 - warp * 3.4) - 0.5) * 3.4;
    const reach = Math.hypot(x, y) + (noise(x * 2.1 + 20, y * 2.1 + 3) - 0.5) * 0.7;
    return clamp((1 - reach) * 1.25) ** 0.9 * clamp(0.38 + ridge * 0.75) * smooth(1, 0.8, Math.hypot(x, y));
  },
  tongue: (noise, x, y) => {
    const along = (x + 1) / 2;
    const bend = (noise(x * 1.5 + 11, 3) - 0.5) * 0.75 * along;
    const half = 0.5 * Math.sin(Math.PI * clamp(along * 0.86 + 0.12)) ** 0.8 * (1 - along * 0.75);
    const torn = (noise(x * 2.4, y * 5) - 0.5) * 0.34 * (0.3 + along);
    return clamp((half - Math.abs(y - bend) + torn) * 3.4) * smooth(-0.95, -0.2, x) * smooth(1, 0.55, x) * smooth(1, 0.8, Math.abs(y));
  },
  smoke: (noise, x, y) => smooth(0.12, 0.72, (1 - Math.hypot(x, y)) * 1.15 + (noise(x * 2.3 + 7, y * 2.3 + 2) - 0.5) * 1.15) * smooth(1, 0.78, Math.hypot(x, y)),
  mist: (noise, x, y) => smooth(0, 1, (1 - Math.hypot(x, y)) * 1.05 + (noise(x * 1.5 + 7, y * 2.2 + 2) - 0.5) * 1.1) * smooth(1, 0.6, Math.hypot(x, y)),
  blot: (noise, x, y) => smooth(0, 0.28, 0.74 - Math.hypot(x, y) + (noise(x * 3.1 + 4, y * 3.1 + 8) - 0.5) * 0.85) * (0.5 + noise(x * 7, y * 7) * 0.62) * smooth(1, 0.86, Math.hypot(x, y)),
  ring: (noise, x, y) => {
    const radius = Math.hypot(x, y) + (noise(x * 2.2 + 3, y * 2.2 + 3) - 0.5) * 0.09;
    return smooth(0.42, 0.86, radius) ** 2 * smooth(0.95, 0.87, radius) * (0.62 + noise(x * 5, y * 5) * 0.55);
  },
};

const SHADED: readonly SpriteLook[] = ["smoke", "mist"];
/// Полумʼя щільне вже на половині густини, інакше його жар вицвітає на світлій мапі.
const SOLID: readonly SpriteLook[] = ["flame", "tongue"];

function shapeSprite(look: SpriteLook, variant: number): SpriteShape {
  const key = `${look}${variant}`;
  const known = shapes.get(key);
  if (known) return known;
  const size = SPRITE_PX[look];
  const noise = buildNoise(variant * 7919 + look.length * 131 + 17);
  const density = new Float32Array(size * size);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) density[row * size + column] = clamp(DENSITIES[look](noise, (column + 0.5) / size * 2 - 1, (row + 0.5) / size * 2 - 1));
  }
  const shape = { size, density, light: SHADED.includes(look) ? lightFromAbove(noise, size) : null };
  shapes.set(key, shape);
  return shape;
}

/// Клуби освітлені згори ліворуч, як і решта мапи: інакше дим виглядає пласкою плямою.
function lightFromAbove(noise: (x: number, y: number) => number, size: number): Float32Array {
  const light = new Float32Array(size * size);
  const lift = (x: number, y: number) => noise(x * 2.3 + 7, y * 2.3 + 2) + (1 - Math.hypot(x, y)) * 0.35;
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = (column + 0.5) / size * 2 - 1, y = (row + 0.5) / size * 2 - 1;
      light[row * size + column] = clamp(0.5 + (lift(x + 0.07, y + 0.07) - lift(x - 0.07, y - 0.07)) * -2.4);
    }
  }
  return light;
}

const readHex = (hex: string): [number, number, number] => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as [number, number, number];

const measureLight = (hex: string): number => {
  const [red, green, blue] = readHex(hex);
  return red * 0.3 + green * 0.59 + blue * 0.11;
};

export function mixColors(from: string, to: string, share: number): string {
  const [first, second] = [readHex(from), readHex(to)];
  return `#${first.map((channel, index) => Math.round(mix(channel, second[index], share)).toString(16).padStart(2, "0")).join("")}`;
}

export function buildRamp(colors: readonly string[]): Uint8Array {
  const stops = colors.map(readHex);
  const ramp = new Uint8Array(256 * 3);
  for (let step = 0; step < 256; step++) {
    const place = step / 255 * (stops.length - 1);
    const low = Math.min(stops.length - 1, Math.floor(place)), high = Math.min(stops.length - 1, low + 1);
    for (let channel = 0; channel < 3; channel++) ramp[step * 3 + channel] = mix(stops[low][channel], stops[high][channel], place - low);
  }
  return ramp;
}

/// Кольори — від рідкого краю до густої середини, а для диму й туману від тіні до світла.
export function findSprite(look: SpriteLook, variant: number, colors: readonly string[]): HTMLCanvasElement {
  const kind = Math.abs(Math.floor(variant)) % SPRITE_VARIANTS;
  const key = `${look}${kind}${colors.join("")}`;
  const known = sprites.get(key);
  if (known) return known;
  if (sprites.size >= MOST_SPRITES) sprites.clear();
  const { size, density, light } = shapeSprite(look, kind);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const image = ctx.createImageData(size, size), pixels = image.data;
    const ramp = buildRamp(colors), isSolid = SOLID.includes(look);
    for (let index = 0; index < density.length; index++) {
      const tone = Math.round((light ? light[index] : density[index]) * 255) * 3;
      for (let channel = 0; channel < 3; channel++) pixels[index * 4 + channel] = ramp[tone + channel];
      pixels[index * 4 + 3] = (isSolid ? smooth(0.04, 0.5, density[index]) : density[index]) * 255;
    }
    ctx.putImageData(image, 0, 0);
  }
  sprites.set(key, canvas);
  return canvas;
}

export interface Stamp extends Spot { size: number; angle?: number; alpha?: number; stretch?: number; isGlow?: boolean }

/// `size` — діаметр уздовж осі x спрайта, `stretch` — у скільки разів вужчий чи ширший він упоперек.
export function stampSprite(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, { x, y, size, angle = 0, alpha = 1, stretch = 1, isGlow = false }: Stamp): void {
  if (alpha <= 0.004 || size <= 0) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, alpha);
  if (isGlow) ctx.globalCompositeOperation = "lighter";
  ctx.translate(x, y);
  if (angle) ctx.rotate(angle);
  ctx.drawImage(sprite, -size / 2, -size * stretch / 2, size, size * stretch);
  ctx.restore();
}

export function drawGlow(ctx: CanvasRenderingContext2D, spot: Spot, size: number, color: string, alpha: number): void {
  stampSprite(ctx, findSprite("glow", 0, [color, color]), { ...spot, size, alpha, isGlow: true });
}

/// Мʼяка тінь під яскравим: без неї світле зникає на світлій мапі.
export function drawShade(ctx: CanvasRenderingContext2D, spot: Spot, size: number, color: string, alpha: number): void {
  stampSprite(ctx, findSprite("glow", 0, [color, color]), { ...spot, size, alpha });
}

export function tracePath(ctx: CanvasRenderingContext2D, points: readonly Spot[]): void {
  points.forEach(({ x, y }, index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

export interface GlowLine { width: number; palette: EffectPalette; alpha?: number }

/// Розпечена лінія: темний ореол, кольорове сяйво й біла серцевина.
export function strokeGlowLine(ctx: CanvasRenderingContext2D, lines: readonly (readonly Spot[])[], { width, palette, alpha = 1 }: GlowLine): void {
  if (alpha <= 0.004) return;
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  for (const line of lines) tracePath(ctx, line);
  const passes = [[7, palette.dark, 0.09, false], [4.5, palette.dark, 0.16, false], [10, palette.edge, 0.07, true], [7, palette.edge, 0.1, true], [4.6, palette.edge, 0.17, true], [2.8, palette.edge, 0.4, true], [1.5, palette.body, 0.85, true], [0.6, palette.core, 1, false]] as const;
  const base = ctx.globalAlpha;
  for (const [scale, color, strength, isGlow] of passes) {
    ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
    ctx.globalAlpha = base * alpha * strength;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * scale;
    ctx.stroke();
  }
  ctx.restore();
}

/// Ламана блискавки між двома точками; `sway` — найбільший відхил як частка довжини.
export function buildBolt(from: Spot, to: Spot, seed: number, sway = 0.15, depth = 6): Spot[] {
  const random = createRandom(seed);
  const split = (start: Spot, end: Spot, left: number, reach: number): Spot[] => {
    if (left === 0) return [end];
    const share = 0.38 + random() * 0.24, push = (random() - 0.5) * 2 * reach;
    const [dx, dy] = [end.x - start.x, end.y - start.y];
    const middle = { x: start.x + dx * share - dy * push, y: start.y + dy * share + dx * push };
    return [...split(start, middle, left - 1, reach * 1.06), ...split(middle, end, left - 1, reach * 1.06)];
  };
  return [from, ...split(from, to, depth, sway)];
}

/// Бічні гілки, що згасають, не доходячи нікуди.
export function buildBoltTwigs(bolt: readonly Spot[], count: number, reach: number, seed: number): Spot[][] {
  const random = createRandom(seed * 31 + 7);
  return Array.from({ length: count }, () => {
    const index = Math.floor(random() * (bolt.length - 2)), start = bolt[index], next = bolt[Math.min(bolt.length - 1, index + 3)];
    const angle = Math.atan2(next.y - start.y, next.x - start.x) + (random() < 0.5 ? -1 : 1) * (0.35 + random() * 0.6);
    const length = reach * (0.4 + random() * 0.6);
    return buildBolt(start, { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length }, seed + index * 13 + 1, 0.18, 4);
  });
}

/// Як часто блискавка стрибає на нове місце.
export const BOLT_JUMP_MS = 70;

export interface FireSpot extends Spot { size: number; seed: number }

const FLAME_LIFE_MS = 780;
const FLAMES_PER_SPOT = 8;
/// Чорне полумʼя має темне тіло й світлу крайку, тому не світить додаванням.
const BLACK_FIRE_LIGHT = 60;

export const isBlackFire = ({ body }: EffectPalette) => measureLight(body) < BLACK_FIRE_LIGHT;

/// Жива ватра: жар унизу, язики, що здіймаються до верху мапи й тануть. `size` — діаметр підніжжя.
export function drawFire(ctx: CanvasRenderingContext2D, { x, y, size, seed }: FireSpot, ms: number, palette: EffectPalette, alpha = 1): void {
  const isBlack = isBlackFire(palette), hot = isBlack ? [mixColors(palette.edge, palette.core, 0.35), palette.edge, palette.body, palette.dark] : [palette.edge, palette.body, palette.core], flicker = 0.86 + 0.14 * Math.sin(ms / 63 + seed) * Math.sin(ms / 41 + seed * 2);
  drawShade(ctx, { x, y }, size * 1.5, palette.dark, 0.25 * alpha);
  drawGlow(ctx, { x, y }, size * (isBlack ? 1.9 : 2.5), palette.edge, (isBlack ? 0.75 : 0.4) * alpha * flicker);
  stampSprite(ctx, findSprite("flame", seed, hot), { x, y, size: size * 1.15, angle: seed + Math.sin(ms / 400 + seed) * 0.2, alpha });
  for (let index = 0; index < FLAMES_PER_SPOT; index++) {
    const turn = ms / FLAME_LIFE_MS + index / FLAMES_PER_SPOT + (seed % 7) * 0.13, life = turn % 1, born = Math.floor(turn) * FLAMES_PER_SPOT + index;
    const random = createRandom(seed * 101 + born * 17), side = (random() - 0.5) * 0.95, lean = (random() - 0.5) * 0.5, tall = size * (0.75 + random() * 0.6);
    const rise = size * (0.12 + life * 0.75);
    stampSprite(ctx, findSprite("tongue", born, hot), {
      x: x + side * size * (1 - life * 0.6), y: y - rise, size: tall * (0.75 + life * 0.35), stretch: 0.85 * (1 - life * 0.45),
      angle: -Math.PI / 2 + lean + Math.sin(ms / 170 + born) * 0.16, alpha: smooth(0, 0.18, life) * smooth(1, 0.45, life) * alpha, isGlow: !isBlack && index % 3 === 0,
    });
  }
  if (!isBlack) drawGlow(ctx, { x, y: y - size * 0.1 }, size * 0.8, palette.core, 0.4 * alpha * flicker);
}
