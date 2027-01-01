import type { HeroMarks } from "../appearance";
import type { Beard, Hairstyle } from "./wardrobe";

/// Повзунки обличчя: назва збігається з назвою виліпленої форми голови.
export const FACE_SLIDERS = {
  jaw_wide: "Щелепа", jaw_narrow: "Вузька щелепа", chin_long: "Підборіддя", cheeks_full: "Щоки", cheekbones: "Вилиці", brow_heavy: "Надбрівʼя",
  nose_long: "Довжина носа", nose_wide: "Ширина носа", nose_hook: "Горбинка", nose_up: "Кирпатість",
  eyes_big: "Розмір очей", eyes_tilt: "Розкосість", lips_full: "Губи", mouth_wide: "Ширина рота", smile: "Усмішка",
  ears_big: "Розмір вух", ears_long: "Довжина вух", ears_round: "Заокруглення вух", old: "Вік",
} as const;
export type FaceSlider = keyof typeof FACE_SLIDERS;

/// Межі редактора: крайні положення майже карикатурні. Випадковий герой лишається у вужчих.
export const FACE_RANGES: Readonly<Record<FaceSlider, readonly [number, number]>> = {
  jaw_wide: [0, 4], jaw_narrow: [0, 3], chin_long: [-3, 4], cheeks_full: [-3.5, 5], cheekbones: [-2.5, 3.5], brow_heavy: [-2.5, 3],
  nose_long: [-1.75, 4], nose_wide: [-1.75, 4], nose_hook: [0, 4.5], nose_up: [0, 2],
  eyes_big: [-16, 35], eyes_tilt: [-5, 6], lips_full: [-14, 40], mouth_wide: [-5, 6], smile: [-2.5, 3.5],
  ears_big: [-1, 2], ears_long: [-1, 3], ears_round: [-2, 3], old: [0, 2],
};
export const BUILD_RANGES = { muscle: [-1.5, 2.5], weight: [-2, 2.5], proportions: [-1, 2], bust: [0, 1.5], butt: [0, 1] } as const;
/// Ці форми на повну силу ламають обличчя, тож одиниця повзунка — лише частка форми.
export const SLIDER_REACH: Readonly<Partial<Record<string, number>>> = { lips_full: 0.2, eyes_big: 0.15 };
type Shares = Readonly<Record<string, number>>;

/// Порядок — як у HORN_SHAPES майстра рогів features.py.
export const HORN_SHAPES = ["curled", "ram", "spear", "bull", "short"] as const;
export const DRAGON_CRESTS = ["swept", "ram", "blades", "frill", "mane", "plates"] as const;

/// Чим живиться колір обличчя: губи й частка їхньої фарби, відтінок повік, сила природних плям, кровʼяний тон рук, слід щетини на голеному чоловікові, сила пор.
export type SpeciesFlesh = { lips: string; lipShare: number; lids: string; depth: number; blood: string; stubble: number; relief?: number };

/// Людські обличчя з бібліотеки; plain — сама вихідна голова.
export const HERO_FACES = ["plain", "bard", "warrior", "dwarf", "orc", "elf", "lean", "lady", "maiden", "matron"] as const;
export type HeroFace = (typeof HERO_FACES)[number];
/// Скільки прожитого видно на обличчі за середнього віку героя.
export const FACE_YEARS: Partial<Record<HeroFace, number>> = { warrior: 0.33, matron: 0.67 };

/// Чим укрите все тіло: назва для гравця, частка плям, наскільки світле черево; pale — власний світлий колір, як біла голова орлана.
export type SpeciesPelt = { name: string; spots: number; belly: number; coat?: number; pale?: string; feathers?: boolean; scales?: boolean };

export type SpeciesFacts = {
  name: string;
  heightCm: { low: number; usual: number; high: number };
  /// Скелет виду: множники довжини й товщини кісток, а не лише зріст.
  bones: Readonly<Record<string, { long?: number; thick?: number }>>;
  build: { muscle: number; weight: number; proportions: number };
  face: Shares;
  /// Чиє обличчя має герой, доки гравець не вибрав іншого.
  people: Readonly<Record<"man" | "woman", HeroFace>>;
  /// Невідʼємні частини тіла: ікла, роги, хвіст.
  features: readonly string[];
  /// Колір ікл, рогів і кігтів.
  horn: string;
  skins: readonly string[];
  /// Скільки перших кольорів шкіри дістає герой за замовчуванням; решту обирає гравець.
  usual?: number;
  hairs: readonly string[];
  eyes: readonly string[];
  /// slit: 1 — зіниця щілиною вгору, -1 — лежача, як у бика. irisSize 1 — людська райдужка.
  gaze: { glow: number; slit: number; irisSize: number; pupil?: number };
  flesh: SpeciesFlesh;
  hasHair: boolean;
  pelt?: SpeciesPelt;
  /// Людське обличчя, а передпліччя, литки й лапи в шерсті кольору волосся.
  hasFurryLimbs?: true;
  hasFurryFace?: true;
  /// Тіло з металу; без кольору — барви шкіри.
  metal?: { color?: string };
  /// Тіло з драглів.
  isSlime?: true;
  /// З чого випадає вигляд за замовчуванням; без списку — як у людини. Порожні бороди — не росте.
  beards?: readonly Beard[];
  stubbles?: readonly number[];
  cuts?: Readonly<Record<"man" | "woman", readonly (Hairstyle | null)[]>>;
  marks?: readonly HeroMarks[];
  /// Не старіє: вік і сивину додає лише сам гравець.
  isAgeless?: boolean;
};

const HUMAN: SpeciesFacts = {
  name: "Людина", heightCm: { low: 150, usual: 180, high: 205 }, bones: {}, build: { muscle: 0.6, weight: 0.45, proportions: 0.8 },
  face: { ears_round: 1 }, people: { man: "plain", woman: "plain" },  features: [], horn: "#d9caa8",
  skins: ["#d9ab92", "#c98f6f", "#a86f4d", "#74503c", "#4c3629", "#e3bda8"], hairs: ["#2a1d17", "#4a3324", "#7b4f2c", "#a9824f", "#75422b", "#6d6863"], eyes: ["#6a5234", "#4d6b80", "#5d7048", "#3a2a1c"],
  gaze: { glow: 0, slit: 0, irisSize: 1 }, flesh: { lips: "#87362f", lipShare: 0.5, lids: "#ffffff", depth: 1, blood: "#ff9c8c", stubble: 0.26 }, hasHair: true,
};

