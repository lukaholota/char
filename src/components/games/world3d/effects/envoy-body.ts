import type { CreatureRig } from "../creatures/creature-rig";
import { findPush, growBall, track } from "./body-parts";
import type { Bend } from "./body-poses";
import { finish, loft, mix, type BoneSeed, type Dye, type GrownBody, type Ring, type Spot } from "./grown-bodies";
import { findIn, flip, SIDES, stretch, type Key } from "./risen-bodies";

const TALL = 2.7;
const [PLATE, TRIM, CLOTH, LINING, GAP, STEEL, SHAFT]: Dye[] = [[0.05, 0, 0, 0.85], [0, 0, 1.15, 1.9], [0, 0.88, 0, 0.75], [0, 0.6, 0.35, 0.6], [0, 1, 0, 0.1], [0.75, 0, 0, 1.95], [0, 0.8, 0.5, 0.5]];
const FOLDS = 9;

/// Посланець іншого плану: високий, у синіх латах із бронзовими краями, глухий шолом із гребенем, плащ до землі й спис із кільцем-знаком.
export function growEnvoy(): GrownBody {
  const seeds: BoneSeed[] = [
    ["ground", null, [0, 0, 0]], ["root", "ground", [0, 1.25, 0]], ["chest", "root", [0, 1.55, 0]], ["head", "chest", [0, 2.06, 0.02]], ["cape1", "chest", [0, 1.98, -0.16]], ["cape2", "cape1", [0, 1.4, -0.24]], ["cape3", "cape2", [0, 0.75, -0.3]],
    ...SIDES.flatMap(([name, side]): BoneSeed[] => [
      [`arm${name}`, "chest", [side * 0.29, 1.9, 0]], [`fore${name}`, `arm${name}`, [side * 0.37, 1.5, -0.01]], [`hand${name}`, `fore${name}`, [side * 0.39, 1.14, 0.06]],
      [`thigh${name}`, "root", [side * 0.13, 1.2, 0]], [`shin${name}`, `thigh${name}`, [side * 0.145, 0.66, 0.02]], [`foot${name}`, `shin${name}`, [side * 0.15, 0.1, 0]], [`flap${name}`, "root", [side * 0.12, 1.22, 0.1]],
    ]),
    ["spear", "handR", [-0.395, 1.06, 0.09]],
  ];
  const find = findIn(seeds);
  const wrap = (dye: Dye, sides: number, steps: number, ...keys: Key[]) => loft(stretch(find, keys, steps), { dye, sides });
  const trunk = [
    ...wrap(GAP, 12, 2, ["root", [0, 1.12, 0], 0.15, 0.11], ["root", [0, 1.32, 0], 0.15, 0.11], ["chest", [0, 1.5, 0], 0.16, 0.12]),
    ...wrap(PLATE, 16, 3, ["chest", [0, 1.44, 0.01], 0.15, 0.115], ["chest", [0, 1.56, 0.02], 0.185, 0.145], ["chest", [0, 1.74, 0.03], 0.255, 0.18], ["chest", [0, 1.88, 0.01], 0.25, 0.155], ["chest", [0, 1.98, 0], 0.14, 0.12]),
    ...wrap(TRIM, 12, 2, ["chest", [0, 1.95, 0], 0.15, 0.135], ["chest", [0, 2.03, 0], 0.13, 0.125], ["chest", [0, 2.08, 0], 0.145, 0.14], ["chest", [0, 2.085, 0], 0.11, 0.105]),
    ...wrap(TRIM, 5, 3, ["chest", [0, 1.5, 0.125], 0.018, 0.02], ["chest", [0, 1.74, 0.208], 0.026, 0.02], ["chest", [0, 1.92, 0.165], 0.014, 0.016]),
    ...wrap(TRIM, 16, 1, ["root", [0, 1.27, 0], 0.172, 0.135], ["root", [0, 1.3, 0], 0.186, 0.15], ["root", [0, 1.35, 0], 0.184, 0.148], ["root", [0, 1.38, 0], 0.168, 0.13]), ...growBall(find("root"), [0, 1.325, 0.15], 0.05, 0.05, 0.025, STEEL, 10),
    ...[0, 1, 2].flatMap((row) => wrap(PLATE, 14, 1, ["root", [0, 1.36 + row * 0.055, 0.005], 0.155, 0.12], ["root", [0, 1.4 + row * 0.055, 0.005], 0.168, 0.132], ["root", [0, 1.42 + row * 0.055, 0.005], 0.15, 0.115])),
  ];
  const helm = [
    ...wrap(PLATE, 14, 3, ["head", [0, 2.04, 0.02], 0.1, 0.11], ["head", [0, 2.14, 0.035], 0.112, 0.135], ["head", [0, 2.26, 0.02], 0.118, 0.14], ["head", [0, 2.37, -0.005], 0.085, 0.105], ["head", [0, 2.45, -0.03], 0.01]),
    ...loft([-1, -0.6, 0, 0.6, 1].map((turn): Ring => ({ at: [Math.sin(turn) * 0.119, 2.225, 0.024 + Math.cos(turn) * 0.143], wide: 0.03, deep: 0.02, bone: find("head") })), { dye: GAP, sides: 6, across: [0, 1, 0] }),
    ...loft([-0.72, -0.4, -0.12].concat([0.12, 0.4, 0.72]).map((turn): Ring => ({ at: [Math.sin(turn) * 0.128, 2.225, 0.03 + Math.cos(turn) * 0.146], wide: Math.abs(turn) < 0.2 ? 0.003 : 0.0115, deep: 0.01, bone: find("head") })), { dye: [0, 0, 0, 3], sides: 6, across: [0, 1, 0] }),
    ...wrap(TRIM, 5, 2, ["head", [0, 2.06, 0.15], 0.014, 0.02], ["head", [0, 2.18, 0.183], 0.018, 0.016], ["head", [0, 2.34, 0.135], 0.014], ["head", [0, 2.47, -0.02], 0.016, 0.03]),
    /// Гребінь півмісяцем від чола до потилиці.
    ...loft(Array.from({ length: 9 }, (_, at): Ring => { const turn = -0.5 + (at / 8) * 2.5; return { at: [0, 2.27 + Math.cos(turn) * 0.235, -0.01 - Math.sin(turn) * 0.23], wide: 0.012, deep: 0.05 * Math.sin((Math.PI * (at + 0.4)) / 8.8), bone: find("head") }; }), { dye: TRIM, sides: 6 }),
    ...SIDES.flatMap(([, side]) => wrap(TRIM, 5, 3, ["head", flip([0.11, 2.2, 0.02], side), 0.02, 0.035], ["head", flip([0.17, 2.33, -0.05], side), 0.014, 0.04], ["head", flip([0.19, 2.52, -0.13], side), 0.002])),
  ];
  const limbs = SIDES.flatMap(([name, side]) => {
    const own = (at: Spot) => flip(at, side);
    const [arm, fore, hand, thigh, shin, foot, flap] = ["arm", "fore", "hand", "thigh", "shin", "foot", "flap"].map((part) => part + name);
    const shoulder = [0, 1, 2].flatMap((row) => [
      ...wrap(PLATE, 12, 2, [arm, own([0.2 + row * 0.05, 2.03 - row * 0.07, 0]), 0.05, 0.08], [arm, own([0.3 + row * 0.035, 1.985 - row * 0.085, 0]), 0.125 - row * 0.012, 0.15 - row * 0.012], [arm, own([0.375 + row * 0.015, 1.9 - row * 0.09, 0]), 0.1 - row * 0.008, 0.15 - row * 0.012]),
      ...wrap(TRIM, 12, 1, [arm, own([0.366 + row * 0.015, 1.91 - row * 0.09, 0]), 0.106 - row * 0.008, 0.156 - row * 0.012], [arm, own([0.378 + row * 0.015, 1.893 - row * 0.09, 0]), 0.104 - row * 0.008, 0.154 - row * 0.012]),
    ]);
    return [
      ...shoulder,
      ...wrap(GAP, 9, 2, [arm, own([0.29, 1.88, 0]), 0.075], [fore, own([0.37, 1.5, -0.01]), 0.06], [hand, own([0.39, 1.14, 0.06]), 0.04]),
      ...wrap(PLATE, 10, 2, [arm, own([0.335, 1.68, 0]), 0.075], [arm, own([0.36, 1.55, -0.01]), 0.07]), ...growBall(find(fore), own([0.375, 1.5, -0.02]), 0.066, 0.07, 0.074, TRIM, 9),
      ...wrap(PLATE, 10, 3, [fore, own([0.378, 1.44, 0]), 0.064], [fore, own([0.385, 1.33, 0.02]), 0.082], [fore, own([0.39, 1.2, 0.045]), 0.055]), ...wrap(TRIM, 10, 1, [fore, own([0.39, 1.2, 0.045]), 0.06], [fore, own([0.391, 1.17, 0.05]), 0.076], [hand, own([0.391, 1.155, 0.053]), 0.06]),
      ...growBall(find(hand), own([0.394, 1.07, 0.08]), 0.045, 0.07, 0.06, PLATE, 9), ...[-1, 0, 1].flatMap((finger) => growBall(find(hand), own([0.375, 1.065 + finger * 0.036, 0.128]), 0.04, 0.017, 0.026, PLATE, 7)),
      ...wrap(PLATE, 12, 3, [thigh, own([0.115, 1.22, 0]), 0.12], [thigh, own([0.135, 1.0, 0.01]), 0.115], [thigh, own([0.142, 0.76, 0.02]), 0.085], [shin, own([0.145, 0.66, 0.02]), 0.07]),
      ...growBall(find(shin), own([0.146, 0.665, 0.055]), 0.078, 0.095, 0.065, TRIM, 9),
      ...wrap(PLATE, 12, 3, [shin, own([0.146, 0.6, 0.02]), 0.076], [shin, own([0.147, 0.44, 0]), 0.095], [shin, own([0.149, 0.2, 0]), 0.062], [foot, own([0.15, 0.1, 0]), 0.072]),
      ...wrap(TRIM, 5, 2, [shin, own([0.146, 0.58, 0.1]), 0.012], [shin, own([0.147, 0.42, 0.098]), 0.016], [shin, own([0.149, 0.2, 0.062]), 0.008]),
      ...wrap(PLATE, 9, 2, [foot, own([0.15, 0.06, -0.09]), 0.05, 0.05], [foot, own([0.152, 0.065, 0.05]), 0.072, 0.06], [foot, own([0.157, 0.035, 0.18]), 0.06, 0.032], [foot, own([0.16, 0.02, 0.27]), 0.008]),
      /// Стулки поясного обладунку й полотнище між ними.
      ...wrap(PLATE, 8, 2, [flap, own([0.13, 1.28, 0.1]), 0.09, 0.04], [flap, own([0.165, 1.1, 0.125]), 0.1, 0.035], [flap, own([0.18, 0.94, 0.125]), 0.05, 0.02]), ...wrap(TRIM, 8, 1, [flap, own([0.176, 0.98, 0.126]), 0.078, 0.03], [flap, own([0.18, 0.93, 0.126]), 0.052, 0.026], [flap, own([0.181, 0.92, 0.126]), 0.01]),
      ...wrap(CLOTH, 7, 3, [flap, own([0.05, 1.27, 0.12]), 0.055, 0.02], [flap, own([0.05, 0.95, 0.16]), 0.06, 0.016], [flap, own([0.045, 0.55, 0.17]), 0.055, 0.012], [flap, own([0.04, 0.42, 0.17]), 0.008, 0.004]),
    ];
  });
  const cape = Array.from({ length: FOLDS }, (_, at) => {
    const lean = (at / (FOLDS - 1)) * 2 - 1;
    const [curve, isOuter] = [1 - lean * lean, at % 2 === 0];
    const key = (bone: string, spread: number, y: number, back: number, wide: number, deep: number): Key => [bone, [lean * spread, y, -back - curve * 0.09 + (isOuter ? 0 : 0.035)], wide, deep];
    return wrap(isOuter ? CLOTH : LINING, 8, 3, key("cape1", 0.24, 2.02, 0.05, 0.055, 0.035), key("cape1", 0.33, 1.8, 0.14, 0.066, 0.05), key("cape2", 0.38, 1.35, 0.2, 0.076, 0.055), key("cape3", 0.47, 0.75, 0.27, 0.09, 0.06), key("cape3", 0.58, 0.12 + 0.05 * (at % 3), 0.38, 0.1, 0.05), key("cape3", 0.59, 0.06 + 0.06 * (at % 3), 0.39, 0.02, 0.01));
  }).flat();
  const pole = (y: number, wide: number, deep = wide): Key => ["spear", [-0.395, y, 0.09], wide, deep];
  const spear = [
    ...wrap(SHAFT, 8, 1, pole(0.04, 0.004), pole(0.06, 0.02), pole(1.0, 0.019), pole(2.2, 0.018)), ...[0.12, 0.92, 1.24, 2.16].flatMap((y) => wrap(TRIM, 8, 1, pole(y, 0.02), pole(y + 0.015, 0.031), pole(y + 0.05, 0.031), pole(y + 0.065, 0.02))),
    ...wrap(STEEL, 4, 2, pole(2.2, 0.02, 0.018), pole(2.34, 0.062, 0.018), pole(2.55, 0.034, 0.012), pole(2.76, 0.001)),
    ...loft(Array.from({ length: 21 }, (_, at): Ring => { const turn = (at / 20) * Math.PI * 2; return { at: [-0.395 + Math.sin(turn) * 0.155, 2.34 + Math.cos(turn) * 0.155, 0.09], wide: 0.02, deep: 0.017, bone: find("spear") }; }), { dye: TRIM, sides: 7, across: [0, 0, 1] }),
    ...[0.8, 2.3, 3.98, 5.48].flatMap((turn) => loft([0.14, 0.2, 0.27].map((away, at): Ring => ({ at: [-0.395 + Math.sin(turn) * away, 2.34 + Math.cos(turn) * away, 0.09], wide: mix(0.024, 0.001, at / 2), deep: mix(0.014, 0.001, at / 2), bone: find("spear") })), { dye: TRIM, sides: 5, across: [0, 0, 1] })),
  ];
  return finish(seeds, [...trunk, ...helm, ...limbs, ...cape, ...spear], TALL);
}

