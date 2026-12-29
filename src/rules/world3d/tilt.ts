import type { PropNode, PropTilt } from "./nodes";
import { toRadians, type Vec3Mm } from "./units";

export const TILT_LIMIT = 90;
type Range = [low: number, high: number];
export type Reach = { x: Range; y: Range; z: Range };

const spin = (a: number, b: number, degrees: number): [number, number] => {
  const [cos, sin] = [Math.cos(toRadians(degrees)), Math.sin(toRadians(degrees))];
  return [a * cos - b * sin, a * sin + b * cos];
};

/// Форма нахиляється навколо своєї опори: спершу крен навколо Z, тоді тангаж навколо X, і лише потім поворот вузла.
export function tiltPoint(tilt: PropTilt | undefined, point: Vec3Mm): Vec3Mm {
  if (!tilt) return point;
  const [x, up] = spin(point[0], point[1], tilt.roll);
  const [y, z] = spin(up, point[2], tilt.pitch);
  return [x, y, z];
}

export function untiltPoint(tilt: PropTilt | undefined, point: Vec3Mm): Vec3Mm {
  if (!tilt) return point;
  const [up, z] = spin(point[1], point[2], -tilt.pitch);
  const [x, y] = spin(point[0], up, -tilt.roll);
  return [x, y, z];
}

const listCorners = ([width, height, depth]: Vec3Mm): Vec3Mm[] =>
  [-width / 2, width / 2].flatMap((x) => [0, height].flatMap((y) => [-depth / 2, depth / 2].map((z): Vec3Mm => [x, y, z])));

export const listTiltedCorners = (size: Vec3Mm, tilt: PropTilt): Vec3Mm[] => listCorners(size).map((corner) => tiltPoint(tilt, corner));

/// Вертикальна коробка навколо форми в осях вузла, рахуючи від його опори.
export function findPropReach(size: Vec3Mm, tilt?: PropTilt): Reach {
  const [width, height, depth] = size;
  if (!tilt) return { x: [-width / 2, width / 2], y: [0, height], z: [-depth / 2, depth / 2] };
  const corners = listTiltedCorners(size, tilt);
  const findRange = (axis: 0 | 1 | 2): Range => {
    const values = corners.map((corner) => corner[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  return { x: findRange(0), y: findRange(1), z: findRange(2) };
}

const cleanAngle = (degrees: number) => Math.round(Math.min(TILT_LIMIT, Math.max(-TILT_LIMIT, degrees)) * 10) / 10 || 0;

export function setTilt(node: PropNode, { pitch, roll }: PropTilt): PropNode {
  const { tilt: _, ...upright } = node;
  const tilt = { pitch: cleanAngle(pitch), roll: cleanAngle(roll) };
  return tilt.pitch || tilt.roll ? { ...upright, tilt } : upright;
}

/// Нахил, за якого верх предмета дивиться вздовж нормалі, заданої в осях вузла.
export function findSlopeTilt([x, y, z]: Vec3Mm): PropTilt {
  const toDegrees = (radians: number) => (radians * 180) / Math.PI;
  return { pitch: toDegrees(Math.atan2(z, y)), roll: -toDegrees(Math.asin(Math.max(-1, Math.min(1, x)))) };
}