const BODIES = {
  human: HUMAN,
  elf: {
    ...HUMAN, name: "Ельф", heightCm: { low: 152, usual: 178, high: 196 },
    bones: { thigh: { long: 1.05, thick: 0.95 }, calf: { long: 1.06, thick: 0.93 }, upperarm: { long: 1.03, thick: 0.92 }, lowerarm: { long: 1.04, thick: 0.92 }, neck: { long: 1.1, thick: 0.92 }, spine_03: { thick: 0.96 } },
    build: { muscle: 0.52, weight: 0.3, proportions: 1 }, people: { man: "elf", woman: "lady" }, beards: [], face: { ears_long: 1, cheekbones: 0.1, eyes_tilt: 0.25 },
    skins: ["#e6c3b0", "#cf9f80", "#b98a63", "#8a5d43", "#8d93a8"], hairs: ["#e8dcc0", "#2a1d17", "#a9824f", "#75422b", "#c9ccd2"], eyes: ["#5c8a64", "#6d8fb0", "#a58a3a", "#7a68a8"], flesh: { ...HUMAN.flesh, lids: "#f8f6fa", depth: 0.7, stubble: 0 },
  },
  halfElf: { ...HUMAN, name: "Напівельф", heightCm: { low: 152, usual: 178, high: 195 }, build: { muscle: 0.55, weight: 0.4, proportions: 0.92 }, people: { man: "plain", woman: "maiden" }, face: { ears_long: 0.35 }, eyes: ["#6a5234", "#5c8a64", "#6d8fb0", "#a58a3a"] },
  dwarf: {
    ...HUMAN, name: "Дворф", heightCm: { low: 118, usual: 134, high: 152 },
    bones: { thigh: { long: 0.74, thick: 1.14 }, calf: { long: 0.74, thick: 1.2 }, foot: { long: 1.08, thick: 1.2 }, upperarm: { long: 0.94, thick: 1.14 }, lowerarm: { long: 0.94, thick: 1.18 }, hand: { long: 1.12, thick: 1.12 }, clavicle: { long: 1.16, thick: 1.08 }, spine_02: { long: 1, thick: 1.1 }, spine_03: { long: 1, thick: 1.1 }, neck: { long: 0.7, thick: 1.15 }, head: { long: 1.24, thick: 1.24 } },
    build: { muscle: 0.8, weight: 0.68, proportions: 0.6 }, people: { man: "dwarf", woman: "matron" }, beards: ["full", "long", "braids"], face: { ears_round: 1, dwarf: 1 },
    skins: ["#d39c80", "#c98f6f", "#a86f4d", "#74503c"], hairs: ["#75422b", "#4a3324", "#a9824f", "#2a1d17", "#8f8a84"], flesh: { ...HUMAN.flesh, depth: 1.35 },
  },
  gnome: {
    ...HUMAN, name: "Гном", heightCm: { low: 90, usual: 104, high: 122 },
    bones: { thigh: { long: 0.86 }, calf: { long: 0.84 }, foot: { thick: 1.12 }, hand: { long: 1.12, thick: 1.12 }, neck: { long: 0.8 }, head: { long: 1.42, thick: 1.42 } },
    build: { muscle: 0.45, weight: 0.42, proportions: 0.6 }, people: { man: "lean", woman: "maiden" }, face: { gnome: 1, old: 0.83, cheekbones: 0.25, nose_wide: 0.5, ears_round: 0.6 }, flesh: { ...HUMAN.flesh, depth: 1.12 },
    hairs: ["#e0d6c4", "#a06844", "#4a3324", "#a9824f", "#7d8ea0"], eyes: ["#4d8fb0", "#5d8a48", "#8a6a34"],
  },
  halfling: {
    ...HUMAN, name: "Напіврослик", heightCm: { low: 90, usual: 106, high: 122 },
    bones: { thigh: { long: 0.9 }, calf: { long: 0.86, thick: 1.05 }, foot: { long: 1.18, thick: 1.2 }, ball: { long: 1.15, thick: 1.2 }, hand: { long: 1.06, thick: 1.08 }, neck: { long: 0.85 }, head: { long: 1.24, thick: 1.24 } },
    build: { muscle: 0.48, weight: 0.55, proportions: 0.65 }, people: { man: "bard", woman: "maiden" }, beards: [], face: { halfling: 1, ears_round: 0.7 }, flesh: { ...HUMAN.flesh, stubble: 0 }, hairs: ["#5a3a22", "#8a5a30", "#3a261a", "#b0803f"],
  },
  halfOrc: {
    ...HUMAN, name: "Напіворк", heightCm: { low: 170, usual: 193, high: 218 },
    bones: { upperarm: { long: 1.05, thick: 1.1 }, lowerarm: { long: 1.06, thick: 1.12 }, hand: { long: 1.08, thick: 1.1 }, clavicle: { long: 1.08 }, spine_03: { long: 1, thick: 1.07 }, neck: { long: 0.86, thick: 1.12 } },
    build: { muscle: 0.88, weight: 0.52, proportions: 0.75 }, people: { man: "orc", woman: "orc" }, face: { orc: 1 }, features: ["orc-tusks"],
    horn: "#d9cba0", flesh: { lips: "#54382f", lipShare: 0.5, lids: "#cbb6b0", depth: 1.9, blood: "#c9a07c", stubble: 0.16 },
    skins: ["#7c8563", "#6b765a", "#888c72", "#66735f", "#958b6d"], hairs: ["#1c1714", "#2f241d", "#4d4640"], eyes: ["#a8763a", "#8a4f28", "#7a7a50"],
  },
  tiefling: {
    ...HUMAN, name: "Тифлінг", heightCm: { low: 150, usual: 178, high: 200 }, build: { muscle: 0.55, weight: 0.38, proportions: 0.92 },
    people: { man: "lean", woman: "lady" }, face: { tiefling: 1, ears_long: 0.6 }, features: ["tiefling-horns", "tiefling-tail"], horn: "#3d2f30",
    skins: ["#a3564c", "#8d4650", "#b8776a", "#75567c", "#5d5f86"], hairs: ["#1c1518", "#3a1c26", "#2a2238", "#d8cfc8"], eyes: ["#ffc23c", "#ff7a3c", "#e8e4d8", "#e04a4a"], gaze: { glow: 0.6, slit: 0, irisSize: 1 }, flesh: { lips: "#4a1f2a", lipShare: 0.65, lids: "#e4d4da", depth: 0.7, blood: "#e08a90", stubble: 0.16 },
  },
  dragonborn: {
    ...HUMAN, name: "Драконороджений", heightCm: { low: 175, usual: 198, high: 218 },
    bones: { upperarm: { thick: 1.08 }, lowerarm: { thick: 1.12 }, hand: { long: 1.08, thick: 1.12 }, clavicle: { long: 1.06 }, spine_03: { long: 1, thick: 1.06 }, neck: { long: 1.1, thick: 1.12 }, thigh: { thick: 1.05 } },
    build: { muscle: 0.8, weight: 0.5, proportions: 0.8 }, people: { man: "plain", woman: "plain" }, face: {}, features: ["dragon-head", "dragon-hands", "dragon-tail"], horn: "#54473c",
    skins: ["#9a7a3c", "#8a4a36", "#7f8a92", "#4a6a52", "#3f5570", "#a8a49a"], hairs: ["#2a1d17"], eyes: ["#ffb23c", "#e8321e", "#e6e04a", "#4fe06a", "#4ff0d8", "#5ab4ff", "#b06cff", "#e8eef4"], gaze: { glow: 0.8, slit: 1, irisSize: 1.25 }, hasHair: false,
  },
  tabaxi: {
    ...HUMAN, name: "Табаксі", heightCm: { low: 152, usual: 178, high: 200 },
    bones: { thigh: { long: 1.03, thick: 0.95 }, calf: { long: 1.04, thick: 0.94 }, upperarm: { thick: 0.95 }, lowerarm: { long: 1.03 }, neck: { long: 1.04 } },
    build: { muscle: 0.6, weight: 0.32, proportions: 0.95 }, face: {}, features: ["tabaxi-head", "tabaxi-tail", "tabaxi-feet"], horn: "#2c2320",
    skins: ["#c08a4a", "#a87440", "#cfa468", "#8f8579", "#d8cbb4", "#4a3d34"], hairs: ["#2a1d17"], eyes: ["#c9b23c", "#7fa84a", "#5fa8b0", "#c98a2c"], gaze: { glow: 0.12, slit: 1, irisSize: 2.7 }, hasHair: false, pelt: { name: "Шерсть", spots: 1, belly: 1 },
  },
  minotaur: {
    ...HUMAN, name: "Мінотавр", heightCm: { low: 185, usual: 208, high: 230 },
    bones: { upperarm: { thick: 1.2 }, lowerarm: { thick: 1.18 }, hand: { long: 1.08, thick: 1.18 }, clavicle: { long: 1.14, thick: 1.12 }, spine_03: { long: 1, thick: 1.15 }, neck: { long: 0.92, thick: 1.32 }, thigh: { thick: 1.1 } },
    build: { muscle: 1, weight: 0.72, proportions: 0.75 }, face: {}, features: ["minotaur-head", "minotaur-tail", "minotaur-feet"], horn: "#5f4a2f",
    skins: ["#3a302b", "#5a3f2e", "#7a5338", "#8c8078", "#a5805a"], hairs: ["#2a1d17"], eyes: ["#5a3a20", "#7a4a1e", "#3a2616"], gaze: { glow: 0, slit: -1, irisSize: 2.8 }, hasHair: false, pelt: { name: "Шерсть", spots: 0, belly: 0, coat: 0.76 },
  },
  leonin: {
    ...HUMAN, name: "Леонін", heightCm: { low: 180, usual: 202, high: 222 },
    bones: { upperarm: { thick: 1.08 }, lowerarm: { thick: 1.1 }, hand: { long: 1.06, thick: 1.12 }, clavicle: { long: 1.08 }, spine_03: { long: 1, thick: 1.06 }, neck: { thick: 1.12 }, thigh: { thick: 1.04 } },
    build: { muscle: 0.85, weight: 0.45, proportions: 0.85 }, face: {}, features: ["leonin-head", "leonin-tail", "leonin-feet"], horn: "#2c2320",
    skins: ["#c79a55", "#b07f3f", "#d8b77c", "#8f6236", "#d9cdb8", "#5a4334"], hairs: ["#2a1d17"], eyes: ["#a88a2c", "#a8681c", "#66793c"], gaze: { glow: 0.06, slit: 0, irisSize: 2.7 }, hasHair: false, pelt: { name: "Шерсть", spots: 0, belly: 1 },
  },
  aarakocra: {
    ...HUMAN, name: "Ааракокра", heightCm: { low: 145, usual: 165, high: 185 },
    bones: { thigh: { thick: 0.92 }, calf: { long: 1.05, thick: 0.88 }, lowerarm: { long: 1.05, thick: 0.92 }, clavicle: { long: 1.06 }, spine_03: { long: 1, thick: 1.05 } },
    build: { muscle: 0.6, weight: 0.25, proportions: 0.9 }, face: {}, features: ["aarakocra-head", "aarakocra-hands", "aarakocra-feet", "aarakocra-wings"], horn: "#d39a2c",
    skins: ["#6e4a22", "#7a5a38", "#3a2e28", "#8a7a68", "#465a70"], hairs: ["#2a1d17"], eyes: ["#e0b63c", "#d8d04a", "#b8772a"], gaze: { glow: 0.12, slit: 0, irisSize: 2.4 }, hasHair: false, pelt: { name: "Пірʼя", spots: 0, belly: 0, pale: "#e9e6df", feathers: true },
  },
  harengon: {
    ...HUMAN, name: "Гаренгон", heightCm: { low: 125, usual: 160, high: 182 },
    bones: { thigh: { long: 1.04 }, calf: { long: 1.05 }, foot: { long: 1.18, thick: 1.05 }, upperarm: { thick: 0.94 }, lowerarm: { thick: 0.95 } },
    build: { muscle: 0.5, weight: 0.4, proportions: 0.85 }, face: {}, features: ["harengon-head", "harengon-tail", "harengon-feet"], horn: "#4a3a30",
    skins: ["#8a6a48", "#a98a66", "#6f6a64", "#cfc4b4", "#4a3a30"], hairs: ["#2a1d17"], eyes: ["#4a2e18", "#2c1c12", "#7a4a1e"], gaze: { glow: 0, slit: 0, irisSize: 3, pupil: 0.42 }, hasHair: false, pelt: { name: "Шерсть", spots: 0, belly: 1 },
  },
} as const satisfies Record<string, SpeciesFacts>;