const STRIDE = {
  ahead: track([0, -0.45], [0.36, 0.05], [0.42, 0.12], [0.72, 0.72], [0.78, 0.78], [1, 1.02]),
  left: track([0, 14], [0.32, -34], [0.42, -20], [0.72, 24], [0.84, 10], [1, -5]),
  right: track([0, -8], [0.36, 26], [0.5, -10], [0.7, -34], [0.84, -16], [1, 5]),
};

export const ENVOY_BENDS: Record<"envoy", (rig: CreatureRig) => Bend> = {
  /// Ступає з розриву двома важкими кроками, ставить спис у землю й оглядає місце; плащ доганяє тіло.
  envoy: ({ find }) => {
    const [root, chest, head, spear, ...capes] = ["root", "chest", "head", "spear", "cape1", "cape2", "cape3"].map(find);
    const [left, right] = SIDES.map(([name]) => ["arm", "fore", "hand", "thigh", "shin", "foot", "flap"].map((part) => find(part + name)));
    return (rig, { age, opens }) => {
      const [p, after] = [age / opens, age - opens];
      const walks = Math.max(0, Math.min(1, (1.04 - p) / 0.1));
      const lifts = findPush(after, 0.05, 0.5);
      const slam = after > 0.5 ? Math.exp(-(after - 0.5) * 6) * Math.cos((after - 0.5) * 22) : 0;
      const breath = Math.sin(age * 1.3);
      const dips = findPush(p, 0.3, 0.14) + findPush(p, 0.66, 0.14);
      rig.shifts[root].set(0, (-0.045 * dips * walks - 0.02 * slam) / TALL, STRIDE.ahead(p) / TALL);
      rig.bend(root, 5 * walks, 7 * Math.sin(p * 9) * walks);
      rig.bend(chest, 4 * walks - 2 + breath + 2 * slam, -9 * Math.sin(p * 9) * walks);
      const looks = track([0.8, 0], [1.3, 24], [1.9, 24], [2.5, -18])(after);
      rig.bend(head, 9 * (1 - Math.min(1, p)) + 2 - 5 * lifts, looks);
      ([[left, STRIDE.left(p)], [right, STRIDE.right(p)]] as const).forEach(([[arm, fore, hand, thigh, shin, foot, flap], swing], at) => {
        const side = at ? -1 : 1;
        const bent = Math.max(0, -swing) * 1.05 + 5;
        rig.bend(thigh, swing, 0, side * 2);
        rig.bend(shin, bent);
        rig.bend(foot, -swing - bent);
        rig.bend(flap, Math.min(0, swing) * 0.75 - 3 - breath);
        const [raised, folded] = at ? [-24 - 30 * lifts + 6 * slam, -46 - 12 * lifts] : [-swing * 0.5 - 6, -18];
        rig.bend(arm, raised, 0, side * (at ? 10 : 8));
        rig.bend(fore, folded);
        rig.bend(hand, at ? 0 : -6);
        /// Древко лишається прямовисним, хоч як ходить рука.
        if (at) rig.bend(spear, -raised - folded - 9 * walks, 0, side * -10);
      });
      capes.forEach((cape, at) => rig.bend(cape, (at ? 7 : 3) * walks * (1 + 0.6 * Math.sin(age * 5 - at)) + (1.5 + at) * Math.sin(age * 1.7 - at * 0.9) + 5 * lifts, (2 + at) * Math.sin(age * 1.1 - at)));
    };
  },
};
