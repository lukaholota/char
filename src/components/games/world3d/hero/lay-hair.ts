import { Matrix4, Vector3, type BufferGeometry } from "three";

/// Під капелюхом чи каптуром волосся вище лінії above не виходить за цей еліпсоїд.
export type HairPress = { center: number[]; radii: number[]; above: number };
/// Як далеко від осі шиї виступає вбрання: рядки за висотою згори вниз, стовпці довкола шиї.
export type ClothReach = Float32Array;

const PRESS_EDGE = 0.02;
const [TOP, STEP, ROWS, COLUMNS] = [0.68, 0.01, 34, 48];
const AXIS_BACK = 0.012;
const LIFT = 0.003;
/// Чим більше, тим м'якше пасма розпушуються над тканиною замість злипнутися в один шар.
const SOFT = 0.007;

export function pressStrands(spots: Float32Array, { center, radii, above }: HairPress) {
  for (let at = 0; at < spots.length; at += 4) {
    const share = clampShare((spots[at + 1] - above) / PRESS_EDGE + 1);
    if (!share) continue;
    const far = Math.hypot(...radii.map((radius, axis) => (spots[at + axis] - center[axis]) / radius));
    if (far > 1) for (let axis = 0; axis < 3; axis += 1) spots[at + axis] += (center[axis] - spots[at + axis]) * (1 - 1 / far) * share;
  }
}

/// place — матриця, що ставить простір голови на це тіло.
export function measureCloth(cloth: BufferGeometry, place: Matrix4): ClothReach {
  const [position, index] = [cloth.getAttribute("position"), cloth.getIndex()!];
  const back = place.clone().invert();
  const [low, high] = [TOP - ROWS * STEP, TOP].map((y) => new Vector3(0, y, 0).applyMatrix4(place).y);
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const reach = new Float32Array(ROWS * COLUMNS);
  for (let face = 0; face < index.count; face += 3) {
    const isFar = [0, 1, 2].every((at) => { const y = position.getY(index.getX(face + at)); return y > high || y < low; });
    if (isFar) continue;
    corners.forEach((corner, at) => corner.fromBufferAttribute(position, index.getX(face + at)).applyMatrix4(back));
    markFace(reach, corners);
  }
  return softenReach(reach);
}

/// Пасма нижче підборіддя лягають на вбрання спереду й ззаду; на плечах їх тримає сама зачіска.
export function layStrands(spots: Float32Array, reach: ClothReach) {
  for (let at = 0; at < spots.length; at += 4) {
    const row = (TOP - spots[at + 1]) / STEP - 0.5;
    if (row <= 0) continue;
    const [x, z] = [spots[at], spots[at + 2] + AXIS_BACK];
    const far = Math.hypot(x, z);
    const aside = Math.abs(x) / (far || 1);
    const share = clampShare((0.88 - aside) / 0.35);
    const cloth = readReach(reach, row, findColumn(x, z)) + LIFT;
    const laid = cloth + SOFT * Math.log1p(Math.exp(Math.min(40, (far - cloth) / SOFT)));
    /// Далекий виступ — це плече, а не комір: на ньому пасмо лежить так, як його вклала зачіска.
    const push = (laid - far) * share * clampShare((0.065 - laid + far) / 0.03);
    const grown = 1 + push / (far || 1);
    spots[at] = x * grown;
    spots[at + 2] = z * grown - AXIS_BACK;
  }
}

const clampShare = (value: number) => Math.min(1, Math.max(0, value));
const findColumn = (x: number, z: number) => ((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * COLUMNS;

function markFace(reach: ClothReach, [a, b, c]: Vector3[]) {
  const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.006));
  for (let i = 0; i <= steps; i += 1) for (let j = 0; j <= steps - i; j += 1) {
    const [u, v, w] = [i / steps, j / steps, (steps - i - j) / steps];
    const [x, y, z] = [a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w + AXIS_BACK];
    const row = Math.floor((TOP - y) / STEP);
    if (row < 0 || row >= ROWS) continue;
    const cell = row * COLUMNS + (Math.floor(findColumn(x, z)) % COLUMNS);
    reach[cell] = Math.max(reach[cell], Math.hypot(x, z));
  }
}

/// Нижче найширшого місця волосся звисає прямо, тож виступ тягнеться донизу.
function softenReach(reach: ClothReach): ClothReach {
  for (let cell = COLUMNS; cell < reach.length; cell += 1) reach[cell] = Math.max(reach[cell], reach[cell - COLUMNS]);
  return reach.map((_, cell) => {
    const [row, column] = [Math.floor(cell / COLUMNS), cell % COLUMNS];
    return (readReach(reach, row, column - 0.5) + readReach(reach, row, column + 1.5) + 2 * reach[cell]) / 4;
  });
}

function readReach(reach: ClothReach, row: number, column: number): number {
  const [low, side] = [Math.min(ROWS - 1, Math.floor(row)), Math.floor(column - 0.5 + COLUMNS)];
  const [down, along] = [Math.min(1, row - low), column - 0.5 + COLUMNS - side];
  const read = (r: number, c: number) => reach[Math.min(ROWS - 1, r) * COLUMNS + (c % COLUMNS)];
  return (read(low, side) * (1 - along) + read(low, side + 1) * along) * (1 - down) + (read(low + 1, side) * (1 - along) + read(low + 1, side + 1) * along) * down;
}
