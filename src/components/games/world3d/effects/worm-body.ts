import { MathUtils } from "three";
import type { CreatureRig } from "../creatures/creature-rig";
import type { Bend } from "./body-poses";
import { finish, loft, mix, type BoneSeed, type Corner, type Dye, type GrownBody, type Ring, type Spot } from "./grown-bodies";

const TURN = Math.PI * 2;
const JOINTS = 10;
const LIPS = 8;
/// Тут тулуб переходить у губи.
const NECK = 0.9;
const HIDDEN = 0.3;
const SEGMENTS = 17;
const ROWS_PER_SEGMENT = 4;
const FIRST_LIP = 1 + JOINTS;
const TOOTH: Dye = [1, 0, 0, 1.2];
const THROAT: Dye = [0, 1.1, 0, 1.04];
/// Скільки зубів у кільці, де воно на стінці пащі й якої довжини зуб.
const TEETH = [[17, 0.124, 0.992, 0.056], [13, 0.098, 0.965, 0.052], [9, 0.07, 0.93, 0.046]] as const;

const findLipTurn = (at: number) => (at / LIPS) * TURN;
const around = (turn: number, away: number, y: number): Spot => [Math.sin(turn) * away, y, Math.cos(turn) * away];

/// Товстий кільчастий хробак із круглою пащею міноги: губи розводяться вісьмома кістками, зуби сидять трьома колами.
export function growWorm(): GrownBody {
  const seeds: BoneSeed[] = [
    ["root", null, [0, 0, 0]],
    ...Array.from({ length: JOINTS }, (_, joint): BoneSeed => [`worm${joint}`, joint ? `worm${joint - 1}` : "root", [0, (joint / JOINTS) * NECK, 0]]),
    ...Array.from({ length: LIPS }, (_, lip): BoneSeed => [`lip${lip}`, `worm${JOINTS - 1}`, around(findLipTurn(lip), 0.085, NECK)]),
  ];
  return finish(seeds, [...growTrunk(), ...growMouth(), ...growTeeth()], 1);
}

function growTrunk(): Corner[] {
  const rows = SEGMENTS * ROWS_PER_SEGMENT;
  return loft(Array.from({ length: rows + 1 }, (_, row): Ring => {
    const y = mix(-HIDDEN, NECK, row / rows);
    const within = (row % ROWS_PER_SEGMENT) / ROWS_PER_SEGMENT;
    const isGroove = within === 0;
    const thick = (0.088 + 0.03 * Math.sin(MathUtils.clamp((y + 0.1) / 0.95, 0, 1) * Math.PI)) * (isGroove ? 0.84 : 1 + 0.05 * Math.sin(within * Math.PI));
    return { at: [0, y, 0], wide: thick, deep: thick, ...holdJoint(y), dye: isGroove ? [0, 0.85, 0, 1.2] : [within === 0.5 ? 0.16 : 0.04, 0, 0.25, 1.6] };
  }), { dye: [0, 0, 0, 1.6], sides: 18 });
}

function holdJoint(y: number) {
  const along = MathUtils.clamp((y / NECK) * JOINTS - 0.5, 0, JOINTS - 1);
  const joint = Math.floor(along);
  return { bone: 1 + joint, next: 1 + Math.min(JOINTS - 1, joint + 1), share: along - joint };
}

/// Губа й горло — дві окремі трубки: на перегині loft перевернув би кільце й затяг пащу перетинкою.
function growMouth(): Corner[] {
  const lip = [[0.074, 0.9], [0.1, 0.93], [0.124, 0.965], [0.138, 0.99], [0.136, 1]];
  const throat = [[0.136, 1], [0.122, 0.992], [0.1, 0.955], [0.076, 0.92], [0.052, 0.86], [0.04, 0.76], [0.001, 0.74]];
  const wrap = (rows: number[][], findDye: (y: number) => Dye) => loft(rows.map(([thick, y]): Ring => ({ at: [0, y, 0], wide: thick, deep: thick, bone: JOINTS, dye: findDye(y) })), { dye: THROAT, sides: 24 });
  return [...wrap(lip, () => [0.12, 0, 0.3, 1.8]), ...wrap(throat, (y) => (y < 0.93 ? THROAT : [0, 0.7, 0, 1.6]))].map(holdLip);
}

