import { createRandom } from "@/rules/map-effects";
import type { SkinStep } from "@/rules/world3d/spells/effect-steps";
import { buildNoise, drawGlow, drawShade, mix, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { findAnchors, findBodyLayer, findHand, type StepPainter } from "./painting";

const PX = 144;
/// Ріст — кілька станів однієї речовини, між якими полотно плавно переходить.
const STAGES = 9;
const MOST_COATS = 60;
const FADE_SHARE = 0.18;
const VARIANTS = 3;
const BLADE_HALF = 0.13;
const coats = new Map<string, HTMLCanvasElement>();

type Coat = Pick<SkinStep, "pattern" | "course" | "on" | "cover">;
/// Наскільки глибоко точка всередині речовини, коли та виросла на `rise`; менше нуля — ще чиста поверхня.
type DepthReader = (x: number, y: number, rise: number) => number;

/// Речовина росте по самій фігурі від її краю до середини, не ховаючи обличчя; на зброї — по клинку в руці.
export const paintSkin: StepPainter<"skin"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const { palette } = show.presentation, isWeapon = step.on === "weapon", variant = (seed + anchor.index) % VARIANTS;
  const towards = step.place === "source" ? show.towards : show.towards + Math.PI, held = findHand({ ...show, towards }, anchor);
  const at = isWeapon ? { x: held.x + Math.cos(towards) * anchor.radius * 0.5, y: held.y + Math.sin(towards) * anchor.radius * 0.5, size: anchor.radius * 1.7, angle: towards } : { x: anchor.x, y: anchor.y, size: anchor.radius * 2.06 };
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const shown = smooth(step.lasts, step.lasts * (1 - FADE_SHARE), ms), stage = Math.min(1, ms / step.opensMs) * (STAGES - 1), alive = smooth(step.opensMs * 1.25, step.opensMs * 0.7, ms), draw = (index: number, alpha: number) => stampSprite(ctx, findCoat(step, palette, index, variant), { ...at, alpha: alpha * shown });
      if (isWeapon) drawShade(ctx, at, at.size, palette.dark, 0.35 * shown);
      if (step.glow) drawGlow(ctx, at, at.size * 1.35, palette.body, 0.28 * step.glow * alive * shown * smooth(0, 300, ms));
      draw(Math.floor(stage), 1);
      if (stage % 1) draw(Math.floor(stage) + 1, stage % 1);
    },
  };
});

function findCoat(step: SkinStep, palette: EffectPalette, stage: number, variant: number): HTMLCanvasElement {
  const { pattern, course, on, cover, glow } = step, key = [pattern, course, on, cover, glow, variant, stage, ...Object.values(palette)].join();
  const known = coats.get(key);
  if (known) return known;
  if (coats.size >= MOST_COATS) coats.clear();
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  canvas.width = canvas.height = PX;
  if (ctx) ctx.putImageData(growCoat(ctx.createImageData(PX, PX), step, palette, stage / (STAGES - 1), variant), 0, 0);
  coats.set(key, canvas);
  return canvas;
}

const readHex = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/// Від краю до середини острівця: світний свіжий край, руда кірка, темна виїдена яма.
function growCoat(image: ImageData, { glow, on, ...coat }: SkinStep, palette: EffectPalette, rise: number, variant: number): ImageData {
  const noise = buildNoise(variant * 97 + 11), findDepth = PATTERNS[coat.pattern]({ ...coat, on }, noise, variant), [fresh, crust, pit, steel] = [palette.body, palette.edge, palette.dark, "#9aa3ad"].map(readHex), isWeapon = on === "weapon", alive = glow * mix(1, 0.25, smooth(0.7, 1, rise));
  for (let index = 0; index < PX * PX; index++) {
    const x = (index % PX + 0.5) / PX * 2 - 1, y = (Math.floor(index / PX) + 0.5) / PX * 2 - 1, far = Math.hypot(x, y), body = isWeapon ? measureBlade(x, y) : smooth(1, 0.965, far);
    if (body <= 0) continue;
    const depth = findDepth(x, y, rise), cover = smooth(0, 0.05, depth), brink = smooth(-0.045, 0.01, depth) * smooth(0.075, 0.015, depth) * alive;
    const rough = noise(x * 13, y * 13), slope = noise(x * 13 + 0.35, y * 13 + 0.35) - rough, eaten = smooth(0.05, 0.42, depth + (rough - 0.5) * 0.45), light = 0.78 + noise(x * 5 + 9, y * 5) * 0.5 - slope * 2.1 + smooth(0.07, 0, depth) * 0.25;
    const matter = isWeapon ? Math.max(cover, 0.9) : Math.max(cover * mix(0.5, 0.96, smooth(0.25, 0.6, far)), brink), bare = isWeapon ? 1 - cover : 0;
    for (let channel = 0; channel < 3; channel++) {
      const shade = mix(mix(crust[channel], pit[channel], eaten * 0.82), steel[channel] * (y < 0 ? 1.12 : 0.7), bare) * light;
      image.data[index * 4 + channel] = Math.min(255, mix(shade, fresh[channel], brink));
    }
    image.data[index * 4 + 3] = matter * body * 255;
  }
  return image;
}

