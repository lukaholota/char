/// Суцільні речі, яких прямо просить атлас. Вістря чи верх дивиться вгору, лице — вперед.
export const PROP_FORMS = [
  "sword", "dagger", "arrow", "spear", "hammer", "scythe", "shield",
  "shard", "star", "thorn", "orb", "snowball",
  "coin", "lens", "mask", "jug", "crown", "dial", "pointer", "crescent", "page", "bell", "banner", "candle", "seal", "ring", "scales", "rune", "chevron", "bone", "band", "log", "upper-lip", "lower-lip", "loaf", "scroll", "bramble", "quiver", "ray", "clod", "parcel", "chain", "padlock", "cloud-a", "cloud-be", "cloud-ve", "cage", "sunder",
] as const;
export type PropForm = (typeof PROP_FORMS)[number];

/// Три слова курсивом в одному рядку спільного полотна. Кожна буква — петля, а її висота дає виносний елемент угору чи, відʼємна, вниз.
const CLOUD_WORDS = { "cloud-a": [0.36, 0.17, 0.18, 0.34, 0.17], "cloud-be": [0.19, -0.24, 0.18, 0.32], "cloud-ve": [0.34, 0.17, 0.16, -0.22, 0.2] } as const;
export type CloudWord = keyof typeof CLOUD_WORDS;
const WORD_WIDE = 0.28;
/// Невидимі кути полотна: з ними всі три слова мають одну рамку й стають кожне на своє місце в рядку.
const CLOUD_CORNERS = [{ x: -0.5, y: 0.11, z: 0, radius: 0.0004 }, { x: 0.5, y: -0.075, z: 0, radius: 0.0004 }] as const;
export type CloudPuff = { x: number; y: number; z: number; radius: number };
export function traceCloudWord(word: CloudWord): (readonly [number, number])[] {
  const heights = CLOUD_WORDS[word], left = Object.keys(CLOUD_WORDS).indexOf(word) * 0.36 - 0.5;
  return Array.from({ length: heights.length * 24 + 1 }, (_, step) => {
    const along = step / 24, turn = along * Math.PI * 2;
    return [left + (WORD_WIDE * (along + 0.3 * Math.sin(turn))) / heights.length, (WORD_WIDE * heights[Math.min(heights.length - 1, Math.floor(along))] * (1 - Math.cos(turn))) / 2] as const;
  });
}
export function listCloudPuffs(word: CloudWord): CloudPuff[] {
  const spots: (readonly [number, number])[] = [];
  for (const spot of traceCloudWord(word)) {
    const last = spots.at(-1);
    if (!last || Math.hypot(spot[0] - last[0], spot[1] - last[1]) >= 0.015) spots.push(spot);
  }
  const puffs = spots.map(([x, y], at) => ({ x: x + Math.sin(at * 5.3) * 0.0015, y: y + Math.sin(at * 3.1) * 0.0015, z: Math.sin(at * 2.2) * 0.004, radius: 0.005 + 0.007 * Math.abs(Math.sin(at * 1.7)) }));
  return [...puffs, ...CLOUD_CORNERS];
}
export const findClodBump = (x: number, y: number, z: number): number => 1 + 0.34 * Math.sin(x * 9 + 2) * Math.sin(y * 7 + 1) + 0.22 * Math.sin(z * 8 + x * 5);
/// Частини накладок на тіло; окремо їх не ставлять, лише набором із plate-sets.ts.
export const PLATE_SHAPES = ["plate", "slab", "bark", "collar", "clamp"] as const;
export type PlateShape = (typeof PLATE_SHAPES)[number];

/// shadow — тіло з темного диму кольору tint: видно обриси й обʼєм, крізь краї просвічує сцена. light — обʼємне тіло зі світла.
export const PROP_MATTERS = ["metal", "wood", "stone", "glass", "bone", "paper", "cloth", "light", "shadow", "snow", "ghost"] as const;
export type PropMatter = (typeof PROP_MATTERS)[number];

