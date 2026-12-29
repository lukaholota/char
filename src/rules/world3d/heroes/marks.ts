/// Порядок назв — порядок зразків у head/marks.webp, який малює paint_marks.py.
export const SCAR_SHAPES = ["cut", "ragged", "burn", "bite"] as const;
export const MARK_PATTERNS = ["thorns", "signs", "claws", "mask", "chin", "rays", "spirals", "braid"] as const;
/// Бік самого героя, а не глядача; both — обидва дзеркально.
export const HERO_SIDES = ["left", "right"] as const;
export const PATTERN_SIDES = ["both", ...HERO_SIDES] as const;
export const EYE_KINDS = ["living", "clouded", "artificial"] as const;
export const ACCENT_PLACES = ["tips", "streak"] as const;
export const MOST_SCARS = 3;
export type ScarShape = (typeof SCAR_SHAPES)[number];
export type MarkPattern = (typeof MARK_PATTERNS)[number];
export type HeroSide = (typeof HERO_SIDES)[number];
export type PatternSide = (typeof PATTERN_SIDES)[number];

/// Розмір зразка в міліметрах: упоперек і вздовж шраму.
const SCAR_SIZES: Record<ScarShape, readonly [wide: number, long: number]> = { cut: [15, 66], ragged: [28, 66], burn: [84, 92], bite: [36, 36] };
/// at — відстань від середини обличчя й висота в розгортці; spot, across, down — та сама точка й напрями на голові в метрах; mm — скільки міліметрів управо й униз дає крок розгортки (виміряно на human-0); turn — нахил шраму.
type Spot = readonly [number, number, number];
const SCAR_SPOTS = {
  brow: { at: [0.106, 0.262], mm: [483, 93, 102, 277], spot: [0.038, 0.765, 0.137], across: [0.77, 0, -0.63], down: [-0.17, -0.96, -0.21], turn: 0.16, size: 1 },
  cheek: { at: [0.137, 0.43], mm: [524, -17, -75, 303], spot: [0.054, 0.727, 0.125], across: [0.43, 0, -0.9], down: [-0.2, -0.97, -0.1], turn: -0.75, size: 0.85 },
  lip: { at: [0.05, 0.525], mm: [390, 110, 20, 300], spot: [0.022, 0.694, 0.139], across: [0.94, 0, -0.34], down: [-0.05, -0.99, -0.15], turn: 0.28, size: 0.5 },
  nose: { at: [0.012, 0.335], mm: [537, -177, -25, 322], spot: [0.004, 0.743, 0.167], across: [0.81, 0, -0.58], down: [0.29, -0.87, 0.41], turn: 1.2, size: 0.62 },
  jaw: { at: [0.17, 0.615], mm: [468, 54, -128, 218], spot: [0.047, 0.679, 0.105], across: [0.43, 0, -0.9], down: [-0.35, -0.92, -0.17], turn: -1.05, size: 0.85 },
  neck: { at: [0.19, 0.8], mm: [275, 143, -85, 305], spot: [0.041, 0.65, 0.062], across: [0.69, 0, -0.72], down: [-0.17, -0.97, -0.16], turn: 0.5, size: 0.95 },
} as const satisfies Record<string, { at: readonly [number, number]; mm: readonly [number, number, number, number]; spot: Spot; across: Spot; down: Spot; turn: number; size: number }>;
export type ScarPlace = keyof typeof SCAR_SPOTS;
export const SCAR_PLACES = Object.keys(SCAR_SPOTS) as [ScarPlace, ...ScarPlace[]];
export type Scar = { shape: ScarShape; place: ScarPlace; side: HeroSide; strength: number };

/// way переводить крок розгортки в частку зразка (по рядках), mm — скільки міліметрів у кроці розгортки.
export type LaidScar = { at: readonly [number, number]; way: readonly [number, number, number, number]; mm: readonly [number, number]; tile: number; strength: number };
export function layScar({ shape, place, side, strength }: Scar): LaidScar {
  const { at, mm: [right, rightDown, down, downDown], turn, size } = SCAR_SPOTS[place];
  const [wide, long] = SCAR_SIZES[shape], mirror = side === "left" ? 1 : -1;
  const cos = Math.cos(turn) / size, sin = Math.sin(turn) / size;
  return {
    at: [at[0] * mirror, at[1]],
    way: [((cos * right + sin * down) / wide) * mirror, (cos * rightDown + sin * downDown) / wide, ((cos * down - sin * right) / long) * mirror, (cos * downDown - sin * rightDown) / long],
    mm: [Math.hypot(right, down), Math.hypot(rightDown, downDown)], tile: SCAR_SHAPES.indexOf(shape), strength,
  };
}

/// Брови й борода на рубці не ростуть. Півширина прогалини в міліметрах; сліди зубів дрібні, волосся їх укриває.
const SCAR_GAPS = { cut: 2.6, ragged: 3.4, burn: 27 };
const isBaldScar = (scar: Scar): scar is Scar & { shape: keyof typeof SCAR_GAPS } => scar.shape in SCAR_GAPS;
export const layScarGaps = (scars: readonly Scar[]) => scars.filter(isBaldScar).map(layScarGap);
/// Матриця (по рядках) з точки голови в кулю одиничного радіуса довкола шраму.
function layScarGap({ shape, place, side }: Scar & { shape: keyof typeof SCAR_GAPS }): number[] {
  const { spot, across, down, turn, size } = SCAR_SPOTS[place], mirror = side === "left" ? 1 : -1;
  const wide = 1000 / (SCAR_GAPS[shape] * size), long = 1000 / (SCAR_SIZES[shape][1] * 0.42 * size), deep = 1000 / 22;
  const lean = (from: number, other: number) => across.map((value, axis) => value * from + down[axis] * other);
  const rows = [lean(Math.cos(turn), Math.sin(turn)).map((value) => value * wide), lean(-Math.sin(turn), Math.cos(turn)).map((value) => value * long), [across[1] * down[2] - across[2] * down[1], across[2] * down[0] - across[0] * down[2], across[0] * down[1] - across[1] * down[0]].map((value) => value * deep)];
  return [...rows.flatMap((row) => [row[0] * mirror, row[1], row[2], -row.reduce((sum, value, axis) => sum + value * spot[axis], 0)]), 0, 0, 0, 1];
}

/// З якої висоти розгортки починається зразок спереду й на потилиці; другого нема — потилиця чиста.
const PATTERN_STARTS: Record<MarkPattern, readonly [front: number, back?: number]> = { thorns: [0.17], signs: [0.12], claws: [0.2], mask: [0.08], chin: [0.49], rays: [0, 0], spirals: [0, 0], braid: [0.5, 0.45] };
const NAPED = MARK_PATTERNS.filter((pattern) => PATTERN_STARTS[pattern][1] !== undefined);
/// Узори через середину обличчя половини не мають.
const WHOLE: ReadonlySet<MarkPattern> = new Set(["mask", "chin", "rays", "braid"]);
export const hasSides = (pattern: MarkPattern) => !WHOLE.has(pattern);
export function layPattern(pattern: MarkPattern, side: PatternSide) {
  const at = MARK_PATTERNS.indexOf(pattern), [front, back = 0] = PATTERN_STARTS[pattern];
  return { tile: [1 + Math.floor(at / 4), at % 2, Math.floor((at % 4) / 2), front] as const, back: [NAPED.indexOf(pattern), back] as const, side: side === "both" || !hasSides(pattern) ? 0 : side === "left" ? 1 : -1 };
}
