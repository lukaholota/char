import { createRandom } from "@/rules/map-effects";
import type { SkinStep } from "@/rules/world3d/spells/effect-steps";
import { buildNoise, drawGlow, drawShade, mix, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { findAnchors, findBodyLayer, findHand, type StepPainter } from "./painting";

const PX = 128;
/// Ріст — кілька станів однієї речовини, між якими полотно плавно переходить.
const STAGES = 5;
const MOST_COATS = 60;
const FADE_SHARE = 0.18;
const VARIANTS = 3;
const BLADE_HALF = 0.13;
const coats = new Map<string, HTMLCanvasElement>();

type Matter = NonNullable<SkinStep["matter"]>;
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
  const { pattern, course, on, cover, glow, matter } = step, key = [matter, pattern, course, on, cover, glow, variant, stage, ...Object.values(palette)].join();
  const known = coats.get(key);
  if (known) return known;
  if (coats.size >= MOST_COATS) coats.clear();
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
  canvas.width = canvas.height = PX;
  if (ctx) ctx.putImageData(growCoat(ctx.createImageData(PX, PX), step, palette, stage / (STAGES - 1), variant), 0, 0);
  coats.set(key, canvas);
  return canvas;
}

/// Світло на самій речовині: брила ділиться на площини з тріщинами, кора — на борозни, метал ловить косий блиск.
const SURFACES: Record<Matter, (x: number, y: number, noise: ReturnType<typeof buildNoise>) => number> = {
  skin: (x, y, noise) => { const rough = noise(x * 13, y * 13); return 0.78 + noise(x * 5 + 9, y * 5) * 0.5 - (noise(x * 13 + 0.35, y * 13 + 0.35) - rough) * 2.1; },
  stone: (x, y, noise) => {
    const crack = Math.min(Math.abs(noise(x * 2.3 + 4, y * 2.3) - 0.5), Math.abs(noise(x * 3.7 + 21, y * 3.7 + 8) - 0.5) * 1.6);
    return (0.72 + Math.round(noise(x * 2.6 + 40, y * 2.6) * 5) / 5 * 0.75 + (noise(x * 16, y * 16) - 0.5) * 0.24) * mix(0.28, 1, smooth(0.008, 0.045, crack));
  },
  bark: (x, y, noise) => {
    const turn = Math.atan2(y, x), far = Math.hypot(x, y), ridge = noise(Math.cos(turn) * 7 + far * 0.8, Math.sin(turn) * 7 + 12) + (noise(Math.cos(turn) * 15, Math.sin(turn) * 15 + far * 2.4) - 0.5) * 0.5;
    return mix(0.4, 1.4, smooth(0.34, 0.68, ridge)) * (0.85 + noise(x * 12, y * 12) * 0.3);
  },
  metal: (x, y, noise) => 0.62 + 1.1 * smooth(0.3, 0, Math.abs(x + y + 0.62 + (noise(x * 2, y * 2) - 0.5) * 0.25)) + 0.55 * smooth(0.16, 0, Math.abs(x + y - 0.75)) + (noise(x * 22, y * 3) - 0.5) * 0.12,
  /// Суха шкіра: бляклі плями, посічені дрібними тріщинами.
  aged: (x, y, noise) => {
    const crack = Math.min(Math.abs(noise(x * 4.5 + 11, y * 4.5) - 0.5), Math.abs(noise(x * 6.5 + 31, y * 6.5 + 2) - 0.5));
    return (1.05 + (noise(x * 3, y * 3 + 50) - 0.5) * 0.7) * mix(0.3, 1, smooth(0.006, 0.04, crack));
  },
  flush: (x, y, noise) => 1 + (noise(x * 4 + 25, y * 4) - 0.5) * 0.6,
};
/// Тверда речовина лежить на половині фігури від краю: обличчя лишається своїм. Вік і кров видно й на обличчі, тож вони лише прозорі.
const MIDDLE_COVER: Record<Matter, readonly [least: number, from: number, to: number, most: number]> = { skin: [0.12, 0.45, 0.78, 0.96], stone: [0, 0.42, 0.72, 0.96], bark: [0, 0.42, 0.72, 0.96], metal: [0, 0.42, 0.72, 0.96], aged: [0.34, 0.4, 0.85, 0.8], flush: [0.4, 0.2, 0.9, 0.55] };

const readHex = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/// Від краю до середини острівця: світний свіжий край, руда кірка, темна виїдена яма.
function growCoat(image: ImageData, { glow, on, matter: kind = "skin", ...coat }: SkinStep, palette: EffectPalette, rise: number, variant: number): ImageData {
  const noise = buildNoise(variant * 97 + 11), findDepth = PATTERNS[coat.pattern]({ ...coat, on }, noise, variant), isFlush = kind === "flush", [fresh, crust, pit, steel] = [palette.body, isFlush ? palette.body : palette.edge, palette.dark, "#9aa3ad"].map(readHex), isWeapon = on === "weapon", isHard = kind !== "skin", [leastCover, coverFrom, coverTo, mostCover] = MIDDLE_COVER[kind], alive = glow * mix(1, 0.25, smooth(0.7, 1, rise));
  for (let index = 0; index < PX * PX; index++) {
    const x = (index % PX + 0.5) / PX * 2 - 1, y = (Math.floor(index / PX) + 0.5) / PX * 2 - 1, far = Math.hypot(x, y), body = isWeapon ? measureBlade(x, y) : smooth(1, 0.965, far);
    if (body <= 0) continue;
    const depth = findDepth(x, y, rise), cover = smooth(0, 0.05, depth), brink = smooth(-0.045, 0.01, depth) * smooth(0.075, 0.015, depth) * alive;
    const eaten = isFlush ? 0 : isHard ? 0.25 : smooth(0.05, 0.42, depth + (noise(x * 13, y * 13) - 0.5) * 0.45), light = SURFACES[kind](x, y, noise) + smooth(0.07, 0, depth) * 0.25;
    const matter = isWeapon ? Math.max(cover, 0.9) : Math.max(cover * mix(leastCover, mostCover, smooth(coverFrom, coverTo, far + (isHard ? (noise(x * 4 + 60, y * 4) - 0.5) * 0.5 : 0))), brink), bare = isWeapon ? 1 - cover : 0;
    for (let channel = 0; channel < 3; channel++) {
      const shade = mix(mix(crust[channel], pit[channel], eaten * 0.82), steel[channel] * (y < 0 ? 1.12 : 0.7), bare) * light;
      image.data[index * 4 + channel] = Math.min(255, mix(shade, fresh[channel], brink));
    }
    image.data[index * 4 + 3] = matter * body * 255;
  }
  return image;
}

