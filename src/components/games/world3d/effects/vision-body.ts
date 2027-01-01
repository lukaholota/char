import type { CreatureRig } from "../creatures/creature-rig";
import { growBall, track } from "./body-parts";
import type { Bend } from "./body-poses";
import { finish, loft, type BoneSeed, type Dye, type GrownBody, type Ring, type Spot } from "./grown-bodies";
import { findIn, stretch, type Key } from "./risen-bodies";

const TALL = 2.1;
const [SMOKE, STONE, SHADOW, ROOF, LIGHT, EARTH]: Dye[] = [[0, 0, 0, 0.4], [0.3, 0, 0.1, 1], [0, 1, 0, 0.05], [0, 0.6, 0.2, 0.05], [0, 0, 0, 3], [0, 0, 0, 0.3]];
const STALKS = 3;
const HILL = 0.92;

/// Димове видіння: стебла диму тримають пагорб, на ньому вежа зі світлом у вікні, подорожній іде до дверей, а над вежею сходить зоря.
export function growVision(): GrownBody {
  const seeds: BoneSeed[] = [["root", null, [0, 0, 0]], ["hill", "root", [0, HILL, 0]], ["tower", "hill", [0.12, HILL + 0.1, -0.04]], ["walker", "hill", [-0.3, HILL + 0.06, 0.16]], ["staff", "walker", [-0.26, HILL + 0.15, 0.18]], ["star", "root", [0.12, 1.98, -0.04]]];
  const find = findIn(seeds);
  const wrap = (dye: Dye, sides: number, steps: number, ...keys: Key[]) => loft(stretch(find, keys, steps), { dye, sides });
  const stalks = Array.from({ length: STALKS }, (_, at) => wrap(SMOKE, 8, 3, ...Array.from({ length: 8 }, (_, row): Key => {
    const [share, turn] = [row / 7, (at / STALKS) * Math.PI * 2 + row * 0.85];
    const away = 0.03 + 0.13 * share * share + 0.03 * Math.sin(row * 1.7 + at);
    return [row < 4 ? "root" : "hill", [Math.cos(turn) * away, share * HILL, Math.sin(turn) * away], 0.028 + 0.075 * share * share, 0.022 + 0.06 * share];
  }))).flat();
  const cloud = Array.from({ length: 11 }, (_, at) => { const turn = (at / 11) * Math.PI * 2; const away = 0.33 + 0.07 * Math.sin(at * 2.4); return growBall(find("hill"), [Math.cos(turn) * away, HILL - 0.05 + 0.025 * Math.sin(at * 1.9), Math.sin(turn) * away * 0.72], 0.09 + 0.03 * Math.sin(at * 3.1), 0.05, 0.08, SMOKE, 9); }).flat();
  const hill = loft([[0.02, -0.14, 0], [0.24, -0.09, 0], [0.42, 0, 0], [0.36, 0.05, 0.02], [0.24, 0.095, 0.06], [0.15, 0.115, 0.1], [0.002, 0.12, 0.12]].map(([wide, up, x]): Ring => ({ at: [x, HILL + up, 0], wide, deep: wide * 0.72, bone: find("hill"), bump: 0.12 })), { dye: EARTH, sides: 14 });
  const round = (y: number, wide: number): Ring => ({ at: [0.12, HILL + 0.1 + y, -0.04], wide, deep: wide, bone: find("tower") });
  const place = (turn: number, away: number, y: number): Spot => [0.12 + Math.sin(turn) * away, HILL + 0.1 + y, -0.04 + Math.cos(turn) * away];
  const slab = (turn: number, away: number, low: number, high: number, wide: number, deep: number, dye: Dye) => loft([[0, 0.01], [0.001, 1], [0.999, 1], [1, 0.01]].map(([share, size]): Ring => ({ at: place(turn, away, low + (high - low) * share), wide: wide * size, deep: deep * size, bone: find("tower") })), { dye, sides: 8, isFlat: true, isBoxy: true, across: [Math.cos(turn), 0, -Math.sin(turn)] });
  const tower = [
    ...loft([round(-0.05, 0.12), round(0.03, 0.105), round(0.3, 0.085), round(0.44, 0.082), round(0.47, 0.115), round(0.52, 0.118), round(0.525, 0.09), round(0.5, 0.088)], { dye: STONE, sides: 16 }),
    ...Array.from({ length: 8 }, (_, at) => slab((at / 8) * Math.PI * 2, 0.103, 0.51, 0.565, 0.022, 0.014, STONE)).flat(),
    ...loft([round(0.52, 0.068), round(0.6, 0.066), round(0.605, 0.088), round(0.72, 0.034), round(0.82, 0.001)], { dye: ROOF, sides: 12 }),
    ...slab(-0.5, 0.104, 0.02, 0.13, 0.026, 0.012, SHADOW), ...slab(-0.1, 0.0875, 0.29, 0.355, 0.0135, 0.01, LIGHT), ...slab(0.75, 0.092, 0.19, 0.24, 0.01, 0.01, LIGHT),
  ];
  const trees = [[-0.1, 0.075, -0.17, 1], [-0.2, 0.06, -0.1, 0.75], [0.31, 0.035, 0.08, 0.85], [0.28, 0.05, -0.12, 0.65]].flatMap(([x, up, z, size]) => [0, 1, 2].flatMap((tier) => wrap(ROOF, 7, 1, ["hill", [x, HILL + up + tier * 0.05 * size, z], (0.055 - tier * 0.012) * size], ["hill", [x, HILL + up + (tier * 0.05 + 0.085) * size, z], 0.002])));
  const stones = [0, 1, 2, 3, 4].flatMap((at) => growBall(find("hill"), [-0.22 + at * 0.056, HILL + 0.062 + at * 0.01, 0.2 - at * 0.028], 0.022, 0.008, 0.016, [0.8, 0, 0, 1], 7));
  const walker = [
    ...wrap(SHADOW, 9, 2, ["walker", [-0.3, HILL + 0.055, 0.16], 0.042, 0.036], ["walker", [-0.3, HILL + 0.12, 0.16], 0.03, 0.026], ["walker", [-0.297, HILL + 0.17, 0.16], 0.02], ["walker", [-0.294, HILL + 0.2, 0.16], 0.021], ["walker", [-0.292, HILL + 0.225, 0.158], 0.003]),
    ...wrap(SHADOW, 5, 1, ["staff", [-0.258, HILL + 0.055, 0.178], 0.005], ["staff", [-0.262, HILL + 0.22, 0.178], 0.005]), ...growBall(find("staff"), [-0.262, HILL + 0.225, 0.178], 0.011, 0.012, 0.011, LIGHT, 7),
  ];
  const rays = Array.from({ length: 8 }, (_, at) => { const turn = (at / 8) * Math.PI * 2; const long = at % 2 ? 0.08 : at % 4 ? 0.13 : 0.21; return loft(stretch(find, [["star", [0.12, 1.98, -0.04], 0.024], ["star", [0.12 + Math.sin(turn) * long, 1.98 + Math.cos(turn) * long, -0.04], 0.001]], 1), { dye: LIGHT, sides: 5, across: [0, 0, 1] }); }).flat();
  return finish(seeds, [...stalks, ...cloud, ...hill, ...tower, ...trees, ...stones, ...walker, ...rays, ...growBall(find("star"), [0.12, 1.98, -0.04], 0.038, 0.038, 0.038, LIGHT, 8)], TALL);
}

