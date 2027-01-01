import type { CreatureRig } from "../creatures/creature-rig";
import { findPush, growBall, track } from "./body-parts";
import type { Bend } from "./body-poses";
import { finish, loft, mix, type BoneSeed, type Corner, type Dye, type GrownBody, type Ring, type Spot } from "./grown-bodies";
import { findIn, flip, growEyes, SIDES, stretch, type Key } from "./risen-bodies";

const TALL = 1.75;
const CLODS = 7;
const [SKIN, HOLLOW, BONE, PIT, HAIR, SHROUD, NAIL, SOIL]: Dye[] = [[0, 0.05, 0, 0.8], [0, 0.45, 0.1, 0.55], [0.4, 0, 0, 0.9], [0, 1, 0, 0.02], [0, 0.85, 0, 0.35], [0, 0.15, 1, 0.65], [0, 0.75, 0, 0.6], [0, 1, 0.1, 0.85]];
const findClodTurn = (at: number) => (at / CLODS) * Math.PI * 2 + ((at * 3) % 4) * 0.17;
const findClodAway = (at: number) => 0.34 + ((at * 5) % 4) * 0.06;

/// Висохлий мрець у зітлілому савані: ребра, вузлуваті суглоби, порожні очниці, пазурі. У ґуля навколо ніг ще й вивернута земля.
export function growDead(isBuried: boolean): GrownBody {
  const seeds: BoneSeed[] = [
    ["ground", null, [0, 0, 0]], ["root", "ground", [0, 0.95, 0]], ["spine", "root", [0, 1.08, -0.02]], ["chest", "spine", [0, 1.28, -0.02]], ["head", "chest", [0, 1.54, 0]], ["jaw", "head", [0, 1.65, 0.01]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [
      [`arm${name}`, "chest", [side * 0.19, 1.44, -0.01]], [`fore${name}`, `arm${name}`, [side * 0.25, 1.14, -0.02]], [`hand${name}`, `fore${name}`, [side * 0.27, 0.86, 0.02]],
      [`thigh${name}`, "root", [side * 0.095, 0.92, 0]], [`shin${name}`, `thigh${name}`, [side * 0.11, 0.5, 0.02]], [`foot${name}`, `shin${name}`, [side * 0.11, 0.08, -0.01]],
    ]),
    ...Array.from({ length: isBuried ? CLODS : 0 }, (_, at): BoneSeed => [`clod${at}`, "ground", [Math.sin(findClodTurn(at)) * findClodAway(at), 0, Math.cos(findClodTurn(at)) * findClodAway(at)]]),
  ];
  const find = findIn(seeds);
  const wrap = (dye: Dye, sides: number, steps: number, ...keys: Key[]) => loft(stretch(find, keys, steps), { dye, sides });
  const trunk = [
    ...wrap(SKIN, 14, 3, ["root", [0, 0.85, 0], 0.09, 0.07], ["root", [0, 0.93, 0], 0.145, 0.095], ["root", [0, 1.0, 0], 0.13, 0.075], ["spine", [0, 1.09, -0.025], 0.088, 0.052], ["spine", [0, 1.18, -0.02], 0.112, 0.068]),
    ...wrap(HOLLOW, 14, 3, ["spine", [0, 1.17, -0.02], 0.112, 0.066], ["chest", [0, 1.28, -0.005], 0.142, 0.092], ["chest", [0, 1.4, -0.01], 0.155, 0.092], ["chest", [0, 1.47, -0.02], 0.125, 0.065]),
    ...wrap(SKIN, 10, 3, ["chest", [0, 1.44, -0.025], 0.16, 0.06], ["chest", [0, 1.49, -0.02], 0.09, 0.055], ["chest", [0, 1.52, 0], 0.045, 0.045], ["head", [0, 1.6, 0.02], 0.042, 0.045]),
    ...Array.from({ length: 9 }, (_, at) => growBall(find(at < 3 ? "spine" : "chest"), [0, 1.08 + at * 0.048, -0.085 - 0.02 * Math.sin(at * 0.5)], 0.019, 0.02, 0.026, BONE, 6)).flat(),
  ];
  const ribs = SIDES.flatMap(([, side]) => [
    ...Array.from({ length: 6 }, (_, row) => {
      const [y, wide] = [1.43 - row * 0.044, [0.13, 0.15, 0.158, 0.156, 0.146, 0.13][row]];
      return loft(Array.from({ length: 9 }, (_, at): Ring => {
        const turn = 0.25 + (at / 8) * (row > 3 ? 2.2 : 2.7);
        return { at: [side * Math.sin(turn) * wide, y - turn * 0.024, -0.012 - Math.cos(turn) * (0.1 + row * 0.002)], wide: 0.0125, deep: 0.012, bone: find("chest") };
      }), { dye: SKIN, sides: 5, across: [0, 1, 0] });
    }).flat(),
    ...wrap(SKIN, 6, 2, ["chest", flip([0.015, 1.455, 0.055], side), 0.015], ["chest", flip([0.1, 1.485, 0.045], side), 0.013], [side > 0 ? "armL" : "armR", flip([0.19, 1.465, 0], side), 0.02]),
  ]);
  const skull = [
    ...wrap(SKIN, 14, 3, ["head", [0, 1.585, -0.005], 0.05, 0.055], ["head", [0, 1.635, 0.03], 0.058, 0.07], ["head", [0, 1.68, 0.02], 0.076, 0.095], ["head", [0, 1.74, 0], 0.08, 0.105], ["head", [0, 1.8, -0.01], 0.055, 0.072], ["head", [0, 1.822, -0.012], 0.004]),
    ...growBall(find("head"), [0, 1.628, 0.072], 0.036, 0.017, 0.032, PIT, 9), ...growBall(find("head"), [0, 1.668, 0.112], 0.012, 0.018, 0.01, PIT, 6),
    ...[-2, -1, 0, 1, 2].flatMap((at) => [
      ...wrap(BONE, 5, 1, ["head", [at * 0.013, 1.648, 0.1 - at * at * 0.004], 0.0065], ["head", [at * 0.013, 1.628, 0.1 - at * at * 0.004], 0.0045]),
      ...wrap(BONE, 5, 1, ["jaw", [at * 0.012, 1.6, 0.092 - at * at * 0.004], 0.006], ["jaw", [at * 0.012, 1.617, 0.094 - at * at * 0.004], 0.004]),
    ]),
    ...wrap(SKIN, 9, 2, ["jaw", [0, 1.62, 0.0], 0.056, 0.02], ["jaw", [0, 1.596, 0.045], 0.05, 0.018], ["jaw", [0, 1.585, 0.09], 0.03, 0.016], ["jaw", [0, 1.584, 0.108], 0.006]),
    ...SIDES.flatMap(([, side]) => [
      ...growBall(find("head"), flip([0.034, 1.7, 0.093], side), 0.024, 0.021, 0.022, PIT, 8),
      ...wrap(SKIN, 6, 2, ["head", flip([0.008, 1.716, 0.115], side), 0.01], ["head", flip([0.038, 1.728, 0.108], side), 0.012], ["head", flip([0.068, 1.71, 0.07], side), 0.008]),
      ...wrap(SKIN, 6, 2, ["head", flip([0.02, 1.668, 0.108], side), 0.009], ["head", flip([0.05, 1.672, 0.09], side), 0.014], ["head", flip([0.072, 1.685, 0.045], side), 0.007]),
    ]),
    ...growEyes(find("head"), 0.034, 1.699, 0.112, 0.0085),
  ];
  const hair = Array.from({ length: 11 }, (_, at) => {
    const turn = Math.PI * (0.86 + (at / 10) * 1.28);
    const [x, z, low] = [Math.cos(turn), Math.sin(turn), 1.44 + ((at * 7) % 5) * 0.03];
    return wrap(HAIR, 5, 3, ["head", [x * 0.03, 1.822, z * 0.04], 0.02, 0.012], ["head", [x * 0.088, 1.74, z * 0.11], 0.024, 0.012], ["head", [x * 0.1, 1.6, z * 0.12], 0.018, 0.01], ["head", [x * 0.115, low, z * 0.13], 0.003]);
  }).flat();
  const limbs = SIDES.flatMap(([name, side]) => {
    const [arm, fore, hand, thigh, shin, foot] = ["arm", "fore", "hand", "thigh", "shin", "foot"].map((part) => part + name);
    const own = ([x, y, z]: Spot) => flip([x, y, z], side);
    return [
      ...wrap(SKIN, 9, 3, [arm, own([0.14, 1.46, -0.01]), 0.045], [arm, own([0.195, 1.44, -0.01]), 0.052], [arm, own([0.225, 1.3, -0.015]), 0.031], [fore, own([0.25, 1.14, -0.02]), 0.041], [fore, own([0.26, 1.03, 0]), 0.032], [hand, own([0.27, 0.87, 0.02]), 0.023], [hand, own([0.272, 0.8, 0.03]), 0.019, 0.042], [hand, own([0.272, 0.75, 0.035]), 0.01, 0.034]),
      ...[-1.5, -0.5, 0.5, 1.5].flatMap((finger) => [
        ...wrap(SKIN, 6, 2, [hand, own([0.272, 0.77, 0.035 + finger * 0.021]), 0.011], [hand, own([0.287, 0.69, 0.045 + finger * 0.031]), 0.0125], [hand, own([0.276, 0.625, 0.065 + finger * 0.036]), 0.009]),
        ...wrap(NAIL, 5, 2, [hand, own([0.276, 0.635, 0.062 + finger * 0.036]), 0.01], [hand, own([0.254, 0.57, 0.09 + finger * 0.038]), 0.0015]),
      ]),
      ...wrap(SKIN, 6, 2, [hand, own([0.262, 0.82, 0.055]), 0.013], [hand, own([0.245, 0.75, 0.095]), 0.011], [hand, own([0.225, 0.7, 0.115]), 0.002]),
      ...wrap(SKIN, 10, 3, [thigh, own([0.085, 0.95, 0]), 0.08], [thigh, own([0.1, 0.8, 0.01]), 0.066], [thigh, own([0.106, 0.64, 0.015]), 0.044], [shin, own([0.11, 0.5, 0.025]), 0.054], [shin, own([0.112, 0.37, -0.005]), 0.042], [foot, own([0.11, 0.12, -0.01]), 0.027], [foot, own([0.11, 0.05, -0.01]), 0.034, 0.04]),
      ...wrap(SKIN, 8, 2, [foot, own([0.11, 0.04, -0.07]), 0.02], [foot, own([0.113, 0.045, 0.02]), 0.04, 0.034], [foot, own([0.12, 0.022, 0.13]), 0.046, 0.018], [foot, own([0.124, 0.012, 0.175]), 0.02, 0.006]),
    ];
  });
  /// Клапоть савана тримається тіла вгорі й теліпається внизу за стегнами.
  const strip = (from: string, top: Spot, to: string, low: Spot, wide: number) => wrap(SHROUD, 6, 3, [from, top, wide, 0.014], [from, [mix(top[0], low[0], 0.55) * 1.12, mix(top[1], low[1], 0.5), mix(top[2], low[2], 0.5) * 1.2], wide * 1.15, 0.012], [to, low, wide * 0.25, 0.004]);
  const shroud = [
    ...wrap(SHROUD, 14, 2, ["root", [0, 0.92, 0], 0.158, 0.112], ["root", [0, 0.985, 0], 0.15, 0.1], ["spine", [0, 1.05, -0.01], 0.125, 0.082]),
    ...Array.from({ length: 12 }, (_, at) => {
      const turn = (at / 12) * Math.PI * 2 + 0.2;
      const [x, z] = [Math.cos(turn), Math.sin(turn)];
      return strip("root", [x * 0.145, 0.95, z * 0.1], Math.abs(x) < 0.3 ? "root" : x > 0 ? "thighL" : "thighR", [x * 0.2, 0.42 + ((at * 5) % 7) * 0.05, z * 0.17], 0.056);
    }).flat(),
    ...loft(stretch(find, [["chest", [0.17, 1.49, -0.03], 0.055, 0.05], ["chest", [0.1, 1.42, 0.075], 0.05, 0.026], ["chest", [-0.02, 1.28, 0.098], 0.045, 0.018], ["spine", [-0.1, 1.12, 0.055], 0.045, 0.018], ["root", [-0.13, 1.0, 0.03], 0.05, 0.02]], 3), { dye: SHROUD, sides: 7, across: [0.7, 0.7, 0] }),
    ...strip("chest", [0.17, 1.47, -0.07], "spine", [0.13, 1.02, -0.17], 0.06), ...strip("foreR", [-0.262, 1.06, 0.01], "handR", [-0.29, 0.8, -0.07], 0.04), ...strip("armL", [0.225, 1.3, -0.03], "foreL", [0.27, 1.02, -0.1], 0.04),
  ];
  return finish(seeds, [...trunk, ...ribs, ...skull, ...hair, ...limbs, ...shroud, ...(isBuried ? growClods(find) : [])], TALL);
}

