import { toViewPoint } from "./game-grid";
import type { TokenPosition } from "./game-map";
import { STROKE_SIZE, TERRAIN_REACH, type TerrainItem } from "./map-terrain";
import { findBox, toShare } from "./map-terrain-geometry";
import type { TokenTransform } from "./token-transform";

export type Place = (point: TokenPosition) => TokenPosition;
/// scale — у скільки разів міняються довжини: заокруглення й ширина мазка.
export type Travel = { place: Place; scale: number };

/// Оберт і розмір навколо середини фігури; мапа не квадратна, тож рахуємо в одиницях шару.
export function buildTravel(points: readonly TokenPosition[], { rotation, scale }: TokenTransform, aspect: number): Travel {
  const { left, top, right, bottom } = findBox(points.map((point) => toViewPoint(point, aspect)));
  const [centerX, centerY] = [(left + right) / 2, (top + bottom) / 2];
  const factor = scale / 100;
  const angle = (rotation * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle) * factor, Math.sin(angle) * factor];
  const place: Place = (point) => {
    const at = toViewPoint(point, aspect);
    const [x, y] = [at.x - centerX, at.y - centerY];
    return toShare({ x: centerX + x * cos - y * sin, y: centerY + x * sin + y * cos }, aspect);
  };
  return { place, scale: factor };
}

const hold = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, value));

/// Товщина стін лишається: більша кімната не має товщих стін.
export function moveItem<Item extends TerrainItem>(item: Item, { place, scale }: Travel): Item {
  const points = item.points.map(place);
  if (item.kind === "room") return { ...item, points, corners: item.corners.map((radius) => hold(radius * scale, { min: 0, max: 1 })) };
  if (item.kind === "stroke") return { ...item, points: points.map(({ x, y }) => ({ x: hold(x, TERRAIN_REACH), y: hold(y, TERRAIN_REACH) })), size: hold(item.size * scale, STROKE_SIZE) };
  return { ...item, points };
}

export const isWithinReach = ({ points }: TerrainItem) => points.every((point) => [point.x, point.y].every((value) => value >= TERRAIN_REACH.min && value <= TERRAIN_REACH.max));
