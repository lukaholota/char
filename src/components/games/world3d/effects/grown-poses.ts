import { MathUtils } from "three";
import type { CreatureRig } from "../creatures/creature-rig";
import type { Bend } from "./body-poses";
import { findTentacleTurn, TENTACLE_JOINTS, TENTACLES } from "./grown-bodies";

const ease = (share: number) => MathUtils.smoothstep(share, 0, 1);
const settle = (share: number) => (share <= 0 ? 0 : 1 - Math.exp(-5 * share) * Math.cos(share * 7));
const BEAT_SECONDS = 2.4;
/// Удар щупальця: замах усередину, хльосткий випад назовні й повернення.
const findLash = (time: number) => (time <= 0 ? 0 : time < 0.28 ? -0.45 * ease(time / 0.28) : -0.45 + 1.45 * ease((time - 0.28) / 0.13) - 0.75 * ease((time - 0.55) / 0.6));

export const GROWN_BENDS: Record<"tentacles" | "horse" | "sword" | "skeleton" | "wings" | "bird", (rig: CreatureRig) => Bend> = {
  /// Розгортаються з-за спини й повільно махають: лікоть і кисть доганяють плече.
  wings: (own) => {
    const sides = ([["L", 1], ["R", -1]] as const).map(([name, side]) => ({ side, joints: ["arm", "fore", "hand"].map((part) => own.find(`${part}${name}`)) }));
    return (rig, { age, opens }) => {
      const [shut, beat] = [1 - settle(age / opens), (Math.max(0, age - opens * 0.6) / BEAT_SECONDS) * Math.PI * 2];
      sides.forEach(({ side, joints: [arm, fore, hand] }) => {
        rig.bend(arm, 0, side * 55 * shut, side * (16 * Math.sin(beat) + 30 * shut));
        rig.bend(fore, 0, side * 20 * shut, side * (12 * Math.sin(beat - 1) - 100 * shut));
        rig.bend(hand, 0, 0, side * (18 * Math.sin(beat - 2) - 40 * shut));
      });
    };
  },
  /// Прилітає ззаду, тріпоче біля вуха й злітає вгору.
  bird: (own) => {
    const root = own.find("root");
    const sides = ([["L", 1], ["R", -1]] as const).map(([name, side]) => ({ side, joints: ["arm", "fore", "hand"].map((part) => own.find(`${part}${name}`)) }));
    return (rig, { age, left }) => {
      sides.forEach(({ side, joints }) => joints.forEach((joint, link) => rig.bend(joint, 0, 0, side * (36 - link * 10) * Math.sin(age * 17 - link))));
      const [coming, leaving] = [1 - ease(age / 1.1), ease(1 - left / 0.9)];
      rig.shifts[root].set(0, 0.7 * coming + 2.4 * leaving + 0.04 * Math.sin(age * 17 + 1.6), 0.9 * leaving - 2.6 * coming);
    };
  },
  tentacles: (own) => {
    const arms = Array.from({ length: TENTACLES }, (_, at) => Array.from({ length: TENTACLE_JOINTS }, (_, joint) => own.find(`arm${at}.${joint}`)));
    return (rig, { age, opens, left }) => arms.forEach((joints, at) => {
      const turn = findTentacleTurn(at);
      const [grown, sinks] = [ease((age / opens - at * 0.09) / 0.64), ease(1 - (left - at * 0.05) / 0.75)];
      rig.shifts[joints[0]].y = -1.05 * (1 - grown * (1 - sinks));
      const lash = findLash(age - opens * 0.75 - at * 0.16) + findLash(age - opens - 1.5 - at * 0.21) * 0.8;
      const curled = 15 * (1 - grown) + 12 * sinks;
      joints.forEach((joint, step) => {
        const high = step / TENTACLE_JOINTS;
        const lean = (3 + 15 * high) * lash + curled + (2 + 9 * high) * Math.sin(age * 2.3 - step * 0.75 + at * 1.9);
        const slip = (2 + 10 * high) * Math.sin(age * 1.7 - step * 0.6 + at * 2.7);
        rig.bend(joint, lean * Math.cos(turn) - slip * Math.sin(turn), 0, -lean * Math.sin(turn) - slip * Math.cos(turn));
      });
    });
  },
  horse: ({ find }) => {
    const [neck, crest, head] = ["neck", "crest", "head"].map(find);
    const tail = ["tail1", "tail2", "tail3"].map(find);
    const [foreL, foreR, hindL, hindR] = ["foreL", "foreR", "hindL", "hindR"].map((name) => [1, 2, 3].map((joint) => find(`${name}${joint}`)));
    return (rig, { age, opens }) => {
      const time = age - opens * 0.8;
      const rears = ease(time / 0.5) * (1 - ease((time - 1.05) / 0.32));
      const lands = Math.max(0, time - 1.37);
      const thud = lands > 0 ? Math.exp(-lands * 7) * Math.sin(lands * 16) : 0;
      const paws = ease((lands - 0.7) / 0.25) * (1 - ease((lands - 1.5) / 0.3)) * Math.max(0, Math.sin((lands - 0.7) * 9));
      const lift = 42 * rears;
      rig.shift.set(0, -0.045 * rears - 0.012 * Math.max(0, thud), 0);
      rig.bend(0, -lift + thud * 2);
      for (const [upper, lower, foot] of [hindL, hindR]) { rig.bend(upper, lift * 1.25 - 10 * rears); rig.bend(lower, -lift * 0.25); rig.bend(foot, 10 * rears); }
      [foreL, foreR].forEach(([upper, lower, foot], side) => {
        const beat = rears * Math.sin(age * 11 + side * Math.PI);
        const step = side ? 0 : paws;
        rig.bend(upper, rears * (-34 + 16 * beat) - 38 * step);
        rig.bend(lower, rears * (82 - 26 * beat) + 62 * step);
        rig.bend(foot, 30 * rears + 24 * step);
      });
      const nod = Math.sin(age * 2.1) * 3;
      rig.bend(neck, 16 * rears + nod + 5 * thud);
      rig.bend(crest, 14 * rears + nod - 9 * ease((lands - 0.2) / 0.3) * (1 - ease((lands - 0.7) / 0.4)), Math.sin(age * 1.1) * 7);
      rig.bend(head, 8 * rears + 12 * thud, Math.sin(age * 1.1) * 6);
      tail.forEach((bone, at) => rig.bend(bone, -12 * rears - 6 * Math.sin(age * 2.6 - at), Math.sin(age * 2.2 - at * 0.8) * 13));
    };
  },
  sword: () => (rig, { age, opens }) => {
    const falls = opens * 0.8;
    const hit = age - falls;
    const above = Math.max(0, 1 - (age / falls) ** 2.4);
    rig.shift.set(0, 0.9 * above, 0);
    const rings = hit > 0 ? Math.exp(-hit * 6) * Math.sin(hit * 34) : 0;
    rig.bend(0, rings * 3, 40 * above, rings * 5);
  },
  skeleton: ({ find }) => {
    const [spine, chest, head] = ["spine", "chest", "head"].map(find);
    const sides = ["L", "R"].map((side) => ["arm", "fore", "hand", "thigh", "shin", "foot"].map((name) => find(name + side)));
    return (rig, { age, opens }) => {
      const time = age - opens * 0.7;
      const bowed = 1 - ease(time / 1.15);
      const looks = settle((time - 0.95) / 0.5);
      const jerk = Math.sin(age * 23) * 2.5 * Math.max(0, 1 - Math.abs(time - 0.6) / 0.7);
      const sway = Math.sin(age * 1.6);
      sides.forEach(([arm, fore, hand, thigh, shin, foot], at) => {
        const [side, high, low] = [at ? -1 : 1, 92 * bowed + 4, 150 * bowed + 8];
        rig.bend(thigh, -high, 0, side * (3 + 14 * bowed));
        rig.bend(shin, low);
        rig.bend(foot, high - low);
        const reach = at ? ease((time - 1.3) / 0.45) : 0;
        rig.bend(arm, -30 * bowed + jerk * side - 58 * reach + sway * 3, 0, side * (7 + 12 * bowed));
        rig.bend(fore, -26 - 34 * bowed - 22 * reach);
        rig.bend(hand, 14 * sway - 20 * reach);
      });
      const drop = 0.42 * (2 - Math.cos(MathUtils.degToRad(92 * bowed + 4)) - Math.cos(MathUtils.degToRad(58 * bowed + 4)));
      rig.shift.set(0, -drop / 1.75, 0);
      rig.bend(spine, 30 * bowed + 5 + jerk, sway * 3, jerk);
      rig.bend(chest, 26 * bowed + 4 + sway, sway * 3);
      rig.bend(head, 38 * (1 - looks) - 6 * looks + jerk, 14 * Math.sin(age * 1.3) * looks, 9 * looks);
    };
  },
};