function growClods(find: (name: string) => number): Corner[] {
  const lump = (bone: string, turn: number, away: number, size: number, tilt: number) => {
    const place = (out: number, up: number): Spot => [Math.sin(turn) * (away + out), up, Math.cos(turn) * (away + out)];
    return loft([[-0.5, -0.4, 0.5], [-0.35, 0.3, 0.95], [0.1, 0.62, 1], [0.5, 0.75 + tilt, 0.62], [0.72, 0.7 + tilt, 0.05]].map(([out, up, wide], at): Ring => ({ at: place(out * size, up * size), wide: size * wide, deep: size * wide * 0.62, bone: find(bone), dye: [0, 1 - (at % 2) * 0.2, 0.15, 0.7 + (at % 3) * 0.15] })), { dye: SOIL, sides: 6, isFlat: true, across: [Math.cos(turn), 0, -Math.sin(turn)] });
  };
  return Array.from({ length: CLODS }, (_, at) => {
    const [turn, away, size] = [findClodTurn(at), findClodAway(at), [0.21, 0.13, 0.25, 0.14, 0.19, 0.11, 0.23][at]];
    return [...lump(`clod${at}`, turn, away - 0.02, size, 0.2), ...lump(`clod${at}`, turn + 0.42, away + 0.16, 0.28 - size * 0.8, 0), ...lump(`clod${at}`, turn - 0.3, away + 0.3 - (at % 3) * 0.04, 0.05 + (at % 3) * 0.015, 0.1)];
  }).flat();
}

