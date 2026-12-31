import { buildNoise, buildRamp, smooth } from "./effect-brushes";

const PX = 176;
const MOST_MOLDS = 24;
const molds = new Map<string, HTMLCanvasElement>();

export interface Mold {
  name: string;
  /// Малює у квадраті −1…1; світлість сірого — висота частини.
  carve: (ctx: CanvasRenderingContext2D) => void;
  /// Від тіні до світла.
  colors: readonly string[];
  /// Щільність середини: край завжди світиться сильніше.
  heart: number;
}

/// Ліпить фігуру зі світла: обʼєм від висоти частин, прозора середина, яскравий край і клубочіння всередині.
export function moldFigure({ name, carve, colors, heart }: Mold): HTMLCanvasElement {
  const key = `${name}${colors.join("")}`, known = molds.get(key);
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
  const near = blur(height, 2), far = blur(height, 7), rim = blur(cover, 6), edge = blur(cover, 1), noise = buildNoise(4021), ramp = buildRamp(colors);
  const image = ctx.createImageData(PX, PX), read = (field: Float32Array, index: number) => field[Math.min(field.length - 1, Math.max(0, index))];
  for (let index = 0; index < cover.length; index++) {
    const slope = read(near, index + 2 * PX + 2) - read(near, index - 2 * PX - 2), swirl = noise(index % PX / 22, Math.floor(index / PX) / 22);
    const tone = Math.min(1, Math.max(0, 0.04 + near[index] * 0.66 + (near[index] - far[index]) * 1.5 + slope * 1.1 + (swirl - 0.5) * 0.4));
    const step = Math.round(tone * 255) * 3, lit = heart + (1 - heart) * smooth(0.95, 0.45, rim[index]);
    image.data.set([ramp[step], ramp[step + 1], ramp[step + 2], 255 * edge[index] * lit * (0.72 + swirl * 0.5)], index * 4);
  }
  ctx.putImageData(image, 0, 0);
}

function blur(field: Float32Array, radius: number): Float32Array {
  const spread = (source: Float32Array, stride: number, lineStride: number) => {
    const out = new Float32Array(source.length);
    for (let line = 0; line < PX; line++) {
      const read = (at: number) => source[line * lineStride + Math.min(PX - 1, Math.max(0, at)) * stride];
      let sum = 0;
      for (let at = -radius; at <= radius; at++) sum += read(at);
      for (let at = 0; at < PX; at++) {
        out[line * lineStride + at * stride] = sum / (radius * 2 + 1);
        sum += read(at + radius + 1) - read(at - radius);
      }
    }
    return out;
  };
  const once = (source: Float32Array) => spread(spread(source, 1, PX), PX, 1);
  return once(once(field));
}

const grey = (height: number, alpha = 1) => `rgba(${height * 255},${height * 255},${height * 255},${alpha})`;

/// Кінцівка, що тоншає від кореня до кінчика.
function carveLimb(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[], [wide, thin]: readonly [number, number], height: number): void {
  const steps = 14, [from, bend, to] = points;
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

const CLOAK_TAILS = [[-0.27, -0.33, 0.7], [-0.16, -0.19, 0.88], [-0.05, -0.04, 0.98], [0.06, 0.1, 0.92], [0.17, 0.22, 0.82], [0.27, 0.35, 0.66]] as const;

/// Вартовий згори, обличчям до +x: каптур, наплічники, щит, спис і плащ, що рветься на пасма й тане.
export function carveGuardian(ctx: CanvasRenderingContext2D): void {
  for (const [root, tip, long] of CLOAK_TAILS) {
    const cloth = ctx.createLinearGradient(0, 0, -long, 0);
    cloth.addColorStop(0, grey(0.5, 0.95));
    cloth.addColorStop(0.6, grey(0.3, 0.8));
    cloth.addColorStop(1, grey(0.3, 0));
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.moveTo(0.02, root - 0.11);
    ctx.quadraticCurveTo(-long * 0.5, (root + tip) / 2 - 0.13, -long, tip);
    ctx.quadraticCurveTo(-long * 0.5, (root + tip) / 2 + 0.13, 0.02, root + 0.11);
    ctx.fill();
  }
  ctx.fillStyle = grey(1);
  ctx.beginPath();
  ctx.moveTo(0.82, 0.325);
  ctx.quadraticCurveTo(0.88, 0.25, 1, 0.315);
  ctx.quadraticCurveTo(0.88, 0.4, 0.82, 0.325);
  ctx.fill();
  carveLimb(ctx, [[-0.02, 0.3], [0.12, 0.42], [0.24, 0.38]], [0.15, 0.09], 0.6);
  carveLimb(ctx, [[-0.02, -0.3], [0.12, -0.4], [0.22, -0.28]], [0.15, 0.09], 0.6);
  carveLimb(ctx, [[0.14, -0.46], [0.36, -0.26], [0.27, -0.02]], [0.08, 0.08], 0.85);
  carveLimb(ctx, [[-0.03, -0.28], [0.05, 0], [-0.03, 0.28]], [0.28, 0.28], 0.68);
  carveLimb(ctx, [[-0.16, 0], [-0.02, 0], [0.1, 0]], [0.16, 0.25], 1);
}
