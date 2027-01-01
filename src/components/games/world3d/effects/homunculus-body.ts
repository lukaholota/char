import type { CreatureRig } from "../creatures/creature-rig";
import { findPush, growBall, track } from "./body-parts";
import type { Bend } from "./body-poses";
import { finish, loft, type BoneSeed, type Dye, type GrownBody, type Ring, type Spot } from "./grown-bodies";
import { findIn, flip, growEyes, SIDES, stretch, type Key } from "./risen-bodies";

const TALL = 0.8;
const [CLAY, FOLD, BLOOD, WEB, CLAW, MOUTH]: Dye[] = [[0, 0, 0, 0.75], [0, 0.6, 0, 0.5], [0, 0, 1.15, 1.7], [0, 0.25, 0.75, 0.55], [0.7, 0, 0, 0.6], [0, 1, 0.3, 0.3]];

/// Чоловічок із мокрої глини й крові: завеликі голова й вуха, черевце, короткі перетинчасті крила; під ним — та сама грудка, з якої він виліз.
export function growHomunculus(): GrownBody {
  const seeds: BoneSeed[] = [
    ["ground", null, [0, 0, 0]], ["lump", "ground", [0, 0, 0]], ["root", "ground", [0, 0.27, 0]], ["chest", "root", [0, 0.38, 0]], ["head", "chest", [0, 0.49, 0.01]], ["jaw", "head", [0, 0.545, 0.03]], ["tail", "root", [0, 0.26, -0.07]], ["tip", "tail", [0, 0.2, -0.2]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [
      [`ear${name}`, "head", [side * 0.105, 0.6, -0.01]], [`arm${name}`, "chest", [side * 0.085, 0.45, 0]], [`fore${name}`, `arm${name}`, [side * 0.135, 0.34, 0]], [`hand${name}`, `fore${name}`, [side * 0.15, 0.22, 0.025]],
      [`thigh${name}`, "root", [side * 0.055, 0.25, 0]], [`shin${name}`, `thigh${name}`, [side * 0.08, 0.15, 0.03]], [`foot${name}`, `shin${name}`, [side * 0.08, 0.035, 0]],
      [`wing${name}`, "chest", [side * 0.04, 0.44, -0.06]], [`span${name}`, `wing${name}`, [side * 0.19, 0.56, -0.1]],
    ]),
  ];
  const find = findIn(seeds);
  const wrap = (dye: Dye, sides: number, steps: number, ...keys: Key[]) => loft(stretch(find, keys, steps), { dye, sides });
  const trunk = [
    ...wrap(CLAY, 12, 3, ["root", [0, 0.2, 0], 0.04, 0.035], ["root", [0, 0.25, 0.005], 0.085, 0.075], ["root", [0, 0.31, 0.02], 0.098, 0.096], ["chest", [0, 0.38, 0.005], 0.078, 0.07], ["chest", [0, 0.44, 0], 0.088, 0.058], ["chest", [0, 0.475, 0], 0.045, 0.042], ["head", [0, 0.52, 0.01], 0.036, 0.036]),
    ...growBall(find("root"), [0, 0.295, 0.112], 0.012, 0.012, 0.01, FOLD, 6),
    ...[0.42, 0.45].flatMap((y) => wrap(BLOOD, 5, 2, ["chest", [-0.05, y, 0.05], 0.006], ["chest", [0, y - 0.03, 0.074], 0.009], ["root", [0.05, y - 0.09, 0.09], 0.005])),
    ...wrap(CLAY, 7, 3, ["root", [0, 0.27, -0.05], 0.03], ["tail", [0, 0.24, -0.12], 0.02], ["tip", [0.02, 0.2, -0.2], 0.014], ["tip", [0.05, 0.24, -0.3], 0.003]),
  ];
  const head = [
    ...wrap(CLAY, 14, 3, ["head", [0, 0.515, 0.02], 0.05, 0.05], ["head", [0, 0.555, 0.03], 0.09, 0.085], ["head", [0, 0.61, 0.015], 0.115, 0.105], ["head", [0, 0.67, -0.005], 0.1, 0.095], ["head", [0, 0.71, -0.02], 0.055, 0.055], ["head", [0, 0.725, -0.02], 0.004]),
    ...wrap(CLAY, 9, 2, ["head", [0, 0.64, 0.105], 0.014], ["head", [0, 0.6, 0.14], 0.022, 0.018], ["head", [0, 0.575, 0.15], 0.012]),
    ...growBall(find("head"), [0, 0.553, 0.102], 0.052, 0.016, 0.026, MOUTH, 9),
    ...wrap(CLAY, 9, 2, ["jaw", [0, 0.545, 0.03], 0.066, 0.016], ["jaw", [0, 0.53, 0.09], 0.056, 0.015], ["jaw", [0, 0.525, 0.128], 0.02, 0.01]),
    ...[-1, 1].flatMap((side) => wrap(CLAW, 5, 1, ["jaw", [side * 0.026, 0.538, 0.118], 0.007], ["jaw", [side * 0.026, 0.566, 0.122], 0.001])),
    ...SIDES.flatMap(([name, side]) => [
      ...growBall(find("head"), flip([0.047, 0.625, 0.092], side), 0.034, 0.03, 0.024, FOLD, 9),
      ...wrap(CLAY, 7, 2, ["head", flip([0.014, 0.65, 0.12], side), 0.011], ["head", flip([0.05, 0.662, 0.118], side), 0.015], ["head", flip([0.088, 0.64, 0.085], side), 0.008]),
      ...loft(stretch(find, [["head", flip([0.09, 0.6, -0.005], side), 0.03, 0.016], [`ear${name}`, flip([0.15, 0.64, -0.03], side), 0.052, 0.014], [`ear${name}`, flip([0.22, 0.69, -0.06], side), 0.034, 0.01], [`ear${name}`, flip([0.29, 0.74, -0.08], side), 0.003]], 3), { dye: CLAY, sides: 8, across: [0, 1, 0] }),
      ...loft(stretch(find, [["head", flip([0.105, 0.605, 0.012], side), 0.014, 0.004], [`ear${name}`, flip([0.155, 0.64, -0.014], side), 0.034, 0.005], [`ear${name}`, flip([0.225, 0.69, -0.048], side), 0.016, 0.003]], 2), { dye: WEB, sides: 6, across: [0, 1, 0] }),
    ]),
    ...growEyes(find("head"), 0.047, 0.626, 0.114, 0.017),
  ];
  const limbs = SIDES.flatMap(([name, side]) => {
    const own = (at: Spot) => flip(at, side);
    const [arm, fore, hand, thigh, shin, foot] = ["arm", "fore", "hand", "thigh", "shin", "foot"].map((part) => part + name);
    return [
      ...wrap(CLAY, 8, 3, [arm, own([0.06, 0.455, 0]), 0.03], [arm, own([0.095, 0.44, 0]), 0.031], [fore, own([0.135, 0.34, 0]), 0.022], [fore, own([0.142, 0.28, 0.01]), 0.027], [hand, own([0.15, 0.22, 0.025]), 0.019], [hand, own([0.152, 0.185, 0.032]), 0.02, 0.03], [hand, own([0.152, 0.165, 0.036]), 0.008, 0.02]),
      ...[-1, 0, 1].flatMap((finger) => wrap(CLAY, 6, 2, [hand, own([0.152, 0.18, 0.033 + finger * 0.018]), 0.0105], [hand, own([0.162, 0.14, 0.042 + finger * 0.026]), 0.0095], [hand, own([0.148, 0.105, 0.056 + finger * 0.03]), 0.002])),
      ...wrap(CLAY, 8, 3, [thigh, own([0.045, 0.27, 0]), 0.045], [thigh, own([0.07, 0.21, 0.02]), 0.042], [shin, own([0.08, 0.15, 0.03]), 0.028], [shin, own([0.08, 0.09, 0.01]), 0.026], [foot, own([0.08, 0.035, 0]), 0.022], [foot, own([0.08, 0.018, 0]), 0.024]),
      ...[-1, 0, 1].flatMap((toe) => wrap(CLAY, 6, 2, [foot, own([0.08, 0.022, 0]), 0.02, 0.016], [foot, own([0.082 + toe * 0.018, 0.018, 0.05]), 0.013, 0.012], [foot, own([0.084 + toe * 0.028, 0.008, 0.085]), 0.002])),
      ...growWing(find, name, side),
    ];
  });
  return finish(seeds, [...trunk, ...head, ...limbs, ...growLump(find("lump"))], TALL);
}

