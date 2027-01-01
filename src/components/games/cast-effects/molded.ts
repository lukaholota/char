import { buildNoise, buildRamp, smooth } from "./effect-brushes";

const PX = 176;
/// Жива постать міняє позу, тож тримає з десяток зліпків одразу.
const MOST_MOLDS = 120;
const molds = new Map<string, HTMLCanvasElement>();

export interface Mold {
  name: string;
  /// Малює у квадраті −1…1; світлість сірого — висота частини.
  carve: (ctx: CanvasRenderingContext2D) => void;
  /// Від тіні до світла.
  colors: readonly string[];
  /// Щільність середини: край завжди світиться сильніше; 1 — непрозора річ, а не світло.
  heart: number;
}

/// Ліпить фігуру зі світла: обʼєм від висоти частин, прозора середина, яскравий край і клубочіння всередині.
export function moldFigure({ name, carve, colors, heart }: Mold): HTMLCanvasElement {
  const key = `${name}${heart}${colors.join("")}`, known = molds.get(key);
  if (known) return known;
  if (molds.size >= MOST_MOLDS) molds.clear();
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  canvas.width = canvas.height = PX;
  if (ctx) {
    ctx.save();
    ctx.scale(PX / 2, PX / 2);
    ctx.translate(1, 1);
    ctx.lineCap = ctx.lineJoin = "round";
    carve(ctx);
    ctx.restore();
    shadeMold(ctx, colors, heart);
  }
  molds.set(key, canvas);
  return canvas;
}

function shadeMold(ctx: CanvasRenderingContext2D, colors: readonly string[], heart: number): void {
  const carved = ctx.getImageData(0, 0, PX, PX).data, cover = new Float32Array(PX * PX), height = new Float32Array(PX * PX);
  for (let index = 0; index < cover.length; index++) {
    cover[index] = carved[index * 4 + 3] / 255;
    height[index] = cover[index] * carved[index * 4] / 255;
  }
  const near = blur(height, 2), far = blurWide(height, 7), rim = blurWide(cover, 6), edge = blur(cover, 1), swirls = findSwirls(), ramp = buildRamp(colors);
  const image = ctx.createImageData(PX, PX), pixels = image.data, read = (field: Float32Array, index: number) => field[Math.min(field.length - 1, Math.max(0, index))];
  for (let index = 0; index < cover.length; index++) {
    const slope = read(near, index + 2 * PX + 2) - read(near, index - 2 * PX - 2), swirl = swirls[index];
    const tone = Math.min(1, Math.max(0, 0.04 + near[index] * 0.66 + (near[index] - far[index]) * 1.5 + slope * 1.1 + (swirl - 0.5) * 0.4));
    const step = Math.round(tone * 255) * 3, lit = heart + (1 - heart) * smooth(0.95, 0.45, rim[index]);
    for (let channel = 0; channel < 3; channel++) pixels[index * 4 + channel] = ramp[step + channel];
    pixels[index * 4 + 3] = 255 * edge[index] * (heart === 1 ? 1 : lit * (0.72 + swirl * 0.5));
  }
  ctx.putImageData(image, 0, 0);
}

let swirls: Float32Array | null = null;
function findSwirls(): Float32Array {
  const noise = buildNoise(4021);
  return (swirls ??= Float32Array.from({ length: PX * PX }, (_, index) => noise(index % PX / 22, Math.floor(index / PX) / 22)));
}

const THIN_STEPS = 12;
const THIN_EDGE = 0.45;
interface Thinning { depth: Float32Array; steps: Map<number, HTMLCanvasElement> }
const thinnings = new WeakMap<HTMLCanvasElement, Thinning>();

