import { Matrix4, Vector3, type BufferGeometry } from "three";

/// Під капелюхом чи каптуром волосся вище лінії above не виходить за цей еліпсоїд.
export type HairPress = { center: number[]; radii: number[]; above: number };
/// Як далеко від осі шиї виступає вбрання: рядки за висотою від top униз, стовпці довкола шиї.
export type ClothReach = { top: number; cells: Float32Array };

const PRESS_EDGE = 0.02;
const [TOP, STEP, ROWS, COLUMNS] = [0.68, 0.01, 34, 48];
/// Стійкий комір ззаду сягає вище за підборіддя: широкі картки міряють його до самого краю.
export const COLLAR_TOP = 0.74;
/// Рядки картки рідкі, тож вона виходить назовні трохи вище краю, щоб ребро не зрізало його.
const COLLAR_RISE = 2;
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
export function* measureCloth(cloth: BufferGeometry, place: Matrix4, top = TOP): Generator<void, ClothReach> {
  const [position, index] = [cloth.getAttribute("position"), cloth.getIndex()!];
  const back = place.clone().invert();
  const [low, high] = [top - ROWS * STEP, top].map((y) => new Vector3(0, y, 0).applyMatrix4(place).y);
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  const reach = { top, cells: new Float32Array(ROWS * COLUMNS) };
  for (let face = 0; face < index.count; face += 3) {
    if (face % (STEP_FACES * 3) === 0) yield;
    const isFar = [0, 1, 2].every((at) => { const y = position.getY(index.getX(face + at)); return y > high || y < low; });
    if (isFar) continue;
    corners.forEach((corner, at) => corner.fromBufferAttribute(position, index.getX(face + at)).applyMatrix4(back));
    markFace(reach, corners);
  }
  return softenReach(reach);
}

/// Пасма нижче підборіддя лягають на вбрання спереду й ззаду; на плечах їх тримає сама зачіска.
export function layStrands(spots: Float32Array, reach: ClothReach, backReach = 0) {
  for (let at = 0; at < spots.length; at += 4) {
    const row = (reach.top - spots[at + 1]) / STEP - 0.5 + (backReach && COLLAR_RISE);
    if (row <= 0) continue;
    const [x, z] = [spots[at], spots[at + 2] + AXIS_BACK];
    const far = Math.hypot(x, z);
    const aside = Math.abs(x) / (far || 1);
    const share = clampShare((0.88 - aside) / 0.35);
    const cloth = readReach(reach, row, findColumn(x, z)) + LIFT;
    const laid = cloth + SOFT * Math.log1p(Math.exp(Math.min(40, (far - cloth) / SOFT)));
    /// Далекий виступ — це плече, а не комір: на ньому пасмо лежить так, як його вклала зачіска.
    const push = (laid - far) * share * clampShare((0.065 + (z < 0 ? backReach * share : 0) - laid + far) / 0.03);
    const grown = 1 + push / (far || 1);
    spots[at] = x * grown;
    spots[at + 2] = z * grown - AXIS_BACK;
  }
}

/// Убір зсередини: найвужче місце за висотою й напрямком, а edges — де він за напрямком перестає облягати голову: нижній край шолома й каптура, початок крис капелюха.
export type Lid = { radii: Float32Array; edges: Float32Array };
const [LID_LOW, LID_ROWS, LID_COLUMNS, LID_AHEAD] = [0.56, 36, 24, 0.02];
/// Окуляри на чолі тримає ремінець: тімені вони не накривають, тож волосся під ними не ховаємо.
const CROWN_HOLE = 0.04;
/// Усе, що ширше за найвужче місце на стільки, — уже криси.
const [HEAD_TOP, SNUG] = [0.85, 0.03];
const [LID_GAP, LID_SOFT, LID_THICK, FLARE] = [0.006, 0.003, 0.008, 1.1];
/// Попереду цієї межі чубчик і скроні лишаються на видноті; за нею волосся під убором ховається в голову.
const [TEMPLE, TEMPLE_EDGE, HIDDEN] = [0.045, 0.03, 0.02];

export function measureLid(rests: Float32Array): Lid | null {
  const radii = new Float32Array(LID_ROWS * LID_COLUMNS).fill(Infinity);
  const narrowest = new Float32Array(LID_COLUMNS).fill(Infinity);
  const edges = new Float32Array(LID_COLUMNS).fill(Infinity);
  let hole = Infinity;
  const measure = (at: number) => [findLidColumn(rests[at], rests[at + 2]), rests[at + 1], Math.hypot(rests[at], rests[at + 2] - LID_AHEAD)];
  for (let at = 0; at < rests.length; at += 3) {
    const [column, y, far] = measure(at), cell = findLidRow(y) * LID_COLUMNS + column;
    radii[cell] = Math.min(radii[cell], far);
    if (y < HEAD_TOP) narrowest[column] = Math.min(narrowest[column], far);
    else hole = Math.min(hole, far);
  }
  if (hole > CROWN_HOLE) return null;
  for (let at = 0; at < rests.length; at += 3) {
    const [column, y, far] = measure(at);
    if (far < narrowest[column] + SNUG) edges[column] = Math.min(edges[column], y);
  }
  for (let cell = LID_COLUMNS; cell < radii.length; cell += 1) if (radii[cell] === Infinity) radii[cell] = radii[cell - LID_COLUMNS];
  return { radii, edges };
}