function growWing(find: (name: string) => number, name: string, side: number) {
  const own = (at: Spot) => flip(at, side);
  const [wing, span] = [`wing${name}`, `span${name}`];
  const tips: Spot[] = [[0.36, 0.6, -0.13], [0.33, 0.44, -0.13], [0.23, 0.36, -0.12]];
  const rod = (from: Spot, to: Spot, bone: string, thick: number) => loft(stretch(find, [[wing === bone ? wing : span, own(from), thick], [bone, own(to), thick * 0.3]], 3), { dye: CLAY, sides: 5 });
  /// Перетинка між пальцями провисає всередину, тож край крила вирізаний.
  const web = [[0, 1], [1, 2]].flatMap(([a, b]) => loft(Array.from({ length: 5 }, (_, at): Ring => {
    const share = at / 4;
    const reach = 1 - 0.3 * Math.sin(Math.PI * share);
    const tip = [0, 1, 2].map((axis) => tips[a][axis] + (tips[b][axis] - tips[a][axis]) * share);
    const base: Spot = [0.19, 0.56, -0.1];
    const middle = base.map((value, axis) => value + (tip[axis] - value) * reach * 0.5) as unknown as Spot;
    return { at: own(middle), wide: Math.hypot(tip[0] - base[0], tip[1] - base[1]) * reach * 0.5, deep: 0.004, bone: find(span) };
  }), { dye: WEB, sides: 4, across: own([(tips[a][0] + tips[b][0]) / 2 - 0.19, (tips[a][1] + tips[b][1]) / 2 - 0.56, 0]) }));
  const inner = loft([0, 0.5, 1].map((share): Ring => ({ at: own([0.05 + share * 0.15, 0.42 + share * 0.05, -0.065 - share * 0.045]), wide: 0.03 + share * 0.085, deep: 0.004, bone: find(wing), next: find(span), share: share * 0.8 })), { dye: WEB, sides: 4, across: [0, 1, 0] });
  return [...rod([0.04, 0.44, -0.06], [0.19, 0.56, -0.1], wing, 0.019), ...tips.flatMap((tip) => rod([0.19, 0.56, -0.1], tip, span, 0.012)), ...web, ...inner];
}

