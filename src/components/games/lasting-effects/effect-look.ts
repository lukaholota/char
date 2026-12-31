import { findDrawingHex, type SceneDrawingView } from "@/rules/game-drawings";
import type { LastingEffect } from "@/rules/lasting-effects";
import { buildEffectGround, type EffectGround } from "@/rules/map-effects";
import { mixColors, type EffectPalette } from "../cast-effects/effect-brushes";

/// Усе, що не змінюється між кадрами. Довжини — в одиницях мапи (її ширина — 100).
export type PreparedEffect = { effect: LastingEffect; ground: EffectGround; palette: EffectPalette; seed: number; alpha: number };
/// detail від 0 до 1: скільки дрібного домальовувати, коли ефектів на екрані багато.
export type PaintEffect = (ctx: CanvasRenderingContext2D, prepared: PreparedEffect, ms: number, detail: number) => void;

export const pickByLevel = (level: number, values: readonly [number, number, number, number, number]) => values[level - 1];

const isWarm = (hex: string) => parseInt(hex.slice(1, 3), 16) > parseInt(hex.slice(5, 7), 16) * 1.3;

/// Який би колір не вибрали, серцевина лишається майже білою, а край — темнішим за вибраний.
function buildPalette(hex: string, kind: LastingEffect["kind"]): EffectPalette {
  const warm = isWarm(hex);
  const paleness = kind === "lightning" ? 0.55 : warm ? 0.42 : 0.2;
  return {
    core: mixColors(hex, warm ? "#fff6d2" : "#ffffff", 0.86),
    body: mixColors(hex, warm && kind === "fire" ? "#ffc53d" : "#ffffff", paleness),
    edge: mixColors(hex, warm ? "#a81505" : "#02081c", warm ? 0.48 : 0.45),
    dark: mixColors(hex, "#0a0604", 0.84),
  };
}

export function prepareEffect(drawing: SceneDrawingView, effect: LastingEffect, aspect: number): PreparedEffect {
  const seed = Math.abs(drawing.id) + 1;
  const ground = buildEffectGround(drawing, aspect, seed);
  ground.marks.sort((left, right) => left.y - right.y);
  return { effect, ground, palette: buildPalette(findDrawingHex(drawing.color), effect.kind), seed, alpha: drawing.isHidden ? 0.5 : 1 };
}
