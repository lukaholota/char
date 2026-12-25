/// Повзунки обличчя: назва збігається з назвою виліпленої форми голови.
export const FACE_SLIDERS = {
  jaw_wide: "Щелепа", jaw_narrow: "Вузька щелепа", chin_long: "Підборіддя", cheeks_full: "Щоки", cheekbones: "Вилиці", brow_heavy: "Надбрівʼя",
  nose_long: "Довжина носа", nose_wide: "Ширина носа", nose_hook: "Горбинка", nose_up: "Кирпатість",
  eyes_big: "Розмір очей", eyes_tilt: "Розкосість", lips_full: "Губи", mouth_wide: "Ширина рота", smile: "Усмішка",
  ears_big: "Розмір вух", ears_long: "Довжина вух", ears_round: "Заокруглення вух", old: "Вік",
} as const;
export type FaceSlider = keyof typeof FACE_SLIDERS;
type Shares = Readonly<Record<string, number>>;

/// Чим живиться колір обличчя: губи й частка їхньої фарби, відтінок повік, сила природних плям, кровʼяний тон рук.
export type SpeciesFlesh = { lips: string; lipShare: number; lids: string; depth: number; blood: string };

export type SpeciesFacts = {
  name: string;
  heightCm: { low: number; usual: number; high: number };
  /// Скелет виду: множники довжини й товщини кісток, а не лише зріст.
  bones: Readonly<Record<string, { long?: number; thick?: number }>>;
  build: { muscle: number; weight: number; proportions: number };
  face: Shares;
  /// Невідʼємні частини тіла: ікла, роги, хвіст.
  features: readonly string[];
  /// Колір ікл, рогів і кігтів.
  horn: string;
  skins: readonly string[];
  hairs: readonly string[];
  eyes: readonly string[];
  gaze: { glow: number; slit: number };
  flesh: SpeciesFlesh;
  hasHair: boolean;
};

const HUMAN: SpeciesFacts = {
  name: "Людина", heightCm: { low: 150, usual: 180, high: 205 }, bones: {}, build: { muscle: 0.6, weight: 0.45, proportions: 0.8 },
  face: { ears_round: 1, eyes_big: 0.25 }, features: [], horn: "#d9caa8",
  skins: ["#d9ab92", "#c98f6f", "#a86f4d", "#74503c", "#4c3629", "#e3bda8"], hairs: ["#2a1d17", "#4a3324", "#7b4f2c", "#a9824f", "#75422b", "#6d6863"], eyes: ["#6a5234", "#4d6b80", "#5d7048", "#3a2a1c"],
  gaze: { glow: 0, slit: 0 }, flesh: { lips: "#9c3f42", lipShare: 0.5, lids: "#ffffff", depth: 1, blood: "#ff9c8c" }, hasHair: true,
};

