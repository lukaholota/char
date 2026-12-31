import { MathUtils } from "three";
import type { CreatureRig } from "../creatures/creature-rig";
import type { Bend } from "./body-poses";

const ease = (share: number) => MathUtils.smoothstep(share, 0, 1);
const settle = (share: number) => (share <= 0 ? 0 : 1 - Math.exp(-5 * share) * Math.cos(share * 7));
const findArms = ({ find }: CreatureRig) => ["L", "R"].map((side, at) => ({ side: at ? -1 : 1, arm: find(`arm${side}`), fore: find(`fore${side}`), hand: find(`hand${side}`) }));

export const RISEN_BENDS: Record<"golem" | "flame" | "shade" | "dryad" | "fey", (rig: CreatureRig) => Bend> = {
  /// Плити замикаються на зсутуленому тілі, воно випростується, гупає ногою й стискає кулаки.
  golem: (own) => {
    const [spine, chest, head] = ["spine", "chest", "head"].map(own.find);
    const arms = findArms(own);
    const legs = ["L", "R"].map((side) => ["thigh", "shin", "foot"].map((name) => own.find(name + side)));
    return (rig, { age, opens }) => {
      const time = age - opens * 0.95;
      const [stands, breath] = [settle(time / 0.6), Math.sin(age * 1.5)];
      const crouch = 1 - stands;
      const stomp = ease((time - 0.75) / 0.3) * (1 - ease((time - 1.08) / 0.12));
      const thud = time > 1.2 ? Math.exp(-(time - 1.2) * 8) * Math.sin((time - 1.2) * 26) : 0;
      rig.shift.set(0, -0.055 * crouch - 0.012 * Math.max(0, thud), 0);
      rig.bend(spine, 16 * crouch + 3 + thud * 3, breath * 1.5);
      rig.bend(chest, 14 * crouch + 3 + breath, 0, 4 * stomp);
      rig.bend(head, 14 * crouch - 6, Math.sin(age * 0.9) * 10 * stands);
      legs.forEach(([thigh, shin, foot], at) => {
        const lift = at ? 0 : stomp;
        rig.bend(thigh, -34 * crouch - 42 * lift, 0, at ? -5 : 5);
        rig.bend(shin, 62 * crouch + 58 * lift);
        rig.bend(foot, -28 * crouch - 14 * lift);
      });
      arms.forEach(({ side, arm, fore, hand }) => {
        rig.bend(arm, -14 * crouch - 8 + breath * 2 - 12 * stomp, 0, side * (10 + 12 * stands));
        rig.bend(fore, -20 - 26 * stands + thud * 4);
        rig.bend(hand, -8);
      });
    };
  },
  /// Виростає з палаючої землі, розкидає руки, нависає; наприкінці осідає в попіл.
  flame: (own) => {
    const [waist, chest, head] = ["waist", "chest", "head"].map(own.find);
    const arms = findArms(own);
    return (rig, { age, opens, left }) => {
      const [grown, sinks] = [settle(age / opens), ease(1 - left / 0.9)];
      const flares = ease((age - opens * 0.75) / 0.45);
      const looms = ease((age - opens - 0.7) / 0.6);
      rig.shifts[0].y = -1.05 * (1 - Math.min(1.04, grown) * (1 - sinks));
      rig.bend(waist, -6 * flares + 16 * looms + Math.sin(age * 1.7) * 3, 0, Math.sin(age * 1.3) * 4);
      rig.bend(chest, -8 * flares + 14 * looms, Math.sin(age * 1.1) * 8);
      rig.bend(head, 10 * (1 - flares) - 8 * looms, Math.sin(age * 1.4) * 10);
      arms.forEach(({ side, arm, fore, hand }) => {
        const sway = Math.sin(age * 2.1 + side) * 5;
        rig.bend(arm, -10 - 22 * looms + sway, 0, side * (-10 + 62 * flares - 26 * looms));
        rig.bend(fore, -24 - 34 * looms + sway, 0, side * (30 * flares - 16 * looms));
        rig.bend(hand, -14 + sway);
      });
    };
  },
  dryad: swayLikeTree,
  fey: swayLikeTree,
  /// Підводить голову, розводить кігтисті руки й тягнеться вперед.
  shade: (own) => {
    const [waist, chest, head] = ["waist", "chest", "head"].map(own.find);
    const arms = findArms(own);
    return (rig, { age, opens }) => {
      const wakes = ease((age - opens * 0.8) / 0.7);
      const reach = ease((age - opens - 0.5) / 0.7);
      rig.shift.set(0, 0.02 * Math.sin(age * 1.6), 0);
      rig.bend(waist, 10 + Math.sin(age * 1.2) * 3, 0, Math.sin(age * 0.9) * 4);
      rig.bend(chest, 20 - 8 * wakes + 6 * reach, Math.sin(age * 1.1) * 5);
      rig.bend(head, 24 - 46 * wakes, Math.sin(age * 1.3) * 8, 12 * reach);
      arms.forEach(({ side, arm, fore, hand }) => {
        const twitch = Math.sin(age * 5 + side * 2) * 2;
        rig.bend(arm, -8 - (side > 0 ? 62 : 34) * reach, 0, side * (8 + 26 * wakes));
        rig.bend(fore, -16 - 30 * wakes + 14 * reach, 0, side * 10 * wakes);
        rig.bend(hand, 22 * wakes - 40 * reach + twitch);
      });
    };
  },
};

/// Розгортається з пуп'янка, здіймає гілки-руки й гойдається, мов дерево на вітрі.
function swayLikeTree(own: CreatureRig): Bend {
  const [waist, chest, head] = ["waist", "chest", "head"].map(own.find);
  const arms = findArms(own);
  return (rig, { age, opens, left }) => {
    const [wakes, sinks] = [settle((age - opens * 0.45) / 0.9), ease(1 - left / 0.9)];
    const [curls, wind] = [1 - wakes, Math.sin(age * 1.4)];
    rig.shifts[0].y = -0.5 * (1 - ease(age / opens)) - 0.25 * sinks;
    rig.bend(waist, 26 * curls + wind * 2, 0, wind * 3.5);
    rig.bend(chest, 30 * curls - 3, 14 * Math.sin(age * 0.8) * wakes, wind * 3);
    rig.bend(head, 30 * curls - 6, 16 * Math.sin(age * 0.9 + 0.7) * wakes, wind * 5);
    arms.forEach(({ side, arm, fore, hand }) => {
      const sway = Math.sin(age * 1.6 + side) * 5;
      rig.bend(arm, -40 * curls - 14 * wakes, 0, side * (52 * wakes + sway));
      rig.bend(fore, -70 * curls - 26 * wakes + sway, 0, side * 26 * wakes);
      rig.bend(hand, -20 * curls + 16 * wakes + sway);
    });
  };
}
