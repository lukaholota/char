import { Vector3 } from "three";
import type { ThreadStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import { findBodySpot } from "./body-spots";
import type { EffectShow, EffectStage } from "./effect-stage";
import type { ThreadMotion, ThreadPath, ThreadShape } from "./effect-threads";
import { isWanted, listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Та сама частка життя, на якій у VERTEX ламаються burst і draw.
const TORN_AT = 0.62;
const TURN = Math.PI * 2;
/// Нитки розходяться по тілу, а не сходяться в одну точку.
const BODY_SPREAD = 0.11;
const FINGER_SPREAD = 0.03;
const COIL_TURNS = 3;
/// Один оберт пасма звитої мотузки, у метрах.
const ROPE_PITCH = 0.3;
const LIMBS = [["upperarm", "lowerarm", "hand"], ["thigh", "calf", "foot"]] as const;
const LIMB_REACH = [0.075, 0.105];
const GROWN_METERS = 1.8;
const LIMB_TURNS = [3, 3.5];

export function spinThreads(stage: EffectStage, show: EffectShow, step: ThreadStep) {
  if (step.way === "hand") return reachFromHand(stage, show, step);
  if (step.way === "links") return linkTargets(stage, show, step);
  for (const { at, when } of listSpots(show, step)) {
    if (step.way === "net") holdLimbs(stage, show, step, at, when);
    else if (step.way === "spokes" || step.way === "brow") tearOut(stage, show, step, at, when);
    else listShapes(stage, show, step, at).forEach((shape) => spin(stage, show, step, shape, when));
  }
}

function spin(stage: EffectStage, { colors, isCalm }: EffectShow, step: ThreadStep, shape: ThreadShape, bornAt: number, motion: ThreadMotion = step.motion): number {
  return stage.threads.spin({
    ...shape, colors, bornAt, lasts: step.lasts / 1000, opens: isCalm && motion !== "pull" ? 0.01 : step.opensMs / 1000, width: step.width,
    motion: isCalm && motion === "pull" ? "grow" : motion, pulse: isCalm ? 0 : step.pulse, snaps: Boolean(step.snaps) && !isCalm, glow: step.glow,
  });
}

/// Провисла дуга між двома місцями; aside — на скільки вона вигнута вбік.
function hang(from: Vector3, to: Vector3, sag: number, aside: number): ThreadPath {
  const way = to.clone().sub(from);
  const [drop, side] = [way.length() * sag * 1.33, new Vector3(-way.z, 0, way.x).multiplyScalar(aside)];
  const place = (share: number) => from.clone().addScaledVector(way, share).add(side).setY(from.y + way.y * share - drop);
  return [from, place(0.33), place(0.67), to];
}

/// Дуга, що проходить через лікоть чи коліно.
const bendThrough = (from: Vector3, middle: Vector3, to: Vector3): ThreadPath => {
  const pull = middle.clone().multiplyScalar(4 / 3).addScaledVector(from.clone().add(to), -1 / 6);
  return [from, pull, pull.clone(), to];
};

const scatter = (roll: () => number, reach: number) => new Vector3(roll() - 0.5, (roll() - 0.5) * 1.6, roll() - 0.5).multiplyScalar(reach * 2);
const STRAIGHT = { radius: 0, turns: 0 };

function reachFromHand(stage: EffectStage, show: EffectShow, step: ThreadStep) {
  const { roll, findPalm, from, origin } = show;
  for (const mark of show.marks.filter((known) => isWanted(known, step.when))) {
    const body = findBodySpot(stage, mark.point, step.on);
    const when = mark.impactAt + step.at / 1000;
    const threads = Array.from({ length: step.count }, () => {
      const [finger, end, aside] = [scatter(roll, FINGER_SPREAD), body.clone().add(scatter(roll, BODY_SPREAD)), (roll() - 0.5) * 0.34];
      const bend = (palm: Vector3) => hang(palm.clone().add(finger), end, step.sag * (0.6 + 0.8 * Math.abs(aside) * 3), aside);
      return { bend, index: spin(stage, show, step, { path: bend(from), coil: { ...STRAIGHT, phase: roll() * TURN } }, when) };
    });
    stage.follow({ until: when + step.lasts / 1000, step: () => { stage.findActor(origin)?.figure.offerPalm?.(); const palm = findPalm(); threads.forEach(({ bend, index }) => stage.threads.bend(index, bend(palm))); } });
  }
}

function linkTargets(stage: EffectStage, show: EffectShow, step: ThreadStep) {
  const marks = show.marks.filter((mark) => isWanted(mark, step.when));
  marks.slice(1).forEach((mark, index) => {
    const [from, to] = [marks[index], mark].map(({ point }) => findBodySpot(stage, point, step.on));
    Array.from({ length: step.count }, () => spin(stage, show, step, { path: hang(from.clone().add(scatter(show.roll, FINGER_SPREAD)), to.clone().add(scatter(show.roll, FINGER_SPREAD)), step.sag, (show.roll() - 0.5) * 0.12), coil: { ...STRAIGHT, phase: show.roll() * TURN } }, mark.impactAt + step.at / 1000));
  });
}

function listShapes(stage: EffectStage, { roll }: EffectShow, step: ThreadStep, at: Vector3): ThreadShape[] {
  const floor = stage.findFloor(at);
  const body = step.tall === undefined ? findBodySpot(stage, at, step.on) : floor.clone().addScaledVector(UP, step.tall);
  const list = (build: (index: number) => ThreadShape) => Array.from({ length: step.count }, (_, index) => build(index));
  if (step.way === "knot") return list((index) => ({ path: [body, body, body, body], coil: { radius: step.radius, turns: 0, phase: (index / step.count) * TURN }, isKnot: true }));
  if (step.way === "coil") return list((index) => ({ path: hang(floor.clone().setY(floor.y + 0.06), body, 0, 0), coil: { radius: step.radius, turns: step.tall === undefined ? COIL_TURNS : step.tall / ROPE_PITCH, phase: (index / step.count) * TURN } }));
  if (step.way === "rings") return list((index) => {
    const lean = new Vector3(roll() - 0.5, 4, roll() - 0.5).normalize().multiplyScalar(0.012);
    const middle = body.clone().addScaledVector(UP, (index - (step.count - 1) / 2) * 0.13);
    return { path: hang(middle, middle.clone().add(lean), 0, 0), coil: { radius: step.radius, turns: 1.02, phase: roll() * TURN } };
  });
  return list((index) => {
    const turn = (index / step.count) * TURN + roll() * 0.5;
    const peg = stage.findFloor(new Vector3(floor.x + Math.cos(turn) * step.radius, at.y, floor.z + Math.sin(turn) * step.radius));
    const knot = body.clone().add(new Vector3(Math.cos(turn), (roll() - 0.5) * 2, Math.sin(turn)).multiplyScalar(BODY_SPREAD));
    const [from, to] = step.way === "ground" ? [knot, peg] : [peg, knot];
    return { path: hang(from, to, step.sag, (roll() - 0.5) * 0.2), coil: { ...STRAIGHT, phase: roll() * TURN } };
  });
}

/// spokes — вістря з осі тулуба на всі боки, brow — пасма з чола вгору й убік; тримаються тіла, доки не зламаються.
function tearOut(stage: EffectStage, show: EffectShow, step: ThreadStep, at: Vector3, when: number) {
  const isBrow = step.way === "brow";
  stage.wait(when, () => {
    const actor = stage.findActor(at);
    const findHeart = () => actor?.figure.findJoint?.(isBrow ? "head" : "spine_03")?.spot.clone() ?? findBodySpot(stage, at, isBrow ? "head" : "body");
    const heart = findHeart();
    const torn = Array.from({ length: step.count }, (_, index) => {
      const turn = ((index + show.roll() * 0.7) / step.count) * TURN;
      const rise = isBrow ? 0.35 + show.roll() * 0.9 : ((index * 0.618) % 1) * 1.5 - 0.55;
      const way = new Vector3(Math.cos(turn), rise, Math.sin(turn)).normalize();
      const from = heart.clone().addScaledVector(way, isBrow ? 0.07 : 0.02).addScaledVector(UP, isBrow ? 0.1 : way.y * 0.22);
      const to = from.clone().addScaledVector(way, step.radius * (0.6 + show.roll() * 0.5));
      const coil = { radius: isBrow ? step.radius * 0.2 : 0, turns: isBrow ? 1.6 : 0, phase: show.roll() * TURN };
      const path = hang(from, to, isBrow ? -0.12 : 0.02, (show.roll() - 0.5) * (isBrow ? 0.3 : 0.08));
      return { path, index: spin(stage, show, { ...step, snaps: true, width: step.width * (0.7 + show.roll() * 0.6) }, { path, coil }, when, isBrow ? "draw" : "burst") };
    });
    stage.follow({ until: when + (step.lasts / 1000) * TORN_AT, step: () => {
      const moved = findHeart().sub(heart);
      const carry = (spot: Vector3) => spot.clone().add(moved);
      torn.forEach(({ path: [from, near, far, to], index }) => stage.threads.bend(index, [carry(from), carry(near), carry(far), carry(to)]));
    } });
  });
}

/// Сітка: два звої назустріч один одному на кожній руці й нозі; без знайомого скелета — один більший на все тіло.
function holdLimbs(stage: EffectStage, show: EffectShow, step: ThreadStep, at: Vector3, when: number) {
  stage.wait(when, () => {
    const actor = stage.findActor(at);
    const limbs = actor ? listLimbs(actor) : [];
    const nets = limbs.length ? limbs : [{ find: () => wrapWhole(stage, at, actor), radius: step.radius, turns: COIL_TURNS }];
    const threads = nets.flatMap(({ find, radius, turns }) => [0, 0.5].flatMap((shift) => [1, -1].map((way) => ({
      find, index: spin(stage, show, step, { path: find(), coil: { radius, turns: turns * way, phase: shift * TURN } }, when),
    }))));
    stage.follow({ until: when + step.lasts / 1000, step: () => threads.forEach(({ find, index }) => stage.threads.bend(index, find())) });
  });
}

function listLimbs({ figure }: CrewActor) {
  return (["l", "r"] as const).flatMap((side) => LIMBS.flatMap((names, limb) => {
    const joints = names.map((name) => `${name}_${side}`);
    if (joints.some((name) => !figure.findJoint?.(name))) return [];
    const find = () => { const [from, middle, to] = joints.map((name) => figure.findJoint!(name)!.spot); return bendThrough(from, middle, to); };
    return [{ find, radius: (LIMB_REACH[limb] * figure.height) / GROWN_METERS, turns: LIMB_TURNS[limb] }];
  }));
}

function wrapWhole(stage: EffectStage, at: Vector3, actor: CrewActor | null): ThreadPath {
  const floor = actor?.spot ?? stage.findFloor(at);
  const height = actor?.figure.height ?? 1.8;
  return hang(floor.clone().setY(floor.y + height * 0.05), floor.clone().setY(floor.y + height * 0.95), 0, 0);
}
