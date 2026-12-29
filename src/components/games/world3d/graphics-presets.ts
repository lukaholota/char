import { findStageQuality, SHEET_SETS, type SheetSet, type WorldProfile, type WorldTuning } from "../world-client";

type Levels<Values> = Record<WorldProfile, Values>;

const SHADOWS: Levels<{ sunShadow: number; lamps: number; spareFlames: number; hasLampShadows: boolean }> = {
  economy: { sunShadow: 1024, lamps: 3, spareFlames: 3, hasLampShadows: false },
  light: { sunShadow: 1536, lamps: 3, spareFlames: 4, hasLampShadows: false },
  high: { sunShadow: 3072, lamps: 6, spareFlames: 6, hasLampShadows: true },
  ultra: { sunShadow: 4096, lamps: 6, spareFlames: 6, hasLampShadows: true },
};
const PLANTS: Levels<{ grass: number }> = { economy: { grass: 2500 }, light: { grass: 6000 }, high: { grass: 24_000 }, ultra: { grass: 60_000 } };
const EFFECTS: Levels<{ drops: number; hasShade: boolean }> = {
  economy: { drops: 3200, hasShade: false },
  light: { drops: 3200, hasShade: false },
  high: { drops: 6500, hasShade: true },
  ultra: { drops: 9000, hasShade: true },
};
/// ratio і pixels — стеля щільності й кількості точок кадру, samples — згладжування країв, isDepthFirst — глибина окремим проходом: вершин удвічі більше, зате світло рахується раз на точку.
const SHARPNESS: Levels<{ ratio: number; pixels: number; samples: number; isDepthFirst: boolean }> = {
  economy: { ratio: 1.25, pixels: 600_000, samples: 2, isDepthFirst: false },
  light: { ratio: 1.6, pixels: 1_400_000, samples: 2, isDepthFirst: false },
  high: { ratio: 2, pixels: 1_800_000, samples: 4, isDepthFirst: true },
  ultra: { ratio: 2, pixels: 5_200_000, samples: 4, isDepthFirst: true },
};

/// quality — набір файлів і деталей фігур, істот та ефектів.
export type Graphics = { profile: WorldProfile; quality: "high" | "light"; sheets: SheetSet; fps: number | null } & (typeof SHADOWS)["high"] & (typeof PLANTS)["high"] & (typeof EFFECTS)["high"] & (typeof SHARPNESS)["high"];

export const findGraphics = (profile: WorldProfile, tuning: WorldTuning = {}): Graphics => ({
  profile,
  quality: findStageQuality(profile),
  sheets: SHEET_SETS[tuning.textures ?? profile],
  ...SHADOWS[tuning.shadows ?? profile],
  ...PLANTS[tuning.plants ?? profile],
  ...EFFECTS[tuning.effects ?? profile],
  ...SHARPNESS[tuning.sharpness ?? profile],
  fps: tuning.fps ?? null,
});