const SCENE = { rises: track([0.1, -0.24], [0.8, 0]), raises: track([0.45, -0.7], [1.05, 0]), walks: track([0.95, 0], [2.6, 1]), shines: track([1.2, 0.01], [1.5, 1.35], [1.7, 1]) };

export const VISION_BENDS: Record<"vision", (rig: CreatureRig) => Bend> = {
  /// Спершу дим здіймає пагорб, з нього виростає вежа, тоді рушає подорожній, а над дахом займається зоря.
  vision: ({ find }) => {
    const [root, hill, tower, walker, staff, star] = ["root", "hill", "tower", "walker", "staff", "star"].map(find);
    return (rig, { age, opens }) => {
      const [p, sway] = [age / opens, Math.sin(age * 0.9)];
      const gone = SCENE.walks(p);
      const steps = gone > 0 && gone < 1 ? 1 : 0;
      rig.shifts[hill].set(0, SCENE.rises(p) / TALL, 0);
      rig.bend(root, sway * 1.2, 0, Math.sin(age * 0.7) * 1.5);
      rig.bend(hill, 0, -16 + 7 * Math.sin(age * 0.5));
      rig.shifts[tower].y = SCENE.raises(p) / TALL;
      rig.shifts[walker].set((0.24 * gone) / TALL, (0.05 * gone + 0.006 * steps * Math.abs(Math.sin(age * 7))) / TALL, (-0.09 * gone) / TALL);
      rig.bend(walker, 6 * steps, 0, 4 * steps * Math.sin(age * 7));
      rig.bend(staff, 16 * steps * Math.sin(age * 7));
      rig.sizes[star].setScalar(SCENE.shines(p) * (1 + 0.1 * Math.sin(age * 3.3)));
      rig.bend(star, 0, 0, 8 * Math.sin(age * 0.8));
    };
  },
};
