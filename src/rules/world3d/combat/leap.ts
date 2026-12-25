import type { SpellSpatialProfile } from "../spells/spatial-profile";

/// Лист персонажа не вантажить довідник простору, тож ключі названо тут; тест звіряє їх із профілями.
const LEAP_SPELLS: readonly string[] = ["misty-step", "far-step", "dimension-door"];

export const isLeapSpell = (key: string) => LEAP_SPELLS.includes(key);

/// Переносить самого заклинача в обрану точку.
export const isLeapProfile = ({ reach, aims, center, shape }: SpellSpatialProfile) => reach === "self" && aims === "point" && center === "point" && shape === null;
