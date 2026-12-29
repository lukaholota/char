import { buildColorMatrix } from "@/rules/color-matrix";
import type { ObjectAppearance } from "@/rules/game-objects";
import type { PropModel } from "../props";

type Rgb = [number, number, number];
/// dye — барва, з якою модель приходить, shade — на що її множить сама поверхня; обидві лінійні.
type Dye = { dye: Rgb; shade: Rgb };

const WOOL: Rgb = [0.73, 0.73, 0.73];
/// Лише моделі, де фарбується сама тканина, рідина чи однотонна річ: дерево й метал решти tint зіпсував би.
const DYES: Partial<Record<PropModel, Dye>> = {
  bed: { dye: [0.42, 0.12, 0.1], shade: WOOL },
  armchair: { dye: [0.08, 0.115, 0.055], shade: WOOL },
  bedroll: { dye: [0.2, 0.22, 0.14], shade: [0.29, 0.29, 0.29] },
  crystalCluster: { dye: [0.34, 0.72, 0.8], shade: [0.6, 0.6, 0.6] },
  openBarrel: { dye: [0.075, 0.102, 0.108], shade: [0.82, 0.75, 0.58] },
  openSack: { dye: [0.35, 0.42, 0.05], shade: [0.82, 0.75, 0.58] },
  grainSack: { dye: [0.46, 0.32, 0.13], shade: [0.82, 0.75, 0.58] },
  safe: { dye: [0.039, 0.039, 0.038], shade: [0.9, 0.9, 0.9] },
  stalagmite: { dye: [1.12, 1.03, 0.94], shade: [0.2, 0.18, 0.16] },
};
const GAMMA = 2.2;
const LEAST_SHIFT = 0.15;
/// Втричі темніше — вже інша річ: смола, а не вода; земля, а не зерно.
const FAR_DARKER = 3;

/// color — барва середини картинки, 0xRRGGBB. undefined — модель не фарбується або й без того схожа: трохи темніша чи світліша не рахується.
export function findObjectTint(model: PropModel, color: number, appearance?: ObjectAppearance): number | undefined {
  const own = DYES[model];
  if (!own) return undefined;
  const seen = changeLook([color >> 16, (color >> 8) & 255, color & 255].map((part) => part / 255) as Rgb, appearance);
  const plain = own.dye.map((part, index) => (part * own.shade[index]) ** (1 / GAMMA)) as Rgb;
  if (findShift(seen, plain) < LEAST_SHIFT && Math.max(...seen) * FAR_DARKER > Math.max(...plain)) return undefined;
  return seen.map((part, index) => Math.round(clampShare(part / own.shade[index] ** (1 / GAMMA)) * 255)).reduce((hex, part) => hex * 256 + part, 0);
}

const clampShare = (value: number) => Math.min(1, Math.max(0, value));

/// Наскільки різняться відтінок і насиченість, без яскравості.
function findShift(one: Rgb, other: Rgb): number {
  const [a, b] = [one, other].map((color) => color.map((part) => part / Math.max(...color, 0.001)));
  return Math.max(...a.map((part, index) => Math.abs(part - b[index])));
}

/// Повзунки «Вигляду» 2D-предмета в тому ж порядку, що й CSS-фільтр на мапі.
function changeLook(color: Rgb, appearance?: ObjectAppearance): Rgb {
  if (!appearance) return color;
  const [red, green, blue] = color.map((part) => clampShare((clampShare((part * appearance.brightness) / 100) - 0.5) * (appearance.contrast / 100) + 0.5));
  const matrix = buildColorMatrix((appearance.hue * Math.PI) / 180, 1);
  return [0, 3, 6].map((row) => clampShare(matrix[row] * red + matrix[row + 1] * green + matrix[row + 2] * blue)) as Rgb;
}