/// Губа — джгут уздовж дуги, u — зліва направо: верхня має «лук амура», нижня повніша й провисає.
export function traceLip(isUpper: boolean, u: number): { at: readonly [number, number, number]; radius: number } {
  const x = u - 0.5, arch = Math.max(0, 1 - 4 * x * x);
  const rise = isUpper ? 0.17 * arch ** 0.8 - 0.075 * Math.exp(-((x / 0.09) ** 2)) : -0.17 * arch;
  return { at: [x, rise, 0.09 * arch], radius: 0.012 + (isUpper ? 0.072 : 0.1) * Math.sqrt(arch) };
}

type Spot = readonly [number, number, number];
export const BRAMBLE_CANES: readonly (readonly Spot[])[] = [
  [[0, 0, 0], [-0.12, 0.3, 0.08], [-0.4, 0.55, 0.12], [-0.55, 0.36, 0.2]],
  [[0.03, 0, 0], [0, 0.46, -0.1], [0.16, 0.8, 0], [0.4, 0.86, 0.14]],
  [[-0.03, 0, 0], [0.2, 0.22, 0.2], [0.48, 0.42, 0.1], [0.5, 0.7, -0.08]],
  [[0, 0, 0], [-0.08, 0.5, -0.14], [-0.28, 0.82, -0.06], [-0.18, 1, 0.12]],
  [[0, 0, 0], [0.1, 0.2, -0.22], [-0.12, 0.38, -0.34], [-0.34, 0.3, -0.24]],
];
/// Шпичаки стирчать на обидва боки з внутрішніх вузлів кожного пагона.
export const BRAMBLE_SPIKES: readonly (readonly [Spot, Spot])[] = BRAMBLE_CANES.flatMap((cane) => [1, 2].flatMap((node) => [1, -1].map((side): [Spot, Spot] => {
  const [x, y, z] = cane[node], across = cane[node + 1][0] - cane[node - 1][0], up = cane[node + 1][1] - cane[node - 1][1], long = Math.hypot(across, up);
  return [[x, y, z], [x - (up / long) * 0.14 * side, y + (across / long) * 0.14 * side, z + 0.05 * side]];
})));

/// Буханець: приплюснутий еліпсоїд, надрізи лягають навскоси по скоринці.
export const LOAF = { half: [0.5, 0.27, 0.3] as const, floor: -0.13, slashes: [-0.22, 0, 0.22] as const };
export function traceSlash(middle: number): Spot[] {
  const [wide, tall, deep] = LOAF.half;
  return [-0.6, 0, 0.6].map((share) => {
    const x = middle + share * 0.1, z = share * deep;
    return [x, tall * Math.sqrt(Math.max(0, 1 - (x / wide) ** 2 - (z / deep) ** 2)), z];
  });
}

export type PropMotion = "hang" | "fall" | "open" | "close" | "spin" | "swing" | "spread" | "tremble" | "sprout" | "volley";
export type PropAim = "up" | "down" | "out" | "in" | "along";

export type PropCourse = {
  motion: PropMotion; points: PropAim;
  /// Радіус кільця, розкид висоти й розмір речі — у метрах; turns — обертів кільця за секунду; opens і lasts — секунди.
  radius: number; tall: number; size: number; turns: number; opens: number; lasts: number;
};
/// Одна річ із гурту: де на колі, на якій висоті (−0.5…0.5), куди кружляє й наскільки нахилена вбік.
export type PropPiece = { angle: number; level: number; way: 1 | -1; lean: number; seed: number };
/// Зсув від місця в метрах, поворот YXZ у радіанах і частка розміру.
export type PropPose = { side: number; up: number; ahead: number; yaw: number; pitch: number; roll: number; scale: number };

