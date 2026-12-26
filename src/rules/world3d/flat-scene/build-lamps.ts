import type { MakeId } from "../edit/document";
import type { LightNode } from "../nodes";
import { toMm } from "../units";
import { placePoint, type MapSize } from "./map-size";
import type { FlatScene } from "./scene";

/// Понад тридцять ламп світ не малює рівно: решту майстер бачить у переліку.
export const LAMP_LIMIT = 30;
const LAMP_Y = 1700;
const WARM = 0xffb765;
const LAMP_POWER = 60;
const REACH = { min: 500, max: 60_000 } as const;
const FULL_CIRCLE = 360;

export type LampPlan = { lamps: LightNode[]; extra: number; suns: number; cones: number };

export function buildLamps(lights: FlatScene["lights"], size: MapSize, makeId: MakeId): LampPlan {
  const placed = lights.filter(({ sun }) => !sun);
  const kept = [...placed].sort((a, b) => Number(b.isOn) - Number(a.isOn)).slice(0, LAMP_LIMIT);
  const lamps = kept.map(({ at, look, brightFeet, dimFeet, isOn }): LightNode => {
    const [x, z] = placePoint(at, size);
    return {
      id: makeId("light"), kind: "light", at: [x, LAMP_Y, z], yaw: 0, style: "bare", color: look.color ? parseInt(look.color.slice(1), 16) : WARM, power: LAMP_POWER,
      reach: Math.max(REACH.min, Math.min(REACH.max, toMm(brightFeet + dimFeet))), ...(!isOn && { isOff: true }),
    };
  });
  return { lamps, extra: placed.length - kept.length, suns: lights.length - placed.length, cones: kept.filter(({ look }) => look.coneDegrees < FULL_CIRCLE).length };
}