export const HERO_SPECIES = {
  human: HUMAN,
  elf: {
    ...HUMAN, name: "Ельф", heightCm: { low: 152, usual: 178, high: 196 },
    bones: { thigh: { long: 1.05, thick: 0.95 }, calf: { long: 1.06, thick: 0.93 }, upperarm: { long: 1.03, thick: 0.92 }, lowerarm: { long: 1.04, thick: 0.92 }, neck: { long: 1.1, thick: 0.92 }, spine_03: { thick: 0.96 } },
    build: { muscle: 0.52, weight: 0.3, proportions: 1 }, face: { ears_long: 1, cheekbones: 0.35, eyes_tilt: 0.5, chin_long: 0.15 },
    skins: ["#e6c3b0", "#cf9f80", "#b98a63", "#8a5d43", "#8d93a8"], hairs: ["#e8dcc0", "#2a1d17", "#a9824f", "#75422b", "#c9ccd2"], eyes: ["#5c8a64", "#6d8fb0", "#a58a3a", "#7a68a8"],
  },
  halfElf: { ...HUMAN, name: "Напівельф", heightCm: { low: 152, usual: 178, high: 195 }, build: { muscle: 0.55, weight: 0.4, proportions: 0.92 }, face: {}, eyes: ["#6a5234", "#5c8a64", "#6d8fb0", "#a58a3a"] },
  dwarf: {
    ...HUMAN, name: "Дварф", heightCm: { low: 118, usual: 134, high: 152 },
    bones: { thigh: { long: 0.74, thick: 1.14 }, calf: { long: 0.74, thick: 1.2 }, foot: { long: 1.08, thick: 1.2 }, upperarm: { long: 0.94, thick: 1.14 }, lowerarm: { long: 0.94, thick: 1.18 }, hand: { long: 1.12, thick: 1.12 }, clavicle: { long: 1.16, thick: 1.08 }, spine_02: { long: 1, thick: 1.1 }, spine_03: { long: 1, thick: 1.1 }, neck: { long: 0.7, thick: 1.15 }, head: { long: 1.24, thick: 1.24 } },
    build: { muscle: 0.8, weight: 0.68, proportions: 0.6 }, face: { ears_round: 1, dwarf: 1 },
    skins: ["#d39c80", "#c98f6f", "#a86f4d", "#74503c"], hairs: ["#75422b", "#4a3324", "#a9824f", "#2a1d17", "#8f8a84"], flesh: { ...HUMAN.flesh, depth: 1.15 },
  },
  gnome: {
    ...HUMAN, name: "Гном", heightCm: { low: 90, usual: 104, high: 122 },
    bones: { thigh: { long: 0.86 }, calf: { long: 0.84 }, foot: { thick: 1.12 }, hand: { long: 1.12, thick: 1.12 }, neck: { long: 0.8 }, head: { long: 1.42, thick: 1.42 } },
    build: { muscle: 0.45, weight: 0.42, proportions: 0.6 }, face: { gnome: 1, old: 0.5, cheekbones: 0.25, nose_wide: 0.5, ears_round: 0.6 }, flesh: { ...HUMAN.flesh, depth: 1.12 },
    hairs: ["#e0d6c4", "#a06844", "#4a3324", "#a9824f", "#7d8ea0"], eyes: ["#4d8fb0", "#5d8a48", "#8a6a34"],
  },
  halfling: {
    ...HUMAN, name: "Напіврослик", heightCm: { low: 90, usual: 106, high: 122 },
    bones: { thigh: { long: 0.9 }, calf: { long: 0.86, thick: 1.05 }, foot: { long: 1.18, thick: 1.2 }, ball: { long: 1.15, thick: 1.2 }, hand: { long: 1.06, thick: 1.08 }, neck: { long: 0.85 }, head: { long: 1.24, thick: 1.24 } },
    build: { muscle: 0.48, weight: 0.55, proportions: 0.65 }, face: { halfling: 1, ears_round: 0.7 }, hairs: ["#5a3a22", "#8a5a30", "#3a261a", "#b0803f"],
  },
  halfOrc: {
    ...HUMAN, name: "Напіворк", heightCm: { low: 170, usual: 193, high: 218 },
    bones: { upperarm: { long: 1.05, thick: 1.1 }, lowerarm: { long: 1.06, thick: 1.12 }, hand: { long: 1.08, thick: 1.1 }, clavicle: { long: 1.08 }, spine_03: { long: 1, thick: 1.07 }, neck: { long: 0.86, thick: 1.12 } },
    build: { muscle: 0.88, weight: 0.52, proportions: 0.75 }, face: { orc: 1 }, features: ["orc-tusks"],
    horn: "#d9cba0", flesh: { lips: "#43302f", lipShare: 0.8, lids: "#cbb6b0", depth: 1.4, blood: "#c9a07c" },
    skins: ["#7c8563", "#6b765a", "#888c72", "#66735f", "#958b6d"], hairs: ["#1c1714", "#2f241d", "#4d4640"], eyes: ["#a8763a", "#8a4f28", "#7a7a50"],
  },
  tiefling: {
    ...HUMAN, name: "Тифлінг", heightCm: { low: 150, usual: 178, high: 200 }, build: { muscle: 0.55, weight: 0.38, proportions: 0.92 },
    face: { tiefling: 1, ears_long: 0.6 }, features: ["tiefling-horns", "tiefling-tail"], horn: "#3d2f30",
    skins: ["#a3564c", "#8d4650", "#b8776a", "#75567c", "#5d5f86"], hairs: ["#1c1518", "#3a1c26", "#2a2238", "#d8cfc8"], eyes: ["#ffc23c", "#ff7a3c", "#e8e4d8", "#e04a4a"], gaze: { glow: 0.6, slit: 0 }, flesh: { lips: "#4a1f2a", lipShare: 0.65, lids: "#b893a4", depth: 1.5, blood: "#e08a90" },
  },
  dragonborn: {
    ...HUMAN, name: "Драконороджений", heightCm: { low: 175, usual: 198, high: 218 },
    bones: { upperarm: { thick: 1.08 }, lowerarm: { thick: 1.12 }, hand: { long: 1.08, thick: 1.12 }, clavicle: { long: 1.06 }, spine_03: { long: 1, thick: 1.06 }, neck: { long: 1.1, thick: 1.12 }, thigh: { thick: 1.05 } },
    build: { muscle: 0.8, weight: 0.5, proportions: 0.8 }, face: {}, features: ["dragon-head", "dragon-hands", "dragon-tail"], horn: "#54473c",
    skins: ["#9a7a3c", "#8a4a36", "#7f8a92", "#4a6a52", "#3f5570", "#a8a49a"], hairs: ["#2a1d17"], eyes: ["#ffb23c", "#d8d04a", "#6fd0c0"], gaze: { glow: 0.25, slit: 1 }, hasHair: false,
  },
} as const satisfies Record<string, SpeciesFacts>;
export type HeroSpecies = keyof typeof HERO_SPECIES;
export const listSpecies = () => Object.keys(HERO_SPECIES) as HeroSpecies[];
export const readSpecies = (species: HeroSpecies): SpeciesFacts => HERO_SPECIES[species];
