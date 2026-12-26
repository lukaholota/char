import { Vector3 } from "three";
import type { Dice } from "./mesh-writer";

/// Межі куба від −1 до 1: сколи зрізають його кути й ребра, тож кожна брила опукла й гранчаста.
type Plane = { facing: Vector3; reach: number };
export type Facet = { corners: Vector3[]; facing: Vector3 };

const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/// Сколи, видимі з поля: спереду, збоку й зверху; тил брили сидить у стіні.
const CHIPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [1, 1, 0.6], [-1, 1, 0.6], [0.6, -0.4, 1], [-0.6, 0.5, 1]] as const;

/// z — назовні зі стіни, y — догори.
export function chiselBlock(dice: Dice, chips: number): Facet[] {
  const planes: Plane[] = SIDES.map(([x, y, z]) => ({ facing: new Vector3(x + dice.between(-0.16, 0.16), y + dice.between(-0.12, 0.12), z + dice.between(-0.16, 0.16)).normalize(), reach: dice.between(0.84, 1) }));
  const first = Math.floor(dice.roll() * CHIPS.length);
  for (let chip = 0; chip < chips; chip += 1) {
    const [x, y, z] = CHIPS[(first + chip * 3) % CHIPS.length];
    const facing = new Vector3(x * dice.between(0.6, 1.3), y * dice.between(0.6, 1.3), z * dice.between(0.6, 1.3));
    /// Стільки до найдальшого кута куба: менше за одиницю — і скіл справді його зрізає.
    const farthest = Math.abs(facing.x) + Math.abs(facing.y) + Math.abs(facing.z);
    planes.push({ facing: facing.clone().normalize(), reach: (farthest / facing.length()) * dice.between(0.7, 0.88) });
  }
  return planes.flatMap((plane, own) => {
    /// Тил і низ брили сидять у стіні: їх ніхто не бачить.
    if (plane.facing.z < -0.7 || plane.facing.y < -0.75) return [];
    const corners = planes.reduce((left, cut, index) => (index === own ? left : clip(left, cut)), spread(plane));
    return corners.length > 2 ? [{ corners, facing: plane.facing }] : [];
  });
}

/// Великий квадрат у площині грані; решта площин обріже його до справжніх меж.
function spread({ facing, reach }: Plane): Vector3[] {
  const across = (Math.abs(facing.y) > 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).cross(facing).normalize();
  const along = facing.clone().cross(across);
  return [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([u, v]) => facing.clone().multiplyScalar(reach).addScaledVector(across, u).addScaledVector(along, v));
}

function clip(corners: Vector3[], { facing, reach }: Plane): Vector3[] {
  const over = corners.map((corner) => corner.dot(facing) - reach);
  if (over.every((away) => away <= 0)) return corners;
  const left: Vector3[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const next = (index + 1) % corners.length;
    if (over[index] <= 0) left.push(corners[index]);
    if (over[index] * over[next] < 0) left.push(corners[index].clone().lerp(corners[next], over[index] / (over[index] - over[next])));
  }
  return left;
}
