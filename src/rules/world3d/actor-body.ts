import type { Body } from "./space";
import type { Vec3Mm } from "./units";

/// Габарит тіла менший за клітинку: герой Ø0,8 м проходить у двері 1,2 м, великий Ø1,4 м — ні.
const BODIES: Record<string, Body> = {
  TINY: { radius: 200, height: 500 },
  SMALL: { radius: 320, height: 1100 },
  MEDIUM: { radius: 400, height: 1800 },
  LARGE: { radius: 700, height: 2700 },
  HUGE: { radius: 1300, height: 4400 },
  GARGANTUAN: { radius: 2000, height: 6500 },
};

export const findActorBody = (size: string | null | undefined): Body => BODIES[size?.toUpperCase() ?? "MEDIUM"] ?? BODIES.MEDIUM;
/// Місце серед шести розмірів: крізь чужий простір пускає різниця у два.
export const findSizeRank = ({ radius }: Body) => Object.values(BODIES).filter((body) => body.radius < radius).length;
const EYE_SHARE = 0.9;
/// Лежачи герой піднімає голову на лікоть від землі.
const PRONE_EYE_SHARE = 0.25;
export const findEyePoint = (at: Vec3Mm, body: Body, isProne = false): Vec3Mm => [at[0], Math.round(at[1] + body.height * (isProne ? PRONE_EYE_SHARE : EYE_SHARE)), at[2]];
