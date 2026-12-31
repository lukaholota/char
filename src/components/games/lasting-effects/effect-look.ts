import { findDrawingHex, type SceneDrawingView } from "@/rules/game-drawings";
import type { LastingEffect } from "@/rules/lasting-effects";
import { buildEffectGround, type EffectGround } from "@/rules/map-effects";
import { mixColors, type EffectPalette } from "../cast-effects/effect-brushes";

/// Усе, що не змінюється між кадрами. Довжини — в одиницях мапи (її ширина — 100).
export type PreparedEffect = { effect: LastingEffect; ground: EffectGround; palette: EffectPalette; flameColors: readonly string[]; seed: number; alpha: number };
/// detail від 0 до 1: скільки дрібного домальовувати, коли ефектів на екрані багато.
/// mayPrepare — чи можна в цьому кадрі робити важку одноразову підготовку; true у відповідь — зроблено.
export type PaintEffect = (ctx: CanvasRenderingContext2D, prepared: PreparedEffect, ms: number, detail: number, mayPrepare: boolean) => boolean;

export const pickByLevel = (level: number, values: readonly [number, number, number, number, number]) => values[level - 1];

const isWarm = (hex: string) => parseInt(hex.slice(1, 3), 16) > parseInt(hex.slice(5, 7), 16) * 1.3;

const readChannels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const isPale = (hex: string) => Math.min(...readChannels(hex)) > 200;
const isDark = (hex: string) => Math.max(...readChannels(hex)) < 60;

/// Який би колір не вибрали, серцевина лишається майже білою, а край — темнішим за вибраний.
function buildPalette(hex: string, kind: LastingEffect["kind"]): EffectPalette {
  if (kind === "fire" && isPale(hex)) return { core: "#ffffff", body: mixColors(hex, "#7f96c2", 0.5), edge: mixColors(hex, "#27365c", 0.72), dark: "#141a2b" };
  if (kind === "fire" && isDark(hex)) return { core: mixColors(hex, "#a996d6", 0.7), body: mixColors(hex, "#6a5a8c", 0.42), edge: mixColors(hex, "#1a1622", 0.7), dark: "#000000" };
  const warm = isWarm(hex);
  const paleness = kind === "lightning" ? 0.55 : warm ? 0.42 : 0.2;
  return {
    core: mixColors(hex, warm ? (kind === "fire" ? "#fff0ae" : "#fff6d2") : "#ffffff", 0.86),
    body: mixColors(hex, warm && kind === "fire" ? "#ffc53d" : "#ffffff", paleness),
    edge: mixColors(hex, warm ? "#a81505" : "#02081c", warm ? 0.48 : 0.45),
    dark: mixColors(hex, "#0a0604", 0.84),
  };
}

/// Від кінчиків полумʼя до серцевини; темний вогонь світиться навпаки — лише рваним краєм.
const buildFlameColors = ({ core, body, edge, dark }: EffectPalette, isDarkFire: boolean) => isDarkFire
  ? [edge, core, mixColors(body, edge, 0.4), mixColors(edge, dark, 0.4), dark, dark, dark, dark]
  : [mixColors(edge, dark, 0.7), mixColors(edge, dark, 0.35), edge, body, mixColors(body, core, 0.6), mixColors(core, "#ffffff", 0.3)];

export function prepareEffect(drawing: SceneDrawingView, effect: LastingEffect, aspect: number): PreparedEffect {
  const seed = Math.abs(drawing.id) + 1;
  const ground = buildEffectGround(drawing, aspect, seed);
  ground.marks.sort((left, right) => left.y - right.y);
  const hex = findDrawingHex(drawing.color);
  const palette = buildPalette(hex, effect.kind);
  return { effect, ground, palette, flameColors: buildFlameColors(palette, isDark(hex)), seed, alpha: drawing.isHidden ? 0.5 : 1 };
}