/// Кольорова шкіра має власну кров: людський рожевий на ній виглядає гримом.
/// Людські пори й плями тону на сірій, синій чи зеленій шкірі рвуть край тіні на щоці, і вона здається брудною.
const CLEAN = { depth: 0.3, relief: 0.5, stubble: 0 };
const GREY_FLESH: SpeciesFlesh = { ...CLEAN, lips: "#4a3d42", lipShare: 0.5, lids: "#d2ced4", blood: "#a08c94" };
const BLUE_FLESH: SpeciesFlesh = { ...CLEAN, lips: "#35506a", lipShare: 0.5, lids: "#d0d8e0", blood: "#8a9cc0" };
const GREEN_FLESH: SpeciesFlesh = { ...CLEAN, lips: "#55492f", lipShare: 0.5, lids: "#dcdec8", blood: "#b59a68" };
const SMOOTH = { beards: [], stubbles: [0] } as const;
const GITH_BONES = { thigh: { long: 1.05, thick: 0.9 }, calf: { long: 1.07, thick: 0.88 }, upperarm: { long: 1.05, thick: 0.9 }, lowerarm: { long: 1.07, thick: 0.9 }, hand: { long: 1.08, thick: 0.94 }, neck: { long: 1.12, thick: 0.88 }, spine_03: { thick: 0.94 } } as const;