const TURN = Math.PI * 2;
const LEAN = 0.45;
/// Висоти перемішані кроком, взаємно простим із кількістю: сусідні леза не стають сходами.
export function listPropPieces(count: number, isCrossed: boolean, roll: () => number): PropPiece[] {
  const from = roll() * TURN;
  const stride = [...Array(count).keys()].slice(1).findLast((step) => step <= count * 0.62 && findShared(step, count) === 1) ?? 1;
  return Array.from({ length: count }, (_, index) => {
    const way = isCrossed && index % 2 ? -1 : 1;
    return { angle: count === 1 ? 0 : from + (index / count) * TURN, level: count === 1 ? 0 : ((index * stride) % count) / (count - 1) - 0.5, way, lean: isCrossed ? way * LEAN * (0.6 + roll() * 0.6) : 0, seed: roll() };
  });
}

const findShared = (left: number, right: number): number => (right ? findShared(right, left % right) : left);

const PITCH: Record<PropAim, number> = { up: 0, down: Math.PI, out: Math.PI / 2, in: -Math.PI / 2, along: Math.PI / 2 };
const FALL_METERS = 2.4;
const SWING = { reach: 0.5, seconds: 1.5 };
const SPINS = 5;
const SPROUT_BOW = 0.55;

/// Де річ і як повернута через age секунд після появи. Без руху (isCalm) вона одразу там, де має зупинитися.
export function posePiece(course: PropCourse, { angle, level, way, lean, seed }: PropPiece, age: number, isCalm = false): PropPose {
  const { motion, points, tall, turns, opens, lasts, size } = course;
  const opened = isCalm ? 1 : clamp(age / opens);
  const seconds = isCalm ? 0 : age;
  const around = angle + turns * TURN * seconds * way;
  const radius = course.radius * findReach(motion, opened);
  const pose = {
    side: Math.sin(around) * radius, up: level * tall, ahead: Math.cos(around) * radius,
    yaw: around + (points === "along" ? (Math.sign(turns || 1) * way * Math.PI) / 2 : 0), pitch: PITCH[points] + lean, roll: 0, scale: 1,
  };
  if (motion === "hang") pose.up += Math.sin(seconds * 1.7 + seed * TURN) * size * 0.05;
  if (motion === "fall") pose.up += FALL_METERS * (1 - opened * opened);
  if (motion === "open") pose.scale = overshoot(opened);
  if (motion === "close") pose.scale = course.radius ? 1 : 1 + 1.1 * (1 - easeIn(opened));
  if (motion === "spin") pose.yaw += findSpin(clamp(isCalm ? 1 : age / (lasts * 0.6)));
  if (motion === "tremble") { pose.roll = Math.sin(seconds * 46 + seed * TURN) * 0.06; pose.side += Math.sin(seconds * 53 + seed * 9) * size * 0.02; }
  if (motion === "sprout") growFromRoot(pose, around, overshoot(opened), size);
  if (motion === "swing") hangOnTop(pose, Math.sin((seconds / SWING.seconds) * TURN) * SWING.reach * (1 - 0.45 * clamp(age / lasts)), size);
  return pose;
}

const findReach = (motion: PropMotion, opened: number) => (motion === "spread" ? 0.18 + 0.82 * (1 - (1 - opened) ** 3) : motion === "close" ? 1 + 1.4 * (1 - easeIn(opened)) : 1);
/// Дзиґа гальмує й спиняється ребром до того, хто дивиться спереду.
const findSpin = (share: number) => Math.PI / 2 - (1 - share) ** 2 * SPINS * TURN;
/// Гойдається не довкола середини, а на своїй верхівці.
function hangOnTop(pose: PropPose, roll: number, size: number) {
  pose.roll = roll;
  pose.side += Math.sin(roll) * size * 0.5;
  pose.up += (1 - Math.cos(roll)) * size * 0.5;
}
/// Росте з основи на місці й гнеться вістрям (локальне +x) до середини кільця.
function growFromRoot(pose: PropPose, around: number, grown: number, size: number) {
  pose.scale = grown;
  pose.up -= (size * (1 - grown)) / 2;
  pose.yaw = around + Math.PI / 2;
  pose.roll = -SPROUT_BOW;
}
const easeIn = (share: number) => share * share * (3 - 2 * share);
const overshoot = (share: number) => 1 + 2.4 * (share - 1) ** 3 + 1.4 * (share - 1) ** 2;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