/// Грудка з відбитками пальців, обмотана кривавою жилкою.
function growLump(bone: number) {
  const rows = [[0.27, -0.03], [0.3, 0.03], [0.23, 0.09], [0.2, 0.15], [0.13, 0.21], [0.002, 0.22]];
  const heap = loft(rows.map(([wide, y], at): Ring => ({ at: [0.045 * Math.sin(at * 2.1), y, 0.045 * Math.cos(at * 1.7)], wide, deep: wide * (0.86 + 0.1 * (at % 2)), bone, bump: 0.22 * Math.sin(at * 1.4), dye: at % 3 === 2 ? FOLD : CLAY })), { dye: CLAY, sides: 13 });
  const thumbs = [0.4, 1.5, 2.6].flatMap((turn, at) => growBall(bone, [Math.cos(turn) * 0.21, 0.09 + at * 0.02, Math.sin(turn) * 0.19], 0.035, 0.045, 0.03, FOLD, 8));
  const vein = loft(Array.from({ length: 11 }, (_, at): Ring => {
    const [turn, y] = [0.8 + at * 0.47 + 0.12 * Math.sin(at * 2.6), 0.03 + at * 0.017 + 0.018 * Math.sin(at * 1.9)];
    const away = 0.3 - Math.max(0, y - 0.03) * 0.85;
    return { at: [Math.cos(turn) * away, y, Math.sin(turn) * away * 0.93], wide: (0.012 + 0.006 * Math.sin(at * 2.3)) * (at === 10 ? 0.25 : 1), deep: 0.012, bone };
  }), { dye: BLOOD, sides: 5, across: [0, 1, 0] });
  const crumbs = [0.5, 0.95, 2.4, 3.9, 4.2, 5.6].flatMap((turn, at) => {
    const [away, size] = [0.33 + ((at * 5) % 4) * 0.035, 0.022 + ((at * 7) % 5) * 0.009];
    return growBall(bone, [Math.cos(turn) * away, size * 0.5, Math.sin(turn) * away], size * 1.3, size, size, at % 3 ? CLAY : FOLD, 6);
  });
  return [...heap, ...thumbs, ...vein, ...crumbs];
}

