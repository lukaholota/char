/// Світ зберігається в цілих міліметрах, фут рахуємо в десятих частках міліметра, щоб похибка не росла з кожним кроком.
export type Vec3Mm = readonly [x: number, y: number, z: number];

const TENTH_MM_PER_FOOT = 3048;
export const MM_PER_FOOT = TENTH_MM_PER_FOOT / 10;
export const CHUNK_MM = 32_000;

export const toMm = (feet: number) => Math.round((feet * TENTH_MM_PER_FOOT) / 10);
export const toFeet = (mm: number) => (mm * 10) / TENTH_MM_PER_FOOT;
export const roundVec = ([x, y, z]: Vec3Mm): Vec3Mm => [Math.round(x), Math.round(y), Math.round(z)];
export const findDistanceMm = (a: Vec3Mm, b: Vec3Mm) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const findFlatDistanceMm = (a: Vec3Mm, b: Vec3Mm) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/// Цілі фути, які бачить людина: від них же рахують кубики падіння, щоб «10 фт» не означали нуля.
export const toShownFeet = (mm: number) => Math.round(toFeet(mm));
export const formatFeet = (mm: number) => `${toShownFeet(mm)} фт`;
export const findChunk = (mm: number) => Math.floor(mm / CHUNK_MM);
export const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/// Поворот навколо осі Y: додатний кут веде +Z до +X, як у three.js.
export function rotateFlat(x: number, z: number, yaw: number): { x: number; z: number } {
  const cos = Math.cos(toRadians(yaw));
  const sin = Math.sin(toRadians(yaw));
  return { x: x * cos + z * sin, z: z * cos - x * sin };
}

export function placeLocal(at: Vec3Mm, yaw: number, local: Vec3Mm): Vec3Mm {
  const turned = rotateFlat(local[0], local[2], yaw);
  return [at[0] + turned.x, at[1] + local[1], at[2] + turned.z];
}