const readBones = ({ find }: CreatureRig) => ({
  trunk: ["root", "spine", "chest", "head", "jaw"].map(find),
  limbs: SIDES.map(([name, side]) => ({ side, joints: ["arm", "fore", "hand", "thigh", "shin", "foot"].map((part) => find(part + name)) })),
});

const CLIMB = {
  sink: track([0, -2.35], [0.13, -1.72], [0.2, -1.78], [0.34, -1.28], [0.44, -1.24], [0.6, -0.74], [0.67, -0.8], [0.84, -0.4], [1, -0.07]),
  lean: track([0.24, 0], [0.42, 14], [0.6, 40], [0.84, 38], [1, 16]),
  curl: track([0.3, 0], [0.42, -14], [0.6, -20], [0.84, 8], [1, 12]),
  first: track([0.2, -174], [0.34, -88], [0.46, -78], [0.6, -34], [0.84, -30], [1, -26]),
  second: track([0.16, -196], [0.26, -172], [0.4, -82], [0.5, -76], [0.62, -30], [0.84, -48], [1, -34]),
  knee: track([0.6, 0], [0.76, -112], [0.88, -84], [1, -22]),
  drag: track([0.7, 12], [0.86, 6], [0.93, -40], [1, 2]),
};
const RISE = {
  sink: track([0, -0.84], [0.6, -0.84], [0.78, -0.43], [1, -0.03]),
  ahead: track([0.58, 0], [0.78, 0.45], [1, 0.84]),
  lean: track([0.36, -90], [0.6, -6], [0.78, 40], [1, 13]),
  thigh: track([0.36, -3], [0.6, -80], [0.78, -132], [1, -19]),
  shin: track([0.4, 4], [0.6, 14], [0.78, 94], [1, 14]),
  foot: track([0.3, 24], [0.6, 10], [0.78, 0], [1, -9]),
  reach: track([0.36, 6], [0.5, 26], [0.62, -40], [0.8, -22], [1.02, -24], [1.3, -74]),
};