/// Нижче краю убору пасма розходяться, а вище так само сходяться всередину: лінія пряма, тож і довгий відрізок пасма не протне тканини.
/// Де низ убору вже заправлений у комір, пасмо лежить на комірі, а не пірнає під нього.
export function tuckStrands(spots: Float32Array, { radii, edges }: Lid, reach?: ClothReach) {
  for (let at = 0; at < spots.length; at += 4) {
    const [x, y, z] = [spots[at], spots[at + 1], spots[at + 2] - LID_AHEAD];
    const column = findLidColumn(x, spots[at + 2]);
    const under = edges[column] - y;
    const behind = under < 0 ? clampShare((TEMPLE - spots[at + 2]) / TEMPLE_EDGE) : 1;
    const inner = radii[findLidRow(Math.max(y, edges[column])) * LID_COLUMNS + column];
    const cloth = reach ? findClothFar(spots, at, reach) : 0;
    const most = Math.max(HIDDEN, inner - LID_GAP + under * FLARE * behind, cloth * clampShare((cloth - inner - LID_GAP) / LID_THICK));
    const far = Math.hypot(x, z);
    if (most - far > LID_SOFT * 6) continue;
    const share = (most - LID_SOFT * Math.log1p(Math.exp((most - far) / LID_SOFT))) / far;
    spots[at] = x * share;
    spots[at + 2] = LID_AHEAD + z * share;
  }
}

/// Відстань від осі убору до точки, де пасмо лягло б на вбрання.
function findClothFar(spots: Float32Array, at: number, reach: ClothReach): number {
  const row = (reach.top - spots[at + 1]) / STEP - 0.5;
  if (row <= 0) return 0;
  const [x, z] = [spots[at], spots[at + 2] + AXIS_BACK];
  const grown = (readReach(reach, row, findColumn(x, z)) + LIFT + LID_SOFT * 2) / (Math.hypot(x, z) || 1);
  return Math.hypot(x * grown, z * grown - AXIS_BACK - LID_AHEAD);
}

const findLidRow = (y: number) => Math.min(LID_ROWS - 1, Math.max(0, Math.floor((y - LID_LOW) / STEP)));
const findLidColumn = (x: number, z: number) => Math.floor(((Math.atan2(x, z - LID_AHEAD) / (Math.PI * 2) + 1) % 1) * LID_COLUMNS) % LID_COLUMNS;

/// Скільки граней вбрання обмірює один крок.
const STEP_FACES = 128;
const clampShare = (value: number) => Math.min(1, Math.max(0, value));
const findColumn = (x: number, z: number) => ((Math.atan2(x, z) / (Math.PI * 2) + 1) % 1) * COLUMNS;

function markFace({ top, cells }: ClothReach, [a, b, c]: Vector3[]) {
  const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.006));
  for (let i = 0; i <= steps; i += 1) for (let j = 0; j <= steps - i; j += 1) {
    const [u, v, w] = [i / steps, j / steps, (steps - i - j) / steps];
    const [x, y, z] = [a.x * u + b.x * v + c.x * w, a.y * u + b.y * v + c.y * w, a.z * u + b.z * v + c.z * w + AXIS_BACK];
    const row = Math.floor((top - y) / STEP);
    if (row < 0 || row >= ROWS) continue;
    const cell = row * COLUMNS + (Math.floor(findColumn(x, z)) % COLUMNS);
    cells[cell] = Math.max(cells[cell], Math.hypot(x, z));
  }
}

/// Нижче найширшого місця волосся звисає прямо, тож виступ тягнеться донизу.
function softenReach(reach: ClothReach): ClothReach {
  const { top, cells } = reach;
  for (let cell = COLUMNS; cell < cells.length; cell += 1) cells[cell] = Math.max(cells[cell], cells[cell - COLUMNS]);
  return { top, cells: cells.map((_, cell) => {
    const [row, column] = [Math.floor(cell / COLUMNS), cell % COLUMNS];
    return (readReach(reach, row, column - 0.5) + readReach(reach, row, column + 1.5) + 2 * cells[cell]) / 4;
  }) };
}

function readReach({ cells }: ClothReach, row: number, column: number): number {
  const [low, side] = [Math.min(ROWS - 1, Math.floor(row)), Math.floor(column - 0.5 + COLUMNS)];
  const [down, along] = [Math.min(1, row - low), column - 0.5 + COLUMNS - side];
  const read = (r: number, c: number) => cells[Math.min(ROWS - 1, r) * COLUMNS + (c % COLUMNS)];
  return (read(low, side) * (1 - along) + read(low, side + 1) * along) * (1 - down) + (read(low + 1, side) * (1 - along) + read(low + 1, side + 1) * along) * down;
}
