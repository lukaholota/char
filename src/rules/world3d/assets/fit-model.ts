import { z } from "zod";
import { ASSET_LIMITS, AssetRefusal, type AssetPurpose } from "./limits";
import { multiplyTurns, turnVector, type Turn, type Vector } from "./matrix";
import { listShapes, type FlatPart } from "./read-part";

const quarter = z.number().int().min(0).max(3);
const fit = z.object({
  /// Чверті оберту: tilt — навколо осі X (модель лежить), yaw — навколо вертикалі (дивиться не туди).
  tilt: quarter, yaw: quarter,
  /// null — розмір із файлу, де одиниця — метр.
  heightMm: z.number().int().min(10).max(120_000).nullable(),
  /// base — стоїть на підлозі, center — навколо середини, file — як у файлі: для зброї це точка хвату.
  pivot: z.enum(["base", "center", "file"]),
  /// own — рухи з файла, library — рухи кімнати (лише для людського скелета). Без значення вирішуємо за назвами рухів.
  motion: z.enum(["own", "library"]).optional(),
});
export type AssetFit = z.infer<typeof fit>;
export const DEFAULT_FITS: Record<AssetPurpose, AssetFit> = {
  prop: { tilt: 0, yaw: 0, heightMm: null, pivot: "base" }, gear: { tilt: 0, yaw: 0, heightMm: null, pivot: "file" },
  creature: { tilt: 0, yaw: 0, heightMm: null, pivot: "base" }, character: { tilt: 0, yaw: 0, heightMm: 1800, pivot: "base" },
};

export function parseAssetFit(raw: unknown): AssetFit | null {
  const parsed = fit.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export type Bounds = { min: Vector; max: Vector };

export function findBounds(parts: readonly FlatPart[]): Bounds {
  const bounds: Bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const { positions, indices } of parts) {
    for (const index of indices) for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[index * 3 + axis];
      if (value < bounds.min[axis]) bounds.min[axis] = value;
      if (value > bounds.max[axis]) bounds.max[axis] = value;
    }
  }
  return bounds;
}
export const findSize = ({ min, max }: Bounds) => max.map((value, axis) => value - min[axis]) as Vector;

const QUARTER = Math.SQRT1_2;
const TILTS: readonly Turn[] = [[0, 0, 0, 1], [QUARTER, 0, 0, QUARTER], [1, 0, 0, 0], [-QUARTER, 0, 0, QUARTER]];
const YAWS: readonly Turn[] = [[0, 0, 0, 1], [0, QUARTER, 0, QUARTER], [0, 1, 0, 0], [0, -QUARTER, 0, QUARTER]];

/// Ставить модель як слід: обертає чвертями, підганяє висоту, пересуває початок координат. heads — кістки, які рухаються разом із нею. Повертає те саме як перетворення вузла.
export function fitModel(parts: readonly FlatPart[], heads: readonly Vector[], { tilt, yaw, heightMm, pivot }: AssetFit): { move: Vector; turn: Turn; scale: Vector } {
  const turnPoint = (spot: Vector) => turnVector(YAWS[yaw], turnVector(TILTS[tilt], spot));
  if (tilt || yaw) for (const { positions, normals } of parts.flatMap(listShapes)) for (const values of [positions, normals]) for (let at = 0; at < values.length; at += 3) values.set(turnPoint([values[at], values[at + 1], values[at + 2]]), at);
  const bounds = findBounds(parts);
  const size = findSize(bounds);
  const scale = heightMm === null || size[1] <= 0 ? 1 : heightMm / 1000 / size[1];
  const middle = bounds.min.map((value, axis) => (value + bounds.max[axis]) / 2);
  const origin = pivot === "file" ? [0, 0, 0] : [middle[0], pivot === "base" ? bounds.min[1] : middle[1], middle[2]];
  requireRealSize(size.map((value) => value * scale), heightMm !== null);
  for (const { positions } of parts.flatMap(listShapes)) for (let at = 0; at < positions.length; at += 1) positions[at] = (positions[at] - origin[at % 3]) * scale;
  for (const head of heads) for (let axis = 0; axis < 3; axis += 1) head[axis] = (head[axis] - origin[axis]) * scale;
  return { move: origin.map((value) => -value * scale) as Vector, turn: multiplyTurns(YAWS[yaw], TILTS[tilt]), scale: [scale, scale, scale] };
}

function requireRealSize(size: readonly number[], isHeightSet: boolean) {
  const longest = Math.max(...size);
  const { longestMeters, shortestMeters } = ASSET_LIMITS;
  if (longest <= longestMeters && longest >= shortestMeters) return;
  const measured = longest > longestMeters ? `${Math.round(longest)} м, а можна до ${longestMeters} м` : `менша за ${shortestMeters * 1000} мм`;
  throw new AssetRefusal(`Найдовша сторона моделі — ${measured}. ${isHeightSet ? "Вкажіть іншу висоту." : "Вкажіть висоту моделі або застосуйте масштаб у Blender: Ctrl+A."}`);
}
