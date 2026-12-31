import type { PlateShape } from "./prop-forms";

/// Накладки на тілі. Кожна тримається своєї кістки й повторює її рух.
/// at — відступ від суглоба в тілі зростом 1,8 м, що стоїть рівно: [ліворуч, вгору, вперед], метри. turn — поворот YXZ у радіанах, size — [ширина, висота, глибина], метри.
/// spare — висота місця (частка зросту) для фігур без нашого скелета.
export type PlatePiece = {
  shape: PlateShape; bone: string; spare: number;
  at: readonly [number, number, number]; turn: readonly [yaw: number, pitch: number, roll: number]; size: readonly [number, number, number];
  /// Котрою стає на місце: 0 — разом із першою.
  order: number;
};
export const PLATE_SETS = ["armour", "slabs", "bark", "collar", "clamps"] as const;
export type PlateSet = (typeof PLATE_SETS)[number];

/// Ліва частина й її дзеркало праворуч.
const pair = (piece: PlatePiece): PlatePiece[] => [piece, {
  ...piece, bone: piece.bone.replace(/_l$/, "_r"), order: piece.order + 0.5,
  at: [-piece.at[0], piece.at[1], piece.at[2]], turn: [-piece.turn[0], piece.turn[1], -piece.turn[2]],
}];