export const DEAD_BENDS: Record<"ghoul" | "corpse", (rig: CreatureRig) => Bend> = {
  /// Рука пробиває землю, друга хапається за край, тіло ривками виповзає, підтягує коліно, встає й кричить.
  ghoul: (own) => {
    const { trunk: [root, spine, chest, head, jaw], limbs } = readBones(own);
    const clods = Array.from({ length: CLODS }, (_, at) => own.find(`clod${at}`));
    return (rig, { age, opens }) => {
      const [p, after] = [age / opens, age - opens];
      const strain = Math.sin(age * 31) * (p > 0.4 && p < 0.9 ? 1.6 : 0);
      const roars = track([0.1, 0], [0.4, 1], [1.05, 1], [1.4, 0])(after);
      const breath = Math.sin(age * 2.1);
      rig.shifts[root].set(0, (CLIMB.sink(p) - 0.03 * roars) / TALL, (0.12 * CLIMB.lean(p) / 40) / TALL);
      const lean = CLIMB.lean(p) + strain * 0.5;
      const curl = CLIMB.curl(p);
      rig.bend(root, lean, 0, strain * 0.4);
      rig.bend(spine, 8 + curl - 4 * roars, 5 * Math.sin(p * 9) * (1 - Math.min(1, p)));
      rig.bend(chest, 10 + curl - 4 * roars + breath * 1.5, 8 * Math.sin(p * 8) * Math.max(0, 1 - p));
      rig.bend(head, -lean * 0.5 - curl - 12 - 14 * roars + strain, 14 * Math.sin(after * 1.3) * Math.min(1, Math.max(0, after - 1.4)), 9 * Math.sin(age * 0.9));
      rig.bend(jaw, 6 + 32 * roars + 14 * findPush(p, 0.3, 0.3));
      limbs.forEach(({ side, joints: [arm, fore, hand, thigh, shin, foot] }, at) => {
        const swing = at ? CLIMB.second(p) : CLIMB.first(p);
        const isUp = Math.max(0, Math.min(1, (-swing - 95) / 60));
        const holds = Math.max(0, 1 - Math.abs(p - 0.55) / 0.3);
        rig.bend(arm, swing - (lean + 18 + 2 * curl) * (1 - isUp) * Math.min(1, p * 2) - (at ? 40 : 28) * roars, 0, side * (12 + 14 * holds + (at ? 10 : 2) * roars));
        rig.bend(fore, -10 - 26 * (1 - isUp) * (1 - holds * 0.5) - (at ? 34 : 22) * roars + strain);
        rig.bend(hand, -62 * holds + 18 * roars + isUp * 26 * Math.sin(age * 9), 0, 0);
        const step = at ? CLIMB.drag(p) : CLIMB.knee(p);
        rig.bend(thigh, step - lean * Math.min(1, p) * (p > 0.9 ? 0.75 : 0.9), 0, side * 6);
        rig.bend(shin, at ? 10 + 60 * findPush(p, 0.8, 0.24) : Math.max(14, -step * 0.95));
        rig.bend(foot, at ? 4 : -8);
      });
      clods.forEach((clod, at) => {
        const lifted = track([0.02 + at * 0.02, 0], [0.12 + at * 0.02, 1.25], [0.2 + at * 0.02, 1])(p);
        rig.shifts[clod].y = (-0.42 * (1 - lifted) + 0.05 * findPush(p, 0.3 + at * 0.03, 0.2)) / TALL;
        rig.bend(clod, (6 + at * 3) * findPush(p, 0.34 + at * 0.04, 0.25), 0, 8 * findPush(p, 0.3 + at * 0.04, 0.25));
      });
    };
  },
  /// Лежить навзнак, двічі сіпається, рвучко сідає, підтягує ноги й підводиться; голова висить і лише тоді смикається вгору.
  corpse: (own) => {
    const { trunk: [root, spine, chest, head, jaw], limbs } = readBones(own);
    return (rig, { age, opens }) => {
      const [p, after] = [age / opens, age - opens];
      const [first, second] = [findPush(p, 0.1, 0.09), findPush(p, 0.23, 0.12)];
      const lies = track([0.34, 1], [0.58, 0])(p);
      const wakes = track([0.12, 0], [0.24, 1])(after);
      const twitch = Math.sin(age * 27) * (first + second + findPush(p, 0.6, 0.3) * 0.5 + findPush(after, 0.9, 0.2));
      rig.shifts[root].set(0, (RISE.sink(p) + 0.05 * (first + second)) / TALL, (RISE.ahead(p) - 0.4) / TALL);
      rig.bend(root, RISE.lean(p) - 5 * second, 0, 2 * twitch);
      rig.bend(spine, -16 * (first + 1.4 * second) + 8 * (1 - lies), 7 * findPush(p, 0.4, 0.4));
      rig.bend(chest, -14 * (first + 1.4 * second) + 14 * (1 - lies) - 6 * wakes + Math.sin(age * 1.9) * 1.5, 0, 5 * twitch);
      rig.bend(head, 22 * (1 - lies) * (1 - wakes) - 16 * wakes - 18 * second + 4 * twitch, 26 * lies - 18 * findPush(after, 0.8, 0.5), 24 * (1 - wakes) - 9 * wakes);
      rig.bend(jaw, 12 + 18 * second + 14 * wakes * (0.5 + 0.5 * Math.sin(age * 2.3)));
      limbs.forEach(({ side, joints: [arm, fore, hand, thigh, shin, foot] }, at) => {
        const [jerk, lag] = [at ? second : first, at ? 0.92 : 1];
        rig.bend(arm, RISE.reach(p * lag) - 62 * jerk - RISE.lean(p) * 0.5 * (1 - lies), 0, side * (16 * lies + 8 + 26 * jerk));
        rig.bend(fore, -14 - 46 * jerk - 12 * (1 - lies) + 5 * twitch);
        rig.bend(hand, -28 * jerk + 26 * (1 - lies) + 6 * Math.sin(age * 3 + at));
        rig.bend(thigh, RISE.thigh(p) - 15 * second * (at ? 0 : 1), 0, side * (5 + 5 * lies));
        rig.bend(shin, RISE.shin(p) + 26 * second * (at ? 0 : 1));
        rig.bend(foot, RISE.foot(p));
      });
    };
  },
};
