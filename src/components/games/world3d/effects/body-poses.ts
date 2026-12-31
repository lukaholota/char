import { MathUtils, type Matrix4 } from "three";
import type { BodyStep, LimbForm } from "@/rules/world3d/spells/effect-steps";
import { createMotion } from "../creatures/creature-figure";
import type { CreatureFacts } from "../creatures/creature-pack";
import { CreatureRig, placeCreature } from "../creatures/creature-rig";
import { CreatureWings } from "../creatures/creature-wings";
import type { FindGround, Stand } from "../motion/foot-planter";
import { GROWN_BENDS } from "./grown-poses";
import { RISEN_BENDS } from "./risen-poses";
import { WORM_BENDS } from "./worm-body";

/// age — секунди від появи, opens — скільки збирається, left — скільки лишилося. Повертає місце постаті у світі.
export type BodyMoment = { age: number; opens: number; left: number; seconds: number; stand: Stand };
export type BodyPose = { rig: CreatureRig; pose(moment: BodyMoment): Matrix4 };
export type Bend = (rig: CreatureRig, moment: BodyMoment) => void;

const FINGERS = ["index", "middle", "ring", "pinky"] as const;
/// Кути трьох суглобів пальця в кулаці й у розкритій долоні, градуси.
const CURLED = [57, 74, 46] as const;
const SPREAD = [-7, 5, 4] as const;
const FAN = [-9, -2, 6, 14] as const;
const FINGER_LAG = 0.07;
const isLimb = (form: BodyStep["form"]): form is LimbForm => form in LIMB_BENDS;
const ease = (share: number) => MathUtils.smoothstep(share, 0, 1);
/// Доходить із розгону, перелітає й повертається.
const settle = (share: number) => (share <= 0 ? 0 : 1 - Math.exp(-5 * share) * Math.cos(share * 7));

export function buildPose(form: BodyStep["form"], facts: CreatureFacts, scale: number, findGround: FindGround, seed: number): BodyPose {
  return isLimb(form) ? buildLimbPose(form, facts, scale) : buildBeastPose(form, facts, scale, findGround, seed);
}

/// Істота підводиться з землі, поки її шматки сходяться, а зібравшись — гарчить чи розправляє крила.
function buildBeastPose(form: BodyStep["form"], facts: CreatureFacts, scale: number, findGround: FindGround, seed: number): BodyPose {
  const rig = new CreatureRig(form === "drake" ? { ...facts, flies: true } : facts);
  const motion = createMotion(rig, scale, findGround, seed);
  motion.play("fall", true);
  let next = 0;
  const acts = [{ at: 0.3, act: "rise" }, { at: 1.05, act: "threat" }] as const;
  return {
    rig,
    pose({ age, opens, seconds, stand }) {
      while (next < acts.length && age >= acts[next].at * opens) motion.play(acts[next++].act);
      motion.update({ ...stand, lookAt: null, isAlert: age > opens }, seconds);
      return placeCreature(motion.stand.spot, motion.stand.yaw, scale);
    },
  };
}

function buildLimbPose(form: LimbForm, facts: CreatureFacts, scale: number): BodyPose {
  const rig = new CreatureRig(facts);
  const bend = LIMB_BENDS[form](rig);
  return {
    rig,
    pose(moment) {
      rig.clear();
      bend(rig, moment);
      rig.solve();
      return placeCreature(moment.stand.spot, moment.stand.yaw, scale);
    },
  };
}

const LIMB_BENDS: Record<LimbForm, (rig: CreatureRig) => Bend> = {
  ...GROWN_BENDS,
  ...RISEN_BENDS,
  ...WORM_BENDS,
  palm: () => (rig, { age, opens, left }) => {
    bendHand(rig, (finger) => 1 - settle((age - opens * 0.72 - finger * FINGER_LAG) / 0.7) * (1 - 0.35 * ease(1 - left / 0.9)));
    rig.bend(0, 14 * (1 - ease((age - opens * 0.6) / 0.5)) - 6, Math.sin(age * 1.3) * 3, Math.sin(age * 1.7) * 2);
  },
  fist: () => (rig, { age, opens }) => {
    bendHand(rig, (finger) => 0.18 + 0.82 * settle((age - opens * 0.7 - finger * FINGER_LAG) / 0.45));
    rig.bend(0, -12 + 22 * settle((age - opens * 0.8) / 0.4), 0, Math.sin(age * 1.5) * 1.5);
  },
  grasp: () => (rig, { age, opens }) => {
    bendHand(rig, (finger) => 0.1 + 0.75 * settle((age - opens - 0.12 - finger * FINGER_LAG) / 0.3));
    rig.bend(0, -16 + 30 * settle((age - opens - 0.1) / 0.32), 0, Math.sin(age * 9) * 0.8);
  },
  wings: (own) => {
    const wings = new CreatureWings(own, own.facts.wings ?? []);
    return (rig, { age, opens, seconds }) => {
      wings.step(ease((age - opens * 0.45) / (opens * 0.5)), 8 + Math.sin(Math.max(0, age - opens) * 3.4) * 16, seconds);
      wings.write(rig);
    };
  },
  jaw: ({ facts, find }) => {
    const jaw = find("jaw");
    return (rig, { age, opens }) => {
      const [gapes, snaps] = [ease((age - opens * 0.4) / (opens * 0.5)), settle((age - opens - 0.12) / 0.16)];
      const again = 0.35 * ease((age - opens - 0.7) / 0.5);
      rig.bend(jaw, -facts.jawOpen + (facts.jawOpen + 14) * gapes * (1 - snaps * (1 - again)));
      rig.bend(0, -26 * gapes * (1 - snaps) - 12 * snaps);
    };
  },
  eye: ({ find }) => {
    const [ball, top, low] = ["ball", "lid.top", "lid.low"].map(find);
    return (rig, { age, opens, left }) => {
      const blink = Math.max(0, 1 - Math.abs(age - opens - 1) / 0.1);
      const open = settle((age - opens * 0.75) / 0.5) * (1 - blink) * ease(left / 0.5);
      rig.bend(ball, 4, Math.sin(Math.max(0, age - opens) * 1.9) * 24);
      rig.bend(top, -46 * open);
      rig.bend(low, 34 * open);
    };
  },
};

/// closed(finger) — наскільки палець стиснутий: 0 — розкрита долоня, 1 — кулак.
function bendHand(rig: CreatureRig, closed: (finger: number) => number) {
  FINGERS.forEach((finger, at) => {
    const share = closed(at);
    [1, 2, 3].forEach((joint) => rig.bend(rig.find(`${finger}_0${joint}_r`), MathUtils.lerp(SPREAD[joint - 1], CURLED[joint - 1], share), 0, joint === 1 ? FAN[at] * (1 - share) : 0));
  });
  const share = closed(3.5);
  rig.bend(rig.find("thumb_01_r"), 19 * share, -13 * share, -14 + 30 * share);
  rig.bend(rig.find("thumb_02_r"), 22 * share, 0, 19 * share);
  rig.bend(rig.find("thumb_03_r"), 17 * share, 0, 26 * share);
}