const MOLD = {
  climb: track([0, -0.62], [0.34, -0.5], [0.52, -0.31], [0.6, -0.34], [0.78, -0.13], [0.84, -0.15], [1, 0.02]),
  lump: track([0, 0.2], [0.12, 0.85], [0.24, 0.75], [0.36, 1.15], [0.5, 1.05], [0.95, 0.42]),
  spread: track([0, 0.4], [0.3, 0.9], [0.55, 0.95], [1, 1.3]),
  arm: track([0.4, -178], [0.56, -150], [0.68, -40], [0.9, -20], [1, -14]),
  wing: track([0.7, 0], [1.1, 1]),
};

export const HOMUNCULUS_BENDS: Record<"homunculus", (rig: CreatureRig) => Bend> = {
  /// Грудка сама себе місить, з неї пнеться голова, руки видираються й відштовхуються; чоловічок обтрушується й кліпає крильми.
  homunculus: ({ find }) => {
    const [lump, root, chest, head, jaw, tail, tip] = ["lump", "root", "chest", "head", "jaw", "tail", "tip"].map(find);
    const sides = SIDES.map(([name, side]) => ({ side, joints: ["ear", "arm", "fore", "hand", "thigh", "shin", "foot", "wing", "span"].map((part) => find(part + name)) }));
    return (rig, { age, opens }) => {
      const [p, after] = [age / opens, age - opens];
      const kneads = Math.max(0, 1 - p) * Math.sin(age * 11);
      const shakes = findPush(after, 0.1, 0.6) * Math.sin(age * 38);
      const hop = findPush(after, 0.95, 0.5) + findPush(after, 1.55, 0.45) * 0.6;
      const looks = 34 * Math.sin(Math.max(0, after - 0.7) * 1.9);
      const flaps = MOLD.wing(p) * (hop > 0 ? Math.sin(age * 30) : 0.18 * Math.sin(age * 4));
      const wide = MOLD.spread(p);
      rig.sizes[lump].set(wide * (1 - 0.1 * kneads), MOLD.lump(p) * (1 + 0.16 * kneads), wide * (1 + 0.1 * kneads));
      rig.shifts[root].set(0.02 * kneads, (MOLD.climb(p) + 0.11 * hop) / TALL, 0);
      rig.bend(root, 6 + 12 * findPush(p, 0.6, 0.3), shakes * 14, 5 * kneads);
      rig.bend(chest, 6 * Math.sin(age * 2.4) * 0.4, shakes * 12);
      rig.bend(head, -22 * findPush(p, 0.36, 0.4) + 4, looks + shakes * 20, 10 * Math.sin(age * 1.7));
      rig.bend(jaw, 6 + 26 * findPush(p, 0.42, 0.4) + 18 * hop);
      rig.bend(tail, 16, 20 * Math.sin(age * 3.1));
      rig.bend(tip, 10, 26 * Math.sin(age * 3.1 - 0.8));
      sides.forEach(({ side, joints: [ear, arm, fore, hand, thigh, shin, foot, wing, span] }, at) => {
        rig.bend(ear, 0, side * 10 * hop, side * (-34 * (1 - Math.min(1, p)) + 6 * Math.sin(age * 2.7 + at) - 14 * hop));
        rig.bend(arm, MOLD.arm(p - at * 0.06) - 20 * hop, 0, side * (18 + 22 * hop + 14 * findPush(p, 0.6, 0.35)));
        rig.bend(fore, -24 - 10 * Math.sin(age * 2 + at));
        rig.bend(hand, -30 * findPush(p, 0.6, 0.35));
        const crouch = 16 + 26 * findPush(p, 0.72, 0.4) + 12 * hop;
        rig.bend(thigh, -crouch - 6, 0, side * 5);
        rig.bend(shin, crouch * 2);
        rig.bend(foot, -crouch);
        const folded = 1 - MOLD.wing(p);
        rig.bend(wing, 0, side * 46 * folded, side * (-42 * folded + 32 * flaps));
        rig.bend(span, 0, side * 40 * folded, side * (-70 * folded + 24 * flaps));
      });
    };
  },
};