/// Раси людської будови: тіло беруть у ближчого виду, а впізнають їх за зростом, кістяком, вухами, очима й мастю.
const KIN = {
  drow: {
    ...BODIES.elf, ...SMOOTH, name: "Дроу", heightCm: { low: 140, usual: 158, high: 174 }, flesh: GREY_FLESH, cuts: { man: ["mane", "tail"], woman: ["braid", "tail"] },
    skins: ["#5f5a6b", "#524e60", "#6a6274", "#4a4656"], hairs: ["#ece9e4", "#d8d6da", "#f0e6cf"], eyes: ["#c8323c", "#b06ad0", "#d98ab0", "#e8e4f0"], gaze: { glow: 0.35, slit: 0, irisSize: 1 },
  },
  eladrin: {
    ...BODIES.elf, ...SMOOTH, name: "Еладрін", face: { ...BODIES.elf.face, ears_long: 1.2, eyes_tilt: 0.35 }, cuts: { man: ["mane", "tail"], woman: ["braid", "curls", "knot"] },
    skins: ["#d8a074", "#e6c3b0", "#b98a63", "#9aa6b8"], hairs: ["#e6eef2", "#d98a2c", "#7d9a52", "#8a4a2c"], eyes: ["#ffb23c", "#8fd05a", "#7cc8f0"], gaze: { glow: 0.45, slit: 0, irisSize: 1 },
  },
  seaElf: {
    ...BODIES.elf, ...SMOOTH, name: "Морський ельф", flesh: BLUE_FLESH, cuts: { man: ["mane", "tail"], woman: ["braid", "tail", "knot"] },
    skins: ["#7b9a98", "#86a3a8", "#6c8a92", "#8fa99e"], hairs: ["#d6e4dc", "#3f7a6a", "#1f3f4a", "#8fc0b0"], eyes: ["#bfe8e0", "#3fa0a8", "#7fd0a0"], gaze: { glow: 0.2, slit: 0, irisSize: 1 },
  },
  shadarKai: {
    ...BODIES.elf, ...SMOOTH, name: "Шадар-Кай", build: { muscle: 0.5, weight: 0.08, proportions: 1 }, face: { ears_long: 1, cheekbones: 0.7, eyes_tilt: 0.25, jaw_narrow: 0.45, jaw_wide: 0 }, flesh: GREY_FLESH, cuts: { man: ["long"], woman: ["long", "braid"] },
    skins: ["#aeaaae", "#a5a2a8", "#b0abac"], hairs: ["#15131a", "#1c1922"], eyes: ["#15131c", "#c8ccd8", "#5a5470"], gaze: { glow: 0.1, slit: 0, irisSize: 1 },
  },
  astralElf: {
    ...BODIES.elf, ...SMOOTH, name: "Астральний ельф", heightCm: { low: 165, usual: 184, high: 202 }, flesh: BLUE_FLESH, cuts: { man: ["mane", "tail"], woman: ["braid", "knot"] },
    skins: ["#aca8b9", "#9c9cb2", "#afa5af"], hairs: ["#dfe3ee", "#c2c8e0", "#9aa0d0"], eyes: ["#9db8ff", "#c7b0ff"], gaze: { glow: 0.5, slit: 0, irisSize: 1 },
  },
  duergar: {
    ...BODIES.dwarf, name: "Дуергар", build: { muscle: 0.78, weight: 0.42, proportions: 0.6 }, face: { dwarf: 1, ears_long: 0.5 }, flesh: { ...GREY_FLESH, stubble: 0.26 },
    skins: ["#77757a", "#66646c", "#8a8688", "#5a5c66"], hairs: ["#e8e4dc", "#c9c6c2", "#a3a09e"], eyes: ["#e0483c", "#ff6a3c", "#c83a30"], gaze: { glow: 0.35, slit: 0, irisSize: 1 },
    beards: ["full", "long"], cuts: { man: [null, "crop", "crop"], woman: ["braid", "knot"] },
  },
  deepGnome: {
    ...BODIES.gnome, name: "Глибинний гном", build: { muscle: 0.6, weight: 0.28, proportions: 0.6 }, face: { gnome: 1, old: 0.83, cheekbones: 0.4, nose_wide: 0.5, ears_long: 0.5, ears_big: 0.5 }, flesh: { ...GREY_FLESH, stubble: 0.2 },
    skins: ["#7d7a78", "#6b6a70", "#8c867c"], hairs: ["#d8d4cc", "#a39f9a", "#8c8884"], eyes: ["#2a2622", "#5a5650", "#8a8a94"],
    beards: ["full", "long", "whiskers"], cuts: { man: [null, "crop", "crop"], woman: ["knot", "curls"] },
  },
  kender: {
    ...BODIES.halfling, ...SMOOTH, name: "Кендер", heightCm: { low: 98, usual: 112, high: 124 }, bones: { thigh: { long: 0.92, thick: 0.94 }, calf: { long: 0.9, thick: 0.94 }, neck: { long: 0.9, thick: 0.92 }, head: { long: 1.32, thick: 1.32 } },
    build: { muscle: 0.42, weight: 0.24, proportions: 0.8 }, face: { halfling: 0.6, ears_long: 0.75, eyes_big: 0.15, smile: 0.3 }, skins: ["#d9ab92", "#c98f6f", "#e3bda8", "#a86f4d"], cuts: { man: ["knot"], woman: ["knot"] },
  },
  goliath: {
    ...HUMAN, name: "Голіаф", heightCm: { low: 215, usual: 226, high: 230 },
    bones: { upperarm: { long: 1.05, thick: 1.36 }, lowerarm: { long: 1.05, thick: 1.36 }, hand: { long: 1.18, thick: 1.32 }, clavicle: { long: 1.4, thick: 1.2 }, spine_02: { long: 1, thick: 1.26 }, spine_03: { long: 1, thick: 1.38 }, neck: { long: 0.86, thick: 1.5 }, thigh: { thick: 1.3 }, calf: { thick: 1.28 }, head: { long: 0.86, thick: 0.86 } },
    build: { muscle: 1, weight: 0.55, proportions: 0.8 }, people: { man: "warrior", woman: "matron" }, face: { ears_round: 1, jaw_wide: 0.5, jaw_narrow: 0, brow_heavy: 0.5, cheekbones: 0.3 }, flesh: { ...GREY_FLESH, stubble: 0.12 }, features: ["goliath-stones"],
    skins: ["#434d59", "#3a4552", "#4e5760", "#343d4a"], hairs: ["#1c1a1a", "#3a3634", "#6d6863"], eyes: ["#b8c8d0", "#6a8ea0", "#a8a48a"], beards: [], marks: [{ paint: { pattern: "rays", side: "both", color: "#5a2620", strength: 0.9 } }, { paint: { pattern: "thorns", side: "both", color: "#2b2628", strength: 0.9 } }, { paint: { pattern: "mask", side: "both", color: "#5a2620", strength: 0.75 } }], cuts: { man: [null], woman: ["braid", "tail", "knot"] },
  },
  firbolg: {
    ...HUMAN, name: "Фірболг", heightCm: { low: 200, usual: 216, high: 230 },
    bones: { upperarm: { long: 1.06, thick: 1.14 }, lowerarm: { long: 1.06, thick: 1.16 }, hand: { long: 1.14, thick: 1.2 }, clavicle: { long: 1.14 }, spine_02: { long: 1, thick: 1.2 }, spine_03: { long: 1, thick: 1.18 }, neck: { long: 0.88, thick: 1.18 }, thigh: { thick: 1.08 }, calf: { thick: 1.1 }, foot: { long: 1.08, thick: 1.14 } },
    build: { muscle: 0.75, weight: 0.68, proportions: 0.65 }, people: { man: "dwarf", woman: "matron" }, face: { ears_long: 0.95, ears_big: 0.5, nose_wide: 1.2, nose_long: 0.8, brow_heavy: 0.3 }, flesh: { ...BLUE_FLESH, lips: "#6a4a4c", stubble: 0.2 },
    skins: ["#6f86a0", "#627a94", "#8391a4", "#8a8478"], hairs: ["#8a4a26", "#a05a30", "#5c3420", "#b8aa98"], eyes: ["#5c8a64", "#6a5234", "#6d8fb0"], beards: ["full", "long", "braids"], cuts: { man: ["mane", "tail"], woman: ["wave", "braid"] },
  },
  aasimar: {
    ...HUMAN, name: "Аазимар", heightCm: { low: 164, usual: 186, high: 206 }, build: { muscle: 0.68, weight: 0.34, proportions: 1 }, people: { man: "bard", woman: "lady" }, face: { ears_round: 1, cheekbones: 0.2 }, cuts: { man: ["mane", "quiff", "tail"], woman: ["wave", "long", "braid"] },
    hairs: ["#f0dca0", "#e8e6e0", "#d8a848", "#8a5a2c"], eyes: ["#f0b840", "#9cc4f0", "#a8dcf0"], gaze: { glow: 0.5, slit: 0, irisSize: 1 },
  },
  kalashtar: {
    ...HUMAN, name: "Калаштар", heightCm: { low: 164, usual: 184, high: 202 }, bones: { neck: { long: 1.08, thick: 0.94 }, thigh: { long: 1.03, thick: 0.96 }, calf: { long: 1.03, thick: 0.95 } }, build: { muscle: 0.5, weight: 0.24, proportions: 1 }, people: { man: "lean", woman: "lady" }, cuts: { man: ["mane", "tail"], woman: ["wave", "long"] }, flesh: { ...HUMAN.flesh, depth: 0.6 },
    face: { ears_round: 1, cheekbones: 0.4, jaw_narrow: 0.35, jaw_wide: 0, eyes_tilt: 0.15 }, eyes: ["#9a7ae8", "#6aa0f0", "#c8a0f8"], gaze: { glow: 0.4, slit: 0, irisSize: 1 },
  },
  githyanki: {
    ...HUMAN, ...SMOOTH, name: "Ґітьянкі", heightCm: { low: 166, usual: 188, high: 206 }, bones: GITH_BONES, build: { muscle: 0.56, weight: 0.05, proportions: 0.85 }, people: { man: "lean", woman: "matron" },
    face: { ears_long: 0.8, jaw_narrow: 0.6, jaw_wide: 0, cheekbones: 0.85, nose_up: 0.5, nose_long: -0.5, nose_wide: 0.25, nose_hook: 0, eyes_tilt: 0.2 }, flesh: GREEN_FLESH,
    skins: ["#b8a552", "#aa9a4c", "#c2b063", "#98944e"], hairs: ["#1c1714", "#2e1a14", "#3a2a22"], eyes: ["#e0c84a", "#2a241c", "#9ab04a"], gaze: { glow: 0, slit: 0, irisSize: 1 }, marks: [{ tattoo: { pattern: "claws", side: "both", color: "#2a2414", strength: 0.9 } }, { tattoo: { pattern: "signs", side: "both", color: "#2a2414", strength: 0.9 } }], cuts: { man: ["knot", "tail", "crest"], woman: ["braid", "tail", "knot"] }, isAgeless: true,
  },
  githzerai: {
    ...HUMAN, ...SMOOTH, name: "Ґітцерай", heightCm: { low: 164, usual: 184, high: 200 }, bones: GITH_BONES, build: { muscle: 0.4, weight: 0.06, proportions: 0.85 }, people: { man: "lean", woman: "matron" },
    face: { ears_long: 0.7, jaw_narrow: 0.6, jaw_wide: 0, cheekbones: 0.9, nose_up: 0.5, nose_long: -0.5, nose_wide: 0.2, nose_hook: 0, old: 0.35 }, flesh: GREEN_FLESH,
    skins: ["#8f9c74", "#7f8c66", "#9aa584", "#86907a"], hairs: ["#3a3630", "#6d6a60", "#1c1a17"], eyes: ["#6a7a6a", "#8a9aa0", "#5a5a48"], cuts: { man: [null], woman: ["braid", "tail"] },
  },
  genasiAir: {
    ...HUMAN, ...SMOOTH, name: "Геназі повітря", build: { muscle: 0.45, weight: 0.2, proportions: 0.95 }, people: { man: "lean", woman: "maiden" }, face: { nose_up: 0, ears_long: 0.55 }, flesh: BLUE_FLESH,
    skins: ["#7fb0d8", "#6fa0d0", "#95c0dc"], hairs: ["#e8eef4", "#c4d8e8"], eyes: ["#a8dcf8", "#86c8f0"], gaze: { glow: 0.55, slit: 0, irisSize: 1 }, marks: [{ paint: { pattern: "spirals", side: "both", color: "#e6f4ff", strength: 0.8 } }, { paint: { pattern: "braid", side: "both", color: "#dceefc", strength: 0.75 } }], cuts: { man: ["mane", "quiff"], woman: ["wave"] },
  },
  genasiEarth: {
    ...HUMAN, name: "Геназі землі", heightCm: { low: 160, usual: 184, high: 206 },
    bones: { upperarm: { thick: 1.16 }, lowerarm: { thick: 1.2 }, hand: { long: 1.06, thick: 1.2 }, clavicle: { long: 1.1 }, spine_02: { long: 1, thick: 1.12 }, spine_03: { long: 1, thick: 1.12 }, neck: { long: 0.84, thick: 1.24 }, thigh: { thick: 1.12 }, calf: { thick: 1.16 } },
    build: { muscle: 0.95, weight: 0.72, proportions: 0.6 }, people: { man: "warrior", woman: "matron" }, face: { ears_round: 1, jaw_wide: 0.55, jaw_narrow: 0, brow_heavy: 0.4 }, flesh: GREY_FLESH, features: ["genasi-stones"], horn: "#4f9a68",
    skins: ["#4a5143", "#3f473b", "#575d4b", "#363d36"], hairs: ["#474b33", "#57553f", "#6e6450"], eyes: ["#6fd08a", "#e0b040"], gaze: { glow: 0.5, slit: 0, irisSize: 1 }, stubbles: [0], beards: ["full", "goatee"], cuts: { man: [null], woman: [null, "knot"] },
  },
  genasiFire: {
    ...HUMAN, name: "Геназі вогню", build: { muscle: 0.65, weight: 0.32, proportions: 0.9 }, people: { man: "lean", woman: "maiden" }, face: { ears_long: 0.45 }, flesh: { lips: "#5a2018", lipShare: 0.6, lids: "#c89a88", depth: 1, blood: "#e0704a", stubble: 0 },
    skins: ["#3c2f2c", "#4a3430", "#5a3a30", "#2f2a2c"], hairs: ["#ff7a1e", "#ff4a14", "#ffb03a"], eyes: ["#ffc83c", "#ff8a2a"], gaze: { glow: 0.9, slit: 0, irisSize: 1 }, stubbles: [0], cuts: { man: ["mane", "quiff"], woman: ["wave", "long"] },
  },
  genasiWater: {
    ...HUMAN, ...SMOOTH, name: "Геназі води", people: { man: "bard", woman: "maiden" }, face: { nose_up: 0, ears_long: 0.4, eyes_big: 0.12 }, flesh: BLUE_FLESH,
    skins: ["#1f8a90", "#2a86a8", "#36988a", "#1c7484"], hairs: ["#5fd0c4", "#3a9ab0", "#8fe0d0"], eyes: ["#a8f0f0", "#5fd0e0"], gaze: { glow: 0.4, slit: 0, irisSize: 1 }, marks: [{ paint: { pattern: "spirals", side: "both", color: "#b8f4ec", strength: 0.6 } }], cuts: { man: ["mane", "tail"], woman: ["long", "wave"] },
  },
  triton: {
    ...HUMAN, ...SMOOTH, name: "Тритон", heightCm: { low: 138, usual: 152, high: 168 }, bones: { upperarm: { thick: 1.08 }, lowerarm: { thick: 1.12 }, hand: { long: 1.12, thick: 1.1 }, foot: { long: 1.2, thick: 1.04 }, clavicle: { long: 1.1 }, spine_03: { long: 1, thick: 1.08 }, neck: { thick: 1.14 }, head: { long: 1.08, thick: 1.08 } }, cuts: { man: ["mane", "tail"], woman: ["wave", "braid"] },
    build: { muscle: 0.8, weight: 0.36, proportions: 0.85 }, people: { man: "warrior", woman: "lady" }, face: { nose_up: 0, ears_long: 0.6, jaw_wide: 0.25, jaw_narrow: 0 }, flesh: BLUE_FLESH, features: ["triton-fins"], horn: "#3f9aa0",
    skins: ["#1c5a9c", "#17488c", "#2a70a8", "#1f6888"], hairs: ["#12202c", "#1f4a4a", "#2a3a6a"], eyes: ["#e8e0a0", "#a0e0e0"], gaze: { glow: 0.25, slit: 0, irisSize: 1 },
  },
  vedalken: {
    ...HUMAN, ...SMOOTH, name: "Ведалкен", heightCm: { low: 176, usual: 194, high: 210 }, bones: { thigh: { long: 1.05, thick: 0.9 }, calf: { long: 1.07, thick: 0.88 }, upperarm: { long: 1.05, thick: 0.88 }, lowerarm: { long: 1.08, thick: 0.88 }, hand: { long: 1.14, thick: 0.92 }, neck: { long: 1.18, thick: 0.88 }, head: { long: 1.05, thick: 1 } },
    build: { muscle: 0.4, weight: 0.2, proportions: 0.95 }, people: { man: "lean", woman: "matron" }, face: { nose_up: 0, ears_round: 1, jaw_narrow: 0.45, jaw_wide: 0, chin_long: 0.4 }, flesh: BLUE_FLESH,
    skins: ["#4d86c0", "#5f96cc", "#3f74ae"], hairs: ["#2a3a52"], eyes: ["#2a2a3a", "#7a5ad0", "#3a5a8a"], cuts: { man: [null], woman: [null] },
  },
  verdan: {
    ...HUMAN, ...SMOOTH, name: "Вердан", heightCm: { low: 110, usual: 152, high: 196 }, build: { muscle: 0.48, weight: 0.26, proportions: 0.8 }, people: { man: "lean", woman: "matron" }, face: { nose_up: 0, ears_long: 1.35, ears_big: 0.5, eyes_big: 0.12 }, flesh: GREEN_FLESH, cuts: { man: ["crop", "tail", "knot"], woman: ["knot", "wave"] },
    skins: ["#7b9268", "#6c8763", "#8f9e6a"], hairs: ["#15130f", "#2a2018", "#2c3a24"], eyes: ["#3a2a1c", "#d8c24a"],
  },
  changeling: {
    ...HUMAN, ...SMOOTH, name: "Змінник", build: { muscle: 0.4, weight: 0.24, proportions: 0.9 }, people: { man: "lean", woman: "maiden" }, face: { nose_up: 0, ears_round: 1, jaw_narrow: 0.35, jaw_wide: 0, eyes_big: 0.2, nose_long: -0.7, nose_wide: -0.4, brow_heavy: -0.4, lips_full: -0.4 }, flesh: { ...GREY_FLESH, lips: "#b4a8a8" },
    skins: ["#cfcac8", "#c2bfc4", "#d4cbc8"], hairs: ["#ece8e2", "#d8d4d0"], eyes: ["#f0f0f0", "#d8dce0"], gaze: { glow: 0.3, slit: 0, irisSize: 1.15, pupil: 0.05 }, cuts: { man: ["mane", "crop", "tail"], woman: ["wave", "bob"] },
  },
  yuanTi: {
    ...HUMAN, ...SMOOTH, name: "Юань-ті", bones: { neck: { long: 1.18, thick: 0.98 }, spine_03: { thick: 0.96 }, lowerarm: { long: 1.04, thick: 0.95 } }, build: { muscle: 0.52, weight: 0.24, proportions: 0.92 }, people: { man: "lean", woman: "lady" }, face: { ears_round: 1, jaw_narrow: 0.4, jaw_wide: 0, cheekbones: 0.5, eyes_tilt: 0.4 }, flesh: GREEN_FLESH,
    skins: ["#75805a", "#808a5c", "#5f6e4c", "#8f8c62"], hairs: ["#15130f", "#2a2018"], eyes: ["#e8c83c", "#c0d84a"], gaze: { glow: 0.1, slit: 1, irisSize: 1, pupil: 0.5 }, marks: [{ tattoo: { pattern: "signs", side: "both", color: "#1f2a14", strength: 0.9 }, paint: { pattern: "braid", side: "both", color: "#2f3a1c", strength: 0.8 } }], cuts: { man: ["tail", null], woman: ["braid", "tail"] },
  },
  shifter: {
    ...HUMAN, name: "Перевертень", bones: { upperarm: { long: 1.04, thick: 1.08 }, lowerarm: { long: 1.08, thick: 1.12 }, hand: { long: 1.12, thick: 1.12 }, clavicle: { long: 1.05 }, neck: { long: 0.9, thick: 1.12 } }, build: { muscle: 0.8, weight: 0.36, proportions: 0.7 }, people: { man: "warrior", woman: "maiden" },
    features: ["shifter-fangs"], horn: "#e4dac0", face: { ears_long: 0.85, brow_heavy: 0.7, nose_wide: 0.55 }, skins: ["#c98f6f", "#a86f4d", "#74503c", "#d9ab92"], hairs: ["#5a3a22", "#3a2a20", "#8a6a48", "#8f8a84"], eyes: ["#e8a02c", "#f0c030", "#c8a838"], gaze: { glow: 0.45, slit: 0, irisSize: 1 },
    stubbles: [0.75], beards: ["short", "full"], cuts: { man: ["mane"], woman: ["wave"] },
  },
  goblin: {
    ...HUMAN, name: "Гоблін", heightCm: { low: 90, usual: 108, high: 125 },
    bones: { upperarm: { long: 1.06, thick: 0.84 }, lowerarm: { long: 1.14, thick: 0.84 }, hand: { long: 1.26, thick: 1.1 }, clavicle: { long: 0.9 }, thigh: { long: 0.86, thick: 0.86 }, calf: { long: 0.86, thick: 0.86 }, foot: { long: 1.24, thick: 1.12 }, neck: { long: 0.7, thick: 0.92 }, head: { long: 1.34, thick: 1.34 } },
    build: { muscle: 0.5, weight: 0.12, proportions: 0.6 }, people: { man: "dwarf", woman: "matron" }, features: ["goblin-teeth"], horn: "#b9a870",
    face: { ears_long: 2, ears_big: 0.6, nose_long: 2.2, nose_hook: 1.8, nose_wide: 1.5, chin_long: 0.5, cheekbones: 0.6, eyes_big: 0.9, mouth_wide: 1, brow_heavy: 0.2, smile: 0.2 }, flesh: { ...GREEN_FLESH, stubble: 0 },
    skins: ["#557a2c", "#6a7d2e", "#4a6b2c", "#7c7430"], hairs: ["#1c1814", "#3a2a1c", "#5a3a20"], eyes: ["#f0c828", "#e8a020", "#d84a20"], gaze: { glow: 0.4, slit: 0, irisSize: 1.15, pupil: 0.7 }, beards: [], stubbles: [0], cuts: { man: [null, "knot"], woman: ["knot", "tail"] },
  },
  hobgoblin: {
    ...HUMAN, name: "Хобгоблін", heightCm: { low: 170, usual: 188, high: 205 },
    bones: { upperarm: { thick: 1.12 }, lowerarm: { long: 1.05, thick: 1.12 }, hand: { long: 1.06, thick: 1.1 }, clavicle: { long: 1.1 }, spine_03: { long: 1, thick: 1.12 }, neck: { long: 0.94, thick: 1.18 }, thigh: { thick: 1.06 } },
    build: { muscle: 0.9, weight: 0.34, proportions: 0.85 }, people: { man: "warrior", woman: "matron" }, features: ["goblin-teeth"], horn: "#b9a87c",
    face: { ears_long: 1.2, ears_big: 0.35, brow_heavy: 0.75, nose_wide: 0.8, nose_long: -0.2, nose_up: 0.35, jaw_wide: 0.5, jaw_narrow: 0, cheekbones: 0.5, mouth_wide: 0.35 }, flesh: { lips: "#5e2a20", lipShare: 0.6, lids: "#c08a70", depth: 0.25, blood: "#b8683f", stubble: 0.2 },
    skins: ["#9a2c14", "#86240f", "#a84a1c", "#6e1c10"], hairs: ["#17120f", "#2c1c16", "#3a1a12"], eyes: ["#e8b030", "#c8881c", "#3a2418"], beards: ["goatee", "short"], cuts: { man: ["knot", "crop", "tail"], woman: ["braid", "tail", "knot"] },
  },
  hexblood: {
    ...HUMAN, ...SMOOTH, name: "Відьмокров", bones: { hand: { long: 1.12, thick: 0.94 }, neck: { long: 1.05, thick: 0.94 } }, build: { muscle: 0.42, weight: 0.22, proportions: 0.9 }, people: { man: "lean", woman: "matron" }, features: ["hexblood-crown"], horn: "#4a3a2c",
    face: { nose_up: 0, ears_long: 0.95, jaw_narrow: 0.3, jaw_wide: 0, cheekbones: 0.3, eyes_tilt: 0.3 }, flesh: BLUE_FLESH,
    skins: ["#6a68b0", "#5a70a4", "#7f64a4", "#5f8468"], hairs: ["#191622", "#2a2230", "#c8c4cc"], eyes: ["#d8d04a", "#b890e8", "#8ad070"], gaze: { glow: 0.35, slit: 0, irisSize: 1 }, cuts: { man: ["mane", "tail"], woman: ["long", "wave"] },
  },
  fairy: {
    ...HUMAN, ...SMOOTH, name: "Фея", isAgeless: true, heightCm: { low: 92, usual: 106, high: 120 },
    bones: { thigh: { long: 1.06, thick: 0.92 }, calf: { long: 1.08, thick: 0.9 }, upperarm: { thick: 0.9 }, lowerarm: { long: 1.03, thick: 0.9 }, neck: { long: 1.08, thick: 0.92 }, head: { long: 1.14, thick: 1.14 } },
    build: { muscle: 0.42, weight: 0.22, proportions: 0.9 }, people: { man: "elf", woman: "maiden" }, features: ["fairy-wings"], horn: "#7e5cc4", face: { ears_long: 1.1, eyes_big: 0.35, eyes_tilt: 0.3, cheekbones: 0.25 },
    skins: ["#f0c0b8", "#e8b898", "#b8d4a8", "#bcb4e4", "#a87454"], hairs: ["#6a3c24", "#a85a72", "#b88a50", "#6e5690", "#8a4028"], eyes: ["#5a9a7a", "#8a5ac0", "#c8783a", "#4a90c0"], cuts: { man: ["wave", "mane"], woman: ["long", "wave", "bob"] },
  },
  satyr: {
    ...HUMAN, name: "Сатир", bones: { thigh: { thick: 1.06 }, calf: { long: 0.98 }, neck: { long: 0.96 } }, build: { muscle: 0.62, weight: 0.3, proportions: 0.85 }, people: { man: "bard", woman: "maiden" },
    features: ["horns-ram", "horns-ram-left", "horns-ram-right", "minotaur-feet"], horn: "#8a745a", hasFurryLimbs: true, face: { ears_long: 0.9, cheekbones: 0.3, chin_long: 0.25, nose_long: 0.25, smile: 0.35 },
    hairs: ["#5a3420", "#3a2418", "#8a5a34", "#7a3a20"], eyes: ["#8a6a2c", "#6a8a44", "#b0803a"], beards: ["goatee"], cuts: { man: ["mane", "wave"], woman: ["wave", "long"] },
  },
  bugbear: {
    ...HUMAN, name: "Ведмебай", isAgeless: true, heightCm: { low: 195, usual: 213, high: 230 },
    bones: { upperarm: { long: 1.1, thick: 1.22 }, lowerarm: { long: 1.14, thick: 1.24 }, hand: { long: 1.16, thick: 1.22 }, clavicle: { long: 1.18 }, spine_02: { thick: 1.16 }, spine_03: { thick: 1.2 }, neck: { long: 0.76, thick: 1.34 }, thigh: { long: 0.95, thick: 1.12 }, calf: { long: 0.94, thick: 1.12 }, head: { long: 1.08, thick: 1.1 } },
    build: { muscle: 0.82, weight: 0.7, proportions: 0.55 }, people: { man: "orc", woman: "matron" }, features: ["goblin-teeth", "leonin-feet"], horn: "#c8b88c", hasFurryLimbs: true, hasFurryFace: true,
    face: { ears_long: 1.6, ears_big: 0.9, brow_heavy: 1.2, nose_wide: 1.5, nose_up: 0.7, nose_long: -0.3, jaw_wide: 0.9, cheekbones: 0.4, mouth_wide: 0.9, smile: -0.2 }, flesh: { lips: "#5a3426", lipShare: 0.6, lids: "#c8a070", depth: 0.4, blood: "#8a5a38", stubble: 0.3 },
    skins: ["#7a5232", "#8f6038", "#5c3c28", "#9a7048"], hairs: ["#2e1d12", "#4a2e1a", "#1c1410", "#6a4426"], eyes: ["#d8a030", "#b8641c", "#4a2e18"], beards: ["full", "long"], cuts: { man: ["mane"], woman: ["mane", "long"] },
  },
  owlin: {
    ...HUMAN, name: "Совин", heightCm: { low: 145, usual: 165, high: 185 },
    bones: { thigh: { thick: 0.92 }, calf: { thick: 0.88 }, lowerarm: { long: 1.05, thick: 0.92 }, clavicle: { long: 1.06 }, spine_03: { long: 1, thick: 1.08 } }, build: { muscle: 0.5, weight: 0.35, proportions: 0.85 }, face: {},
    features: ["owlin-head", "aarakocra-hands", "aarakocra-feet", "aarakocra-wings"], horn: "#3a332e", skins: ["#a8783c", "#8a6a48", "#6a5a4c", "#8f8a84", "#5a3a24"], hairs: ["#2a1d17"], eyes: ["#1c1410", "#4a2e18", "#c8801c", "#d8b030"],
    gaze: { glow: 0, slit: 0, irisSize: 3, pupil: 0.42 }, hasHair: false, pelt: { name: "Пірʼя", spots: 0, belly: 0, pale: "#eee5d6", feathers: true },
  },
  kenku: {
    ...HUMAN, name: "Кенку", heightCm: { low: 135, usual: 153, high: 170 },
    bones: { thigh: { thick: 0.9 }, calf: { long: 1.05, thick: 0.86 }, lowerarm: { long: 1.08, thick: 0.9 }, neck: { long: 1.04 } }, build: { muscle: 0.4, weight: 0.2, proportions: 0.85 }, face: {},
    features: ["kenku-head", "aarakocra-hands", "aarakocra-feet"], horn: "#3c3e48", skins: ["#1f2128", "#1c1c20", "#23222e", "#2c2927"], hairs: ["#17151a"], eyes: ["#2a1c14", "#b8341c", "#c8a030", "#8a9ab0"],
    gaze: { glow: 0, slit: 0, irisSize: 3, pupil: 0.42 }, hasHair: false, pelt: { name: "Пірʼя", spots: 0, belly: 0, feathers: true },
  },
  locathah: {
    ...HUMAN, name: "Локата", heightCm: { low: 155, usual: 175, high: 195 },
    bones: { lowerarm: { long: 1.06 }, hand: { long: 1.1, thick: 1.08 }, clavicle: { long: 1.05 }, spine_02: { thick: 1.1 }, neck: { long: 0.86, thick: 1.24 } }, build: { muscle: 0.6, weight: 0.5, proportions: 0.75 }, face: {},
    features: ["locathah-head", "dragon-hands"], horn: "#8a9a4c", skins: ["#7a7440", "#5c7050", "#4c6a78", "#8a6238", "#4a4c44"], hairs: ["#2a1d17"], eyes: ["#e8882c", "#d8c040", "#c84a2c"],
    gaze: { glow: 0.1, slit: 0, irisSize: 2.2 }, hasHair: false,
  },
  simicHybrid: {
    ...HUMAN, ...SMOOTH, name: "Симічний гібрид", bones: { lowerarm: { long: 1.05, thick: 1.1 }, hand: { long: 1.14, thick: 1.16 }, neck: { long: 1.05 } }, build: { muscle: 0.6, weight: 0.3, proportions: 0.9 }, people: { man: "lean", woman: "lady" },
    features: ["simic-fins", "dragon-hands"], horn: "#2f7f9c", face: { ears_long: 0, nose_up: 0, cheekbones: 0.4, brow_heavy: 0.2 }, flesh: BLUE_FLESH, skins: ["#5a8aa8", "#d8b098", "#6a6cae", "#5a9a84"], hairs: ["#16141c", "#1c2034", "#23504c"],
    eyes: ["#5ce0e8", "#8af0a0", "#e8d060"], gaze: { glow: 0.55, slit: 0, irisSize: 1.2 }, cuts: { man: ["crop", "tail", null], woman: ["knot", "tail", "braid"] }, marks: [{ paint: { pattern: "claws", side: "both", color: "#1f6f94", strength: 0.85 } }],
  },
  wingedTiefling: { ...BODIES.tiefling, name: "Крилатий тифлінг", features: [...BODIES.tiefling.features, "demon-wings"] },
  tortle: {
    ...HUMAN, name: "Черепаха", heightCm: { low: 155, usual: 175, high: 195 },
    bones: { thigh: { long: 0.88, thick: 1.12 }, calf: { long: 0.88, thick: 1.14 }, upperarm: { thick: 1.12 }, lowerarm: { thick: 1.14 }, hand: { long: 1.08, thick: 1.16 }, clavicle: { long: 1.1 }, spine_02: { thick: 1.12 }, spine_03: { long: 1, thick: 1.12 }, neck: { long: 1, thick: 1.2 } },
    build: { muscle: 0.7, weight: 0.68, proportions: 0.6 }, face: {}, features: ["tortle-head", "dragon-hands", "tortle-shell"], horn: "#5e5636",
    skins: ["#6f7d56", "#7e7a58", "#586a5e", "#8a7648", "#5c6248"], hairs: ["#2a1d17"], eyes: ["#c8a030", "#8a5a24", "#5a7a3a"], gaze: { glow: 0, slit: 0, irisSize: 2.2 }, hasHair: false,
  },
  warforged: {
    ...HUMAN, name: "Воєнокований", isAgeless: true, heightCm: { low: 180, usual: 200, high: 220 },
    bones: { upperarm: { thick: 1.2 }, lowerarm: { long: 1.05, thick: 1.26 }, hand: { long: 1.08, thick: 1.16 }, clavicle: { long: 1.14 }, spine_02: { thick: 1.1 }, spine_03: { long: 1, thick: 1.16 }, neck: { long: 0.92, thick: 1.12 }, thigh: { thick: 1.12 }, calf: { thick: 1.16 } },
    build: { muscle: 0.85, weight: 0.4, proportions: 0.7 }, face: {}, features: ["warforged-head", "warforged-hands"], horn: "#8a7a5a", metal: {},
    skins: ["#5c6670", "#7a7e82", "#7c5c3a", "#6a4a3c", "#3e444c"], hairs: ["#2a1d17"], eyes: ["#ffb02c", "#5cc8f0", "#ff6a30", "#8af08a"], gaze: { glow: 1, slit: 0, irisSize: 4.5, pupil: -1 }, hasHair: false,
  },
  autognome: {
    ...BODIES.gnome, ...SMOOTH, name: "Автогном", isAgeless: true, bones: { ...BODIES.gnome.bones, upperarm: { thick: 0.94 }, lowerarm: { thick: 0.94 } }, build: { muscle: 0.4, weight: 0.28, proportions: 0.65 },
    face: { gnome: 0.6, old: 0, cheekbones: 0.3, nose_wide: 0.1, ears_round: 0.6 }, features: ["autognome-gears", "warforged-hands"], horn: "#b08a44", metal: {}, flesh: { ...CLEAN, lips: "#a86a5c", lipShare: 0.7, lids: "#e8ddd0", blood: "#d8b0a0" },
    usual: 2, skins: ["#a87c3c", "#c0983e", "#9a5a38", "#8c9096", "#6e4e30"], hairs: ["#8a4a24", "#3a2a22", "#c8a060", "#d8d4cc"], eyes: ["#4ab8f0", "#5ce0c0", "#f0b040"], gaze: { glow: 0.6, slit: 0, irisSize: 1.15 }, cuts: { man: [null], woman: [null] }, beards: [],
  },
  kobold: {
    ...HUMAN, name: "Кобольд", heightCm: { low: 90, usual: 104, high: 118 },
    bones: { upperarm: { thick: 0.9 }, lowerarm: { long: 1.08, thick: 0.96 }, hand: { long: 1.16, thick: 1.1 }, clavicle: { long: 0.92 }, thigh: { long: 0.88, thick: 0.98 }, calf: { long: 0.86, thick: 0.96 }, foot: { long: 1.16, thick: 1.08 }, neck: { long: 1.08, thick: 1.12 }, head: { long: 1.12, thick: 1.12 } },
    build: { muscle: 0.8, weight: 0.14, proportions: 0.6 }, face: {}, features: ["kobold-head", "dragon-hands", "kobold-tail", "kobold-feet"], horn: "#4a3628",
    usual: 2, skins: ["#74362c", "#85482f", "#5c5a34", "#4a5560", "#7a5a34"], hairs: ["#2a1d17"], eyes: ["#ffb02c", "#e8d048", "#e86a28"], gaze: { glow: 0.5, slit: 1, irisSize: 1 }, pelt: { name: "Луска", spots: 0, belly: 1, scales: true }, hasHair: false,
  },
  lizardfolk: {
    ...HUMAN, name: "Ящеролюд", heightCm: { low: 175, usual: 196, high: 215 },
    bones: { upperarm: { long: 1.04, thick: 1.14 }, lowerarm: { long: 1.06, thick: 1.18 }, hand: { long: 1.12, thick: 1.16 }, clavicle: { long: 1.1 }, spine_02: { thick: 1.06 }, spine_03: { long: 1, thick: 1.12 }, neck: { long: 1, thick: 1.24 }, thigh: { long: 0.94, thick: 1.12 }, calf: { long: 0.94, thick: 1.12 } },
    build: { muscle: 0.88, weight: 0.48, proportions: 0.7 }, face: {}, features: ["lizardfolk-head", "dragon-hands", "dragon-tail"], horn: "#4c4636",
    skins: ["#4c5a3a", "#5e6248", "#3c4a44", "#6e6440", "#4a4640"], hairs: ["#2a1d17"], eyes: ["#d8b838", "#c87a24", "#8fae48"], gaze: { glow: 0.12, slit: 1, irisSize: 2.2 }, hasHair: false,
  },
  grung: {
    ...HUMAN, name: "Ґрунґ", heightCm: { low: 90, usual: 98, high: 110 },
    bones: { upperarm: { thick: 0.84 }, lowerarm: { long: 1.1, thick: 0.88 }, hand: { long: 1.3, thick: 1.08 }, clavicle: { long: 0.94 }, thigh: { long: 0.86, thick: 1.12 }, calf: { long: 0.88, thick: 0.92 }, foot: { long: 1.34, thick: 1.1 }, neck: { long: 0.8, thick: 1.1 }, head: { long: 1.3, thick: 1.3 } },
    build: { muscle: 0.4, weight: 0.42, proportions: 0.5 }, face: {}, features: ["grung-head"], horn: "#c8b088",
    usual: 2, skins: ["#c4601e", "#c49a2c", "#3f7a34", "#2f62a0", "#6a3a86", "#b03024"], hairs: ["#2a1d17"], eyes: ["#e8c02c", "#e07a20", "#c83a24"], gaze: { glow: 0.12, slit: -1, irisSize: 3 }, hasHair: false,
  },
  hadozee: {
    ...HUMAN, name: "Хадозі", heightCm: { low: 150, usual: 168, high: 185 },
    bones: { upperarm: { long: 1.12 }, lowerarm: { long: 1.18, thick: 1.04 }, hand: { long: 1.14, thick: 1.06 }, clavicle: { long: 1.02 }, thigh: { long: 0.92 }, calf: { long: 0.92 }, foot: { long: 1.14 }, neck: { long: 0.9, thick: 1.1 } },
    build: { muscle: 0.62, weight: 0.32, proportions: 0.6 }, face: {}, features: ["hadozee-head"], horn: "#4a3a2c",
    usual: 2, skins: ["#8a5a30", "#a8753c", "#5c4030", "#8c8278", "#3c302a"], hairs: ["#2a1d17"], eyes: ["#8a5a24", "#5a3a1c", "#a8842c"], gaze: { glow: 0, slit: 0, irisSize: 2.2 }, hasHair: false, pelt: { name: "Шерсть", spots: 0, belly: 1 },
  },
  loxodon: {
    ...HUMAN, name: "Локсодон", heightCm: { low: 205, usual: 220, high: 230 },
    bones: { upperarm: { thick: 1.36 }, lowerarm: { thick: 1.4 }, hand: { long: 1.12, thick: 1.34 }, clavicle: { long: 1.28, thick: 1.2 }, spine_02: { long: 1, thick: 1.24 }, spine_03: { long: 1, thick: 1.28 }, neck: { long: 0.9, thick: 1.4 }, thigh: { thick: 1.32 }, calf: { thick: 1.36 } },
    build: { muscle: 0.8, weight: 0.85, proportions: 0.6 }, face: {}, features: ["loxodon-head"], horn: "#ddd0b4",
    skins: ["#7c7a78", "#8c8478", "#646a70", "#9a8c80", "#545250"], hairs: ["#2a1d17"], eyes: ["#6a4a24", "#8a6a2c", "#4a3a2c"], gaze: { glow: 0, slit: 0, irisSize: 2.2 }, hasHair: false,
  },
  centaur: {
    ...HUMAN, name: "Кентавр", heightCm: { low: 190, usual: 206, high: 226 },
    build: { muscle: 0.6, weight: 0.46, proportions: 0.5 }, features: ["centaur-steed"],
    hairs: ["#75422b", "#7b4f2c", "#6a3a24", "#4a3324"],
  },
  thriKreen: {
    ...HUMAN, name: "Три-крін", heightCm: { low: 170, usual: 190, high: 210 },
    bones: { upperarm: { long: 1.05, thick: 0.86 }, lowerarm: { long: 1.12, thick: 0.9 }, hand: { long: 1.12, thick: 1.04 }, clavicle: { long: 1.04 }, spine_02: { thick: 0.94 }, thigh: { thick: 0.88 }, calf: { long: 1.06, thick: 0.88 }, neck: { long: 1.04 }, head: { long: 1.12, thick: 1.12 } },
    build: { muscle: 0.45, weight: 0.15, proportions: 0.85 }, face: {}, features: ["thri-kreen-head", "thri-kreen-limbs", "dragon-hands", "aarakocra-feet"], horn: "#5e4422",
    usual: 2, skins: ["#a8803c", "#8e6a34", "#6e7a38", "#4a5a3c", "#7a4a30"], hairs: ["#2a1d17"], eyes: ["#3a1210", "#1c1a18", "#5a3a10", "#2c4a20"], gaze: { glow: 0.05, slit: 0, irisSize: 4.5, pupil: -1 }, hasHair: false,
  },
  plasmoid: {
    ...HUMAN, name: "Плазмоїд", heightCm: { low: 150, usual: 176, high: 200 },
    build: { muscle: 0.35, weight: 0.5, proportions: 0.6 }, face: {}, features: ["plasmoid-head"], horn: "#cfe8d8",
    usual: 1, skins: ["#1f9a62", "#1f8f96", "#2a86a8", "#6a4fb0", "#b8862a", "#a8463a"], hairs: ["#2a1d17"], eyes: ["#eafff2", "#fff2c4", "#d4ecff"], gaze: { glow: 1, slit: 0, irisSize: 4.5, pupil: -1 }, hasHair: false, isSlime: true, isAgeless: true,
  },
  giff: {
    ...HUMAN, name: "Гіфф", heightCm: { low: 195, usual: 212, high: 230 },
    bones: { upperarm: { thick: 1.36 }, lowerarm: { thick: 1.36 }, hand: { long: 1.06, thick: 1.3 }, clavicle: { long: 1.26, thick: 1.2 }, spine_02: { long: 1, thick: 1.3 }, spine_03: { long: 1, thick: 1.3 }, neck: { long: 0.86, thick: 1.45 }, thigh: { long: 0.92, thick: 1.32 }, calf: { long: 0.9, thick: 1.34 } },
    build: { muscle: 0.72, weight: 1, proportions: 0.5 }, face: {}, features: ["giff-head"], horn: "#d8caa8",
    skins: ["#6e6068", "#7c6a64", "#5a5660", "#8a7470", "#4c4648"], hairs: ["#2a1d17"], eyes: ["#a8702c", "#6a4424", "#8a8a3c"], gaze: { glow: 0, slit: 0, irisSize: 2 }, hasHair: false,
  },
} as const satisfies Record<string, SpeciesFacts>;

export const HERO_SPECIES = { ...BODIES, ...KIN };
export type HeroSpecies = keyof typeof HERO_SPECIES;
export const listSpecies = () => Object.keys(HERO_SPECIES) as HeroSpecies[];
/// Звіряча голова цілком заміняє людську: ні шолома, ні людських повзунків.
/// Під плащем складеним крилам нема місця, панциру теж.
export const isOnBack = (feature: string) => /-(wings|shell)$/.test(feature);
/// Нижче пояса — кінське тіло: ні штанів, ні взуття, ні плаща.
export const hasSteedBody = (species: HeroSpecies) => readSpecies(species).features.some((feature) => feature.endsWith("-steed"));
export const findBackCover = (species: HeroSpecies) => readSpecies(species).features.find(isOnBack) ?? null;
export const hasBeastHead = (species: HeroSpecies) => readSpecies(species).features.some((feature) => feature.endsWith("-head"));
export const readSpecies = (species: HeroSpecies): SpeciesFacts => HERO_SPECIES[species];
/// Обличчя автогнома людське, але металеве: повзунки рис діють, а волосся й брів немає.
export const growsHair = (species: HeroSpecies) => readSpecies(species).hasHair && !readSpecies(species).metal;