const SETS: Record<PlateSet, readonly PlatePiece[]> = {
  armour: [
    { shape: "plate", bone: "spine_03", spare: 0.74, at: [0, 0.05, 0.17], turn: [0, 0, 0], size: [0.45, 0.35, 0.28], order: 0 },
    { shape: "plate", bone: "spine_03", spare: 0.74, at: [0, 0.05, -0.17], turn: [Math.PI, 0, 0], size: [0.45, 0.37, 0.28], order: 0.5 },
    { shape: "plate", bone: "spine_01", spare: 0.6, at: [0, 0.03, 0.17], turn: [0, 0, 0], size: [0.42, 0.22, 0.28], order: 1 },
    ...pair({ shape: "plate", bone: "upperarm_l", spare: 0.8, at: [0.08, 0.01, 0], turn: [Math.PI / 2, -0.35, 0], size: [0.27, 0.22, 0.2], order: 1.5 }),
    ...pair({ shape: "plate", bone: "lowerarm_l", spare: 0.55, at: [0.06, -0.1, 0], turn: [Math.PI / 2, 0.2, 0], size: [0.16, 0.2, 0.14], order: 2.5 }),
    ...pair({ shape: "plate", bone: "thigh_l", spare: 0.42, at: [0.04, -0.2, 0.11], turn: [0.25, 0, 0], size: [0.25, 0.32, 0.22], order: 3 }),
  ],
  slabs: [
    ...pair({ shape: "slab", bone: "clavicle_l", spare: 0.83, at: [0.18, 0.08, -0.01], turn: [0.2, 0, -0.45], size: [0.38, 0.22, 0.38], order: 0 }),
    ...pair({ shape: "slab", bone: "spine_03", spare: 0.74, at: [0.1, 0.06, 0.16], turn: [0.25, 1.5, 0], size: [0.27, 0.17, 0.3], order: 0.8 }),
    ...pair({ shape: "slab", bone: "upperarm_l", spare: 0.74, at: [0.09, -0.07, 0], turn: [0.1, 0.1, -1.2], size: [0.27, 0.16, 0.27], order: 1 }),
    ...pair({ shape: "slab", bone: "lowerarm_l", spare: 0.55, at: [0.09, -0.11, 0.02], turn: [0.2, 0, -1.4], size: [0.27, 0.13, 0.2], order: 1.6 }),
    ...pair({ shape: "slab", bone: "spine_03", spare: 0.74, at: [0.11, 0.08, -0.15], turn: [0.2, -1.5, 0], size: [0.31, 0.2, 0.31], order: 2 }),
    ...pair({ shape: "slab", bone: "thigh_l", spare: 0.42, at: [0.05, -0.2, 0.1], turn: [0.35, 1.5, 0], size: [0.24, 0.15, 0.34], order: 2.3 }),
    ...pair({ shape: "slab", bone: "calf_l", spare: 0.18, at: [0.03, -0.18, 0.07], turn: [0.3, 1.5, 0], size: [0.2, 0.13, 0.32], order: 2.8 }),
    ...pair({ shape: "slab", bone: "spine_01", spare: 0.5, at: [0.13, -0.24, 0.16], turn: [0.1, 1.5, 0], size: [0.3, 0.14, 0.27], order: 2.1 }),
    ...pair({ shape: "slab", bone: "spine_01", spare: 0.45, at: [0.15, -0.34, -0.2], turn: [0.2, -1.5, 0], size: [0.36, 0.16, 0.3], order: 2.6 }),
    { shape: "slab", bone: "spine_02", spare: 0.65, at: [0, 0.06, -0.16], turn: [0.1, -1.55, 0], size: [0.36, 0.2, 0.42], order: 3 },
    { shape: "slab", bone: "spine_01", spare: 0.58, at: [0.02, -0.05, -0.14], turn: [-0.15, -1.6, 0], size: [0.33, 0.16, 0.22], order: 3.6 },
  ],
  bark: [
    ...[-0.14, 0, 0.14].map((aside, index): PlatePiece => ({ shape: "bark", bone: "spine_03", spare: 0.72, at: [aside, 0.01, 0.2 - Math.abs(aside) * 0.35], turn: [aside * 3.4, 0, aside * 0.5], size: [0.19, 0.42, 0.09], order: index * 0.4 })),
    ...[-0.13, 0.01, 0.15].map((aside, index): PlatePiece => ({ shape: "bark", bone: "spine_03", spare: 0.72, at: [aside, 0, -0.19 + Math.abs(aside) * 0.35], turn: [Math.PI - aside * 3.4, 0, aside * 0.5], size: [0.2, 0.48, 0.09], order: 0.6 + index * 0.4 })),
    ...pair({ shape: "bark", bone: "upperarm_l", spare: 0.74, at: [0.12, -0.05, 0], turn: [Math.PI / 2, 0, 0.1], size: [0.19, 0.28, 0.08], order: 1.6 }),
    ...pair({ shape: "bark", bone: "lowerarm_l", spare: 0.55, at: [0.085, -0.11, 0.02], turn: [1.3, 0, 0.1], size: [0.12, 0.24, 0.06], order: 2.2 }),
    ...pair({ shape: "bark", bone: "thigh_l", spare: 0.42, at: [0.05, -0.2, 0.11], turn: [0.4, 0, 0], size: [0.2, 0.42, 0.09], order: 2 }),
    ...pair({ shape: "bark", bone: "calf_l", spare: 0.18, at: [0.03, -0.18, 0.08], turn: [0.3, 0, 0], size: [0.16, 0.34, 0.08], order: 2.6 }),
  ],
  collar: [{ shape: "collar", bone: "spine_03", spare: 0.84, at: [0, 0.25, 0.01], turn: [0, 0.12, 0], size: [0.49, 0.17, 0.5], order: 0 }],
  clamps: [
    ...pair({ shape: "clamp", bone: "upperarm_l", spare: 0.8, at: [0.05, -0.05, 0], turn: [Math.PI / 2, 0.55, 0], size: [0.24, 0.09, 0.24], order: 0 }),
    ...pair({ shape: "clamp", bone: "calf_l", spare: 0.28, at: [0, 0, 0.01], turn: [0.2, 0, 0], size: [0.22, 0.09, 0.22], order: 1.6 }),
  ],
};
export const listPlates = (set: PlateSet) => SETS[set];

/// Наскільки накладка вже стала на місце через age секунд: сама черга вкладається в opens.
const SLIDE_SHARE = 0.4;
export function findPlateShare(set: PlateSet, order: number, age: number, opens: number): number {
  const last = Math.max(...SETS[set].map((piece) => piece.order), 1);
  const share = Math.min(1, Math.max(0, (age - (order / last) * opens * (1 - SLIDE_SHARE)) / (opens * SLIDE_SHARE)));
  return share * share;
}