function growTeeth(): Corner[] {
  return TEETH.flatMap(([count, away, y, long], row) => Array.from({ length: count }, (_, at) => {
    const turn = ((at + row * 0.5) / count) * TURN;
    const size = long * (at % 2 ? 0.8 : 1);
    const spots = [[-0.12, 0], [0.45, 0.35], [1, 0.42]].map(([inward, up]) => around(turn, away - size * inward, y + size * up));
    return loft(spots.map((spot, step): Ring => ({ at: spot, wide: [0.24, 0.17, 0.01][step] * size, deep: [0.24, 0.17, 0.01][step] * size, bone: JOINTS })), { dye: TOOTH, sides: 5, across: [Math.cos(turn), 0, -Math.sin(turn)] }).map(holdLip);
  }).flat());
}

/// Що вище над шиєю, то більше губа веде шкіру за собою.
function holdLip(corner: Corner): Corner {
  const { x, y, z } = corner.spot;
  const along = ((Math.atan2(x, z) / TURN + 1) % 1) * LIPS;
  const [lip, share, held] = [Math.floor(along), along % 1, MathUtils.smoothstep(y, NECK - 0.02, NECK + 0.05)];
  return { ...corner, bones: [JOINTS, FIRST_LIP + (lip % LIPS), FIRST_LIP + ((lip + 1) % LIPS), 0], weights: [1 - held, held * (1 - share), held * share, 0] };
}

const ease = (share: number) => MathUtils.smoothstep(share, 0, 1);
const [REARS, STRIKES, HOLDS, REST] = [0.45, 0.6, 1.5, 0.5];

/// Вибивається із землі, відкидається назад із розчепленою пащею, падає вперед і вгризається, а тоді втягується під землю.
export const WORM_BENDS: Record<"worm", (rig: CreatureRig) => Bend> = {
  worm: ({ find }) => {
    const joints = Array.from({ length: JOINTS }, (_, at) => find(`worm${at}`));
    const lips = Array.from({ length: LIPS }, (_, at) => find(`lip${at}`));
    return (rig, { age, opens, left }) => {
      const [grown, sinks] = [ease(age / (opens * 0.85)), ease(1 - (left - 0.08) / 0.75)];
      const time = age - opens * 0.75;
      const freed = ease((time - HOLDS) / REST);
      const rears = ease(time / REARS) * (1 - ease((time - STRIKES) / 0.15));
      const bites = ease((time - STRIKES) / 0.17) * (1 - freed);
      const gnaws = bites * Math.sin((time - STRIKES) * 21) * ease((time - STRIKES - 0.2) / 0.1);
      const out = grown * (1 - sinks);
      rig.shifts[joints[0]].y = -1.25 * (1 - out);
      joints.forEach((joint, at) => {
        const isLow = at < 5;
        const lean = isLow ? -6 - 8 * rears + 17 * bites : 19 + 5 * rears - 3 * bites;
        rig.bend(joint, out * (lean + gnaws * (isLow ? 0.6 : 2)) + 3 * Math.sin(age * 2.6 - at * 0.7), 0, out * (4 * Math.sin(age * 1.8 - at * 0.6) * (1 - bites) + 2.2 * gnaws));
      });
      const spread = mix(-62, 20, Math.max(rears, 0.35 * freed * (1 - sinks) + bites * (0.3 + 0.2 * gnaws / Math.max(bites, 0.01)), 0.25 * grown * (1 - ease(time / REARS))));
      lips.forEach((lip, at) => rig.bend(lip, spread * Math.cos(findLipTurn(at)), 0, -spread * Math.sin(findLipTurn(at))));
    };
  },
};