/// Тане від країв углиб мʼякими клаптями: 0 — ціла постать, 1 — нічого.
export function thinMold(mold: HTMLCanvasElement, share: number): HTMLCanvasElement {
  const step = Math.round(Math.min(1, Math.max(0, share)) * THIN_STEPS);
  if (!step) return mold;
  const known = thinnings.get(mold)?.steps.get(step);
  if (known) return known;
  const image = mold.getContext("2d")?.getImageData(0, 0, PX, PX), canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  if (!image || !ctx) return mold;
  const thinning = thinnings.get(mold) ?? { depth: measureDepth(image.data), steps: new Map<number, HTMLCanvasElement>() };
  thinnings.set(mold, thinning);
  canvas.width = canvas.height = PX;
  /// Останні клапті ще й прозорішають, інакше вони лишалися б цупкими клаптиками паперу.
  const front = step / THIN_STEPS * (1 + THIN_EDGE), veil = smooth(1, 0.45, step / THIN_STEPS);
  for (let index = 0; index < thinning.depth.length; index++) image.data[index * 4 + 3] *= veil * smooth(front - THIN_EDGE, front, thinning.depth[index]);
  ctx.putImageData(image, 0, 0);
  thinning.steps.set(step, canvas);
  return canvas;
}

function measureDepth(pixels: Uint8ClampedArray): Float32Array {
  const cover = new Float32Array(PX * PX), tufts = findWisps();
  for (let index = 0; index < cover.length; index++) cover[index] = pixels[index * 4 + 3] / 255;
  return blurWide(cover, 9).map((value, index) => smooth(0.3, 1, value) * 0.65 + tufts[index] * 0.35);
}

let wisps: Float32Array | null = null;
function findWisps(): Float32Array {
  if (wisps) return wisps;
  const noise = buildNoise(977);
  return (wisps = Float32Array.from({ length: PX * PX }, (_, index) => smooth(0.25, 0.75, noise(index % PX / 15, Math.floor(index / PX) / 15))));
}

function blur(field: Float32Array, radius: number): Float32Array {
  const first = new Float32Array(field.length), second = new Float32Array(field.length), side = Math.sqrt(field.length);
  spread(field, first, side, radius);
  spread(first, second, side, radius);
  spread(second, first, side, radius);
  spread(first, second, side, radius);
  return second;
}

/// Один прохід кладе рядки стовпцями: два проходи розмивають в обидва боки. Зліпок рахується просто в кадрі, тож цикл без замикань.
function spread(from: Float32Array, into: Float32Array, side: number, radius: number): void {
  const share = 1 / (radius * 2 + 1);
  for (let line = 0; line < side; line++) {
    const row = line * side, last = side - 1;
    let sum = from[row] * (radius + 1);
    for (let at = 1; at <= radius; at++) sum += from[row + at];
    for (let at = 0; at < side; at++) {
      into[at * side + line] = sum * share;
      sum += from[row + Math.min(last, at + radius + 1)] - from[row + Math.max(0, at - radius)];
    }
  }
}

/// Широке розмиття дрібниць не має, тож рахується на сітці вдвічі рідшій. Прості цикли: Float32Array.from з функцією удвічі сповільнював ліплення.
function blurWide(field: Float32Array, radius: number): Float32Array {
  const half = PX / 2, coarse = new Float32Array(half * half), wide = new Float32Array(field.length);
  for (let line = 0; line < half; line++) for (let column = 0; column < half; column++) {
    const at = column * 2 + line * 2 * PX;
    coarse[line * half + column] = (field[at] + field[at + 1] + field[at + PX] + field[at + PX + 1]) / 4;
  }
  const soft = blur(coarse, Math.round(radius / 2));
  for (let line = 0; line < PX; line++) for (let column = 0; column < PX; column++) wide[line * PX + column] = soft[(column >> 1) + (line >> 1) * half];
  return wide;
}

export const grey = (height: number, alpha = 1) => `rgba(${height * 255},${height * 255},${height * 255},${alpha})`;