const wrapLane = (value: number) => value - Math.floor(value);

/// Клинок уздовж +x: руківʼя, рівні леза й вістря.
const measureBlade = (x: number, y: number) => smooth(0, 0.03, (x < -0.62 ? BLADE_HALF * 0.5 : BLADE_HALF * smooth(1, 0.7, x)) - Math.abs(y)) * smooth(-0.98, -0.94, x) + (Math.abs(x + 0.62) < 0.035 && Math.abs(y) < 0.27 ? 1 : 0);

/// Коли речовина сягає точки: від краю фігури всередину, від голови назовні або врізнобій, але таки від краю.
function findWait(course: SkinStep["course"], x: number, y: number, chance: number): number {
  const inward = 1 - Math.min(1, Math.hypot(x, y));
  if (course === "hand") return Math.hypot(x - PRINT.x, y - PRINT.y) * 0.5 + chance * 0.15;
  return course === "spots" ? chance * 0.35 + inward * 0.4 : (course === "up" ? inward : 1 - inward) * 0.62 + chance * 0.1;
}

/// Відбиток долоні на грудях: пʼять пальців угору, нижче від обличчя.
const PRINT = { x: 0.08, y: 0.55, size: 0.3 };
const FINGERS = [[-0.62, -0.1, -2.75], [-0.42, -0.72, -1.95], [-0.08, -0.86, -1.62], [0.26, -0.8, -1.35], [0.56, -0.56, -1.05]] as const;
function measureHandprint(x: number, y: number): number {
  const [px, py] = [(x - PRINT.x) / PRINT.size, (y - PRINT.y) / PRINT.size];
  const fingers = FINGERS.map(([rootX, rootY, turn]) => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)], along = Math.min(0.72, Math.max(0, (px - rootX * 0.75) * cos + (py - rootY * 0.45) * sin));
    return 0.15 - Math.hypot(px - rootX * 0.75 - cos * along, py - rootY * 0.45 - sin * along);
  });
  return Math.max(0.56 - Math.hypot(px, py * 0.92), ...fingers) * PRINT.size;
}

const SCALE_ROWS = 9;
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
    const vein = grown ? grown * (0.012 + 0.05 * cover) - Math.min(broad, fine) - 0.02 * (1 - grown) : -1;
    return course === "hand" ? Math.max(vein, measureHandprint(x, y) - 0.12 * smooth(0.12, 0, rise) - (noise(x * 14, y * 14) - 0.4) * 0.05) : vein;
  },
  /// Повʼязка натікає на очі з обох скронь, а нижче повзе патьоками.
  blindfold: (_, noise) => (x, y, rise) => {
    const poured = smooth(0, 0.45, rise) * 1.05 - (1 - Math.abs(x)), band = Math.min(poured, 0.2 - Math.abs(y + 0.12 + x * 0.06) + (noise(x * 6, y * 6) - 0.5) * 0.1);
    const lane = Math.abs(wrapLane(x * 2.6 + 0.3) - 0.5) / 2.6, long = noise(Math.floor(x * 2.6 + 0.3) * 3.7 + 2, 5) * 1.3 * smooth(0.35, 1, rise), drip = y > -0.12 ? Math.min(0.075 - lane, long - (y + 0.05)) : -1;
    return Math.max(band * 2.2, drip * 3);
  },
  /// Луска лягає рядами внапуск від країв плечей; обличчя посередині лишається своїм.
  scales: ({ cover }, noise) => (x, y, rise) => {
    const far = Math.hypot(x, y), row = (1 - far) * SCALE_ROWS, line = Math.floor(row), wait = line / SCALE_ROWS + noise(x * 3 + 8, y * 3) * 0.12, grown = smooth(wait, wait + 0.2, rise * mix(0.5, 0.85, cover));
    if (!grown || far < 0.42) return -1;
    const across = wrapLane(Math.atan2(y, x) / Math.PI * (SCALE_ROWS + 3) + line % 2 * 0.5) - 0.5, down = row - line;
    return (0.44 - Math.hypot(across, (1 - down) * 0.55)) * grown * 0.7 - 0.03;
  },
  whole: ({ course, cover }, noise) => (x, y, rise) => {
    const wait = findWait(course, x, y, noise(x * 2.2 + 30, y * 2.2 + 4));
    return (rise - wait) * 0.9 - (1 - cover) * noise(x * 3, y * 3) * 0.8 + (noise(x * 5, y * 5) - 0.5) * 0.18;
  },
};
