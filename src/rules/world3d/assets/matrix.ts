/// Матриці 4×4 за стовпцями, як у glTF. Для перевірки моделі цього досить, а рушій сюди тягти не можна.
export type Matrix = readonly number[];
export type Vector = [number, number, number];
export type Turn = [number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const NO_TURN: Turn = [0, 0, 0, 1];

export const multiply = (one: Matrix, other: Matrix): Matrix =>
  IDENTITY.map((_, at) => [0, 1, 2, 3].reduce((sum, step) => sum + one[step * 4 + (at % 4)] * other[(at - (at % 4)) + step], 0));

export function composeMatrix(move: readonly number[], turn: readonly number[], scale: readonly number[]): Matrix {
  const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector[]).map((axis, at) => turnVector(turn, axis).map((value) => value * scale[at]));
  return [...axes[0], 0, ...axes[1], 0, ...axes[2], 0, move[0], move[1], move[2], 1];
}

export const movePoint = (matrix: Matrix, [x, y, z]: Vector): Vector => [
  matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12], matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13], matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14],
];

/// Рядки — матриця для нормалей: обернена транспонована з точністю до довжини, разом зі знаком визначника.
export function findNormalMatrix(matrix: Matrix): { rows: [Vector, Vector, Vector]; determinant: number } {
  const [x, y, z] = [0, 4, 8].map((at) => [matrix[at], matrix[at + 1], matrix[at + 2]] as Vector);
  const [yz, zx, xy] = [cross(y, z), cross(z, x), cross(x, y)];
  const determinant = dot(x, yz);
  return { rows: [0, 1, 2].map((axis) => [yz[axis], zx[axis], xy[axis]].map((value) => value * Math.sign(determinant || 1))) as [Vector, Vector, Vector], determinant };
}

/// Обернена матриця перетворення; null — воно стискає все в площину. Нижній рядок у glTF завжди 0 0 0 1.
export function invertMatrix(matrix: Matrix): Matrix | null {
  const { rows, determinant } = findNormalMatrix(matrix);
  if (!Number.isFinite(1 / determinant) || Math.abs(determinant) < 1e-18) return null;
  const [x, y, z] = [0, 1, 2].map((column) => rows.map((row) => row[column] / Math.abs(determinant)) as Vector);
  const back = [x, y, z].map((row) => -dot(row, [matrix[12], matrix[13], matrix[14]]));
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, back[0], back[1], back[2], 1];
}

export const dot = (one: Vector, other: Vector) => one[0] * other[0] + one[1] * other[1] + one[2] * other[2];
export const cross = (one: Vector, other: Vector): Vector => [one[1] * other[2] - one[2] * other[1], one[2] * other[0] - one[0] * other[2], one[0] * other[1] - one[1] * other[0]];
export const subtract = (one: Vector, other: Vector): Vector => [one[0] - other[0], one[1] - other[1], one[2] - other[2]];
export const add = (one: Vector, other: Vector): Vector => [one[0] + other[0], one[1] + other[1], one[2] + other[2]];
export function normalize(vector: Vector): Vector {
  const length = Math.hypot(...vector);
  return length > 1e-9 ? [vector[0] / length, vector[1] / length, vector[2] / length] : [0, 1, 0];
}

export function turnVector([x, y, z, w]: readonly number[], vector: Vector): Vector {
  const twist = cross([x, y, z], vector).map((value) => value * 2) as Vector;
  const swing = cross([x, y, z], twist);
  return [vector[0] + w * twist[0] + swing[0], vector[1] + w * twist[1] + swing[1], vector[2] + w * twist[2] + swing[2]];
}

export const multiplyTurns = ([ax, ay, az, aw]: Turn, [bx, by, bz, bw]: Turn): Turn => [
  aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz,
];

/// Найкоротший поворот, що суміщає один напрямок з іншим.
export function findTurnBetween(from: Vector, to: Vector): Turn {
  const [one, other] = [normalize(from), normalize(to)];
  const w = 1 + dot(one, other);
  const axis = w < 1e-6 ? normalize(cross(one, [1, 0, 0])) : cross(one, other);
  const turn = [...axis, w < 1e-6 ? 0 : w] as Turn;
  const length = Math.hypot(...turn);
  return turn.map((value) => value / length) as Turn;
}