/// Кінцівка, що тоншає від кореня до кінчика.
export function carveLimb(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], [wide, thin]: readonly [number, number], height: number): void {
  const [from, bend, to] = points, steps = Math.max(14, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / Math.max(wide, thin) * 4));
  ctx.fillStyle = grey(height);
  for (let part = 0; part <= steps; part++) {
    const share = part / steps, back = 1 - share, at = (axis: 0 | 1) => back * back * from[axis] + 2 * back * share * bend[axis] + share * share * to[axis];
    ctx.beginPath();
    ctx.arc(at(0), at(1), (wide * back + thin * share) / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/// Права долоня догори, складена пригорщею, пальці вздовж +x; передпліччя тане.
export function carveHand(ctx: CanvasRenderingContext2D): void {
  const sleeve = ctx.createLinearGradient(-1, 0, -0.4, 0);
  sleeve.addColorStop(0, grey(0.55, 0));
  sleeve.addColorStop(1, grey(0.55, 1));
  ctx.fillStyle = sleeve;
  ctx.fillRect(-1, -0.2, 0.75, 0.4);
  carveLimb(ctx, [[0.14, 0.27], [0.4, 0.33], [0.5, 0.25]], [0.2, 0.14], 0.72);
  carveLimb(ctx, [[0.18, -0.27], [0.5, -0.31], [0.62, -0.22]], [0.21, 0.15], 0.8);
  carveLimb(ctx, [[0.2, 0.1], [0.55, 0.13], [0.68, 0.09]], [0.21, 0.15], 0.88);
  carveLimb(ctx, [[0.2, -0.09], [0.6, -0.1], [0.74, -0.06]], [0.21, 0.15], 0.96);
  const cup = ctx.createRadialGradient(0.02, 0, 0.04, -0.04, 0, 0.44);
  cup.addColorStop(0, grey(0.42));
  cup.addColorStop(0.55, grey(0.6));
  cup.addColorStop(1, grey(0.95));
  ctx.fillStyle = cup;
  ctx.beginPath();
  ctx.ellipse(-0.06, 0, 0.42, 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  carveLimb(ctx, [[-0.3, -0.27], [-0.05, -0.55], [0.2, -0.46]], [0.28, 0.16], 0.9);
}

/// Складки плаща зліва направо: корінь на плечах, кінчик біля землі, висота.
const CLOAK_FOLDS = [[-0.26, -0.52, 0.3], [-0.17, -0.31, 0.62], [-0.07, -0.12, 0.36], [0.05, 0.08, 0.58], [0.16, 0.28, 0.34], [0.25, 0.47, 0.6]] as const;

/// Вартовий на повен зріст: каптур із тінню замість обличчя, наплічники, щит, спис і плащ, що до землі тане пасмами.
export function carveGuardian(ctx: CanvasRenderingContext2D): void {
  for (const [root, tip, height] of CLOAK_FOLDS) {
    const long = 0.94 - Math.abs(tip) * 0.35, cloth = ctx.createLinearGradient(0, -0.4, 0, long);
    cloth.addColorStop(0, grey(height + 0.12));
    cloth.addColorStop(0.6, grey(height, 0.85));
    cloth.addColorStop(1, grey(height, 0));
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.moveTo(root - 0.1, -0.42);
    ctx.quadraticCurveTo(tip - 0.16, 0.1, tip - 0.07, long);
    ctx.lineTo(tip + 0.03, long - 0.14);
    ctx.lineTo(tip + 0.11, long - 0.03);
    ctx.quadraticCurveTo(tip + 0.16, 0.1, root + 0.1, -0.42);
    ctx.fill();
  }
  carveLimb(ctx, [[0.02, -0.4], [0, -0.1], [0, 0.12]], [0.36, 0.22], 0.7);
  carveLimb(ctx, [[-0.17, 0.12], [0, 0.17], [0.17, 0.12]], [0.07, 0.07], 0.95);
  carveLimb(ctx, [[0.58, -0.7], [0.57, 0], [0.56, 0.86]], [0.06, 0.06], 1);
  ctx.fillStyle = grey(1);
  ctx.beginPath();
  ctx.moveTo(0.58, -0.99);
  ctx.quadraticCurveTo(0.7, -0.79, 0.58, -0.67);
  ctx.quadraticCurveTo(0.46, -0.79, 0.58, -0.99);
  ctx.fill();
  carveLimb(ctx, [[0.29, -0.36], [0.44, -0.14], [0.56, -0.1]], [0.18, 0.12], 0.66);
  carveDisc(ctx, [0.57, -0.1], [0.085, 0.075], 0.98);
  carveLimb(ctx, [[-0.32, -0.34], [0, -0.44], [0.32, -0.34]], [0.2, 0.2], 0.8);
  /// Щит краплею: круглий диск читався ґудзиком.
  for (const [scale, height] of [[1, 0.4], [0.86, 0.78]] as const) {
    ctx.fillStyle = grey(height);
    ctx.beginPath();
    ctx.moveTo(-0.36, -0.26 * scale + 0.02);
    ctx.quadraticCurveTo(-0.36 + 0.26 * scale, -0.24 * scale, -0.36 + 0.2 * scale, 0.1);
    ctx.quadraticCurveTo(-0.36 + 0.12 * scale, 0.3 * scale, -0.36, 0.46 * scale);
    ctx.quadraticCurveTo(-0.36 - 0.12 * scale, 0.3 * scale, -0.36 - 0.2 * scale, 0.1);
    ctx.quadraticCurveTo(-0.36 - 0.26 * scale, -0.24 * scale, -0.36, -0.26 * scale + 0.02);
    ctx.fill();
  }
  carveDisc(ctx, [0, -0.62], [0.24, 0.27], 0.1);
  ctx.fillStyle = grey(0.9);
  ctx.beginPath();
  ctx.moveTo(0.03, -0.98);
  ctx.quadraticCurveTo(0.27, -0.82, 0.21, -0.4);
  ctx.quadraticCurveTo(0, -0.3, -0.21, -0.4);
  ctx.quadraticCurveTo(-0.27, -0.82, 0.03, -0.98);
  ctx.fill();
  carveDisc(ctx, [0, -0.59], [0.13, 0.18], 0.02);
  for (const side of [-1, 1]) carveDisc(ctx, [side * 0.05, -0.61], [0.026, 0.02], 1);
}

export function carveDisc(ctx: CanvasRenderingContext2D, [x, y]: readonly [number, number], [long, wide]: readonly [number, number], height: number, turn = 0): void {
  ctx.fillStyle = grey(height);
  ctx.beginPath();
  ctx.ellipse(x, y, long, wide, turn, 0, Math.PI * 2);
  ctx.fill();
}

/// Перебільшена тінь людини: голова вросла в плечі, руки здійняті над тим, хто її кидає, пальці витягнуті в пазурі; до ніг вона звужується.
export function carveShade(ctx: CanvasRenderingContext2D): void {
  const cloth = ctx.createLinearGradient(0, -0.5, 0, 0.98);
  cloth.addColorStop(0, grey(0.34));
  cloth.addColorStop(0.7, grey(0.24, 0.95));
  cloth.addColorStop(1, grey(0.2, 0.2));
  ctx.fillStyle = cloth;
  ctx.beginPath();
  ctx.moveTo(-0.44, -0.34);
  ctx.bezierCurveTo(-0.2, -0.6, 0.2, -0.6, 0.44, -0.34);
  ctx.bezierCurveTo(0.42, 0.1, 0.26, 0.5, 0.2, 0.98);
  ctx.lineTo(-0.2, 0.98);
  ctx.bezierCurveTo(-0.26, 0.5, -0.42, 0.1, -0.44, -0.34);
  ctx.fill();
  carveDisc(ctx, [0, -0.6], [0.17, 0.21], 0.4);
  for (const side of [-1, 1]) {
    carveLimb(ctx, [[side * 0.38, -0.32], [side * 0.86, -0.2], [side * 0.74, -0.58]], [0.24, 0.13], 0.36);
    for (const [spread, long] of [[-0.55, 0.3], [-0.2, 0.36], [0.15, 0.35], [0.5, 0.28]] as const) {
      const lean = side * 0.12 + spread, tip = [side * 0.74 + Math.sin(lean) * long, -0.6 - Math.cos(lean) * long] as const;
      carveLimb(ctx, [[side * 0.74, -0.58], [side * 0.74 + Math.sin(lean * 1.6) * long * 0.6, -0.6 - Math.cos(lean) * long * 0.5], tip], [0.09, 0.015], 0.42);
    }
  }
}
