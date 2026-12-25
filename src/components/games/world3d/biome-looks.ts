import { BIOMES, type Biome } from "@/rules/world3d/nodes";
import type { Tint } from "./mesh-writer";

/// Загальний тон землі біому: за ним місцину впізнають здалеку, ще не бачачи рослин.
export const BIOME_TONES: Record<Biome, Tint> = {
  meadow: [0.74, 1.04, 0.6],
  forest: [0.44, 0.45, 0.4],
  shore: [1.35, 1.3, 1.2],
  marsh: [0.8, 0.66, 0.52],
  autumn: [1.5, 1.06, 0.72],
  rocky: [1.02, 1.04, 1.1],
};
const NEUTRAL: Tint = [1, 1, 1];
/// Рослини болота бурі й тьмяні, у лісі — в затінку крон.
const PLANT_TONES: Partial<Record<Biome, Tint>> = { marsh: [0.74, 0.6, 0.7], forest: [0.72, 0.8, 0.76] };
export const findPlantTone = (biome: Biome | null) => (biome && PLANT_TONES[biome]) || NEUTRAL;
export const findBiomeTone = (biome: Biome | null) => (biome ? BIOME_TONES[biome] : NEUTRAL);
/// Номер біому для шейдера; нуль — дика земля без тону.
export const findBiomeNumber = (biome: Biome | null) => (biome ? BIOMES.indexOf(biome) + 1 : 0);
export const TONES_IN_ORDER: readonly Tint[] = [NEUTRAL, ...BIOMES.map((biome) => BIOME_TONES[biome])];