/// Клинок уздовж +x: руківʼя, рівні леза й вістря.
const measureBlade = (x: number, y: number) => smooth(0, 0.03, (x < -0.62 ? BLADE_HALF * 0.5 : BLADE_HALF * smooth(1, 0.7, x)) - Math.abs(y)) * smooth(-0.98, -0.94, x) + (Math.abs(x + 0.62) < 0.035 && Math.abs(y) < 0.27 ? 1 : 0);

/// Коли речовина сягає точки: від краю фігури всередину, від голови назовні або врізнобій, але таки від краю.
function findWait(course: SkinStep["course"], x: number, y: number, chance: number): number {
  const inward = 1 - Math.min(1, Math.hypot(x, y));
  return course === "spots" ? chance * 0.35 + inward * 0.4 : (course === "up" ? inward : 1 - inward) * 0.62 + chance * 0.1;
}

const PATTERNS: Record<SkinStep["pattern"], (coat: Coat, noise: ReturnType<typeof buildNoise>, variant: number) => DepthReader> = {
  islands: ({ course, cover, on }, noise, variant) => {
    const random = createRandom(variant * 211 + 5), count = Math.round(12 + cover * 26);
    const isles = Array.from({ length: count }, (_, index) => {
      const turn = index * 2.4 + random(), far = on === "weapon" ? 0 : 0.98 - random() ** 1.7 * 0.62, x = on === "weapon" ? random() * 1.8 - 0.9 : Math.cos(turn) * far, y = on === "weapon" ? (random() - 0.5) * 0.2 : Math.sin(turn) * far;
      return { x, y, wide: (0.09 + random() ** 2 * 0.2) * (0.65 + cover * 0.6), wait: findWait(course, x, y, random()) };
    });
    return (x, y, rise) => {
      const ragged = (noise(x * 4.5 + 3, y * 4.5) - 0.5) * 0.24 + (noise(x * 13, y * 13 + 5) - 0.5) * 0.09;
      return isles.reduce((deepest, isle) => {
        const grown = smooth(0, 0.42, rise - isle.wait);
        return grown ? Math.max(deepest, isle.wide * grown - Math.hypot(x - isle.x, y - isle.y) + ragged * grown) : deepest;
      }, -1);
    };
  },
  veins: ({ course, cover }, noise) => (x, y, rise) => {
    const grown = smooth(0, 0.4, rise - findWait(course, x, y, noise(x * 2 + 30, y * 2))), broad = Math.abs(noise(x * 2.6 + 7, y * 2.6 + 2) - 0.5), fine = Math.abs(noise(x * 5.5 + 17, y * 5.5 + 9) - 0.5) * 1.7;
    return grown ? grown * (0.012 + 0.05 * cover) - Math.min(broad, fine) - 0.02 * (1 - grown) : -1;
  },
  whole: ({ course, cover }, noise) => (x, y, rise) => {
    const wait = findWait(course, x, y, noise(x * 2.2 + 30, y * 2.2 + 4));
    return (rise - wait) * 0.9 - (1 - cover) * noise(x * 3, y * 3) * 0.8 + (noise(x * 5, y * 5) - 0.5) * 0.18;
  },
};
