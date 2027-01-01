import { MathUtils, Quaternion, Vector3 } from "three";
import type { ThreadStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import { findBodySpot } from "./body-spots";
import type { EffectShow, EffectStage } from "./effect-stage";
import type { ThreadMotion, ThreadPath, ThreadShape } from "./effect-threads";
import { findChestFront } from "./stage-props";
import { isWanted, listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Наскільки штрихи відступають від сторінки в бік читача.
const PAGE_SKIN = -0.035;
const smoothstep = (value: number, from: number, to: number) => MathUtils.smoothstep(value, from, to);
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
const LOOP_GAP = 0.13;
const GLINT_GAP = 0.16;
/// Рука з рукавом і груди з одягом, від осі, у метрах дорослого.
const ARM_THICK = 0.065;
const CHEST_DEEP = 0.2;
/// Груди випинаються вперед від лінії плечей.
const CHEST_AHEAD = 0.05;
/// Від суглоба голови до поверхні чола.
const FOREHEAD_AHEAD = 0.09;

export function spinThreads(stage: EffectStage, show: EffectShow, step: ThreadStep) {
  if (step.way === "hand") return reachFromHand(stage, show, step);
  if (step.way === "links") return linkTargets(stage, show, step);
  for (const { at, when } of listSpots(show, step)) {
    if (step.way === "claws") growClaws(stage, show, step, at, when);
    else if (step.way === "script") writeScript(stage, show, step, at, when);
    else if (step.way === "vines") bindWithVines(stage, show, step, at, when);
    else if (step.way === "gashes") openGashes(stage, show, step, at, when);
    else if (step.way === "net") holdLimbs(stage, show, step, at, when);
    else if (step.way === "spokes" || step.way === "brow") tearOut(stage, show, step, at, when);
    else if (step.way === "rings") stage.wait(when, () => listLoops(stage, show, step, at).forEach((shape) => spin(stage, show, step, shape, when)));
    else listShapes(stage, show, step, at).forEach((shape, index) => spin(stage, show, step, shape, step.way === "meet" ? when + index * GLINT_GAP : when));
  }
}

function spin(stage: EffectStage, { colors, isCalm }: EffectShow, step: ThreadStep, shape: ThreadShape, bornAt: number, motion: ThreadMotion = step.motion): number {
  return stage.threads.spin({
    ...shape, colors: step.way === "script" || step.way === "gashes" ? { core: colors.body, body: colors.body } : colors, bornAt, lasts: step.lasts / 1000, opens: isCalm && motion !== "pull" ? 0.01 : step.opensMs / 1000, width: step.width,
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
  const isFromSource = step.place === "source";
  (isFromSource ? marks : marks.slice(1)).forEach((mark, index) => {
    const [from, to] = [isFromSource ? show.origin : marks[index].point, mark.point].map((point) => findBodySpot(stage, point, step.on));
    if (isFromSource) {
      const skin = to.clone().sub(from).setY(0).setLength(FOREHEAD_AHEAD);
      from.add(skin), to.sub(skin);
    }
    Array.from({ length: step.count }, () => spin(stage, show, step, { path: hang(from.clone().add(scatter(show.roll, FINGER_SPREAD)), to.clone().add(scatter(show.roll, FINGER_SPREAD)), step.sag, (show.roll() - 0.5) * 0.12), coil: { ...STRAIGHT, phase: show.roll() * TURN } }, mark.impactAt + step.at / 1000));
  });
}

function listShapes(stage: EffectStage, { roll, origin }: EffectShow, step: ThreadStep, at: Vector3): ThreadShape[] {
  const floor = stage.findFloor(at);
  const body = step.tall === undefined ? findBodySpot(stage, at, step.on) : floor.clone().addScaledVector(UP, step.tall);
  const list = (build: (index: number) => ThreadShape) => Array.from({ length: step.count }, (_, index) => build(index));
  if (step.way === "meet") return list((index) => {
    const ahead = new Vector3(origin.x - at.x, 0, origin.z - at.z).normalize();
    const gap = body.clone().addScaledVector(ahead, CHEST_DEEP);
    const turn = (index / step.count) * TURN + TURN / 4;
    const out = gap.clone().addScaledVector(new Vector3().crossVectors(UP, ahead), Math.cos(turn) * step.radius).addScaledVector(UP, Math.sin(turn) * step.radius);
    return { path: hang(gap, out, 0, 0), coil: { ...STRAIGHT, phase: 0 } };
  });
  if (step.way === "knot") return list((index) => ({ path: [body, body, body, body], coil: { radius: step.radius, turns: 0, phase: (index / step.count) * TURN }, isKnot: true }));
  if (step.way === "lean") return list(() => {
    const from = body.clone().add(scatter(roll, BODY_SPREAD * 3));
    const to = from.clone().add(new Vector3(origin.x - from.x, 0, origin.z - from.z).setLength(step.radius * (0.6 + roll() * 0.8)));
    return { path: hang(from, to, step.sag * (roll() - 0.3), (roll() - 0.5) * 0.4), coil: { ...STRAIGHT, phase: roll() * TURN } };
  });
  if (step.way === "coil") return list((index) => ({ path: hang(floor.clone().setY(floor.y + 0.06), body, 0, 0), coil: { radius: step.radius, turns: step.tall === undefined ? COIL_TURNS : step.tall / ROPE_PITCH, phase: (index / step.count) * TURN } }));
  return list((index) => {
    const turn = (index / step.count) * TURN + roll() * 0.5;
    const peg = stage.findFloor(new Vector3(floor.x + Math.cos(turn) * step.radius, at.y, floor.z + Math.sin(turn) * step.radius));
    const knot = body.clone().add(new Vector3(Math.cos(turn), (roll() - 0.5) * 2, Math.sin(turn)).multiplyScalar(BODY_SPREAD));
    const [from, to] = step.way === "ground" ? [knot, peg] : [peg, knot];
    return { path: hang(from, to, step.sag, (roll() - 0.5) * 0.2), coil: { ...STRAIGHT, phase: roll() * TURN } };
  });
}

/// Петлі лягають на тіло: кожна міряє ширину рук і тулуба на своїй висоті. Без людського скелета — коло step.radius.
function listLoops(stage: EffectStage, { roll }: EffectShow, step: ThreadStep, at: Vector3): ThreadShape[] {
  const figure = stage.findActor(at)?.figure;
  const body = findBodySpot(stage, at, step.on);
  return Array.from({ length: step.count }, (_, index) => {
    const lean = new Vector3(roll() - 0.5, 2.4, roll() - 0.5).normalize().multiplyScalar(0.012);
    const level = body.clone().addScaledVector(UP, (index - (step.count - 1) / 2) * LOOP_GAP);
    const fit = figure ? fitLoop(figure, level) : null;
    const middle = fit?.middle ?? level;
    return { path: hang(middle, middle.clone().add(lean), 0, 0), coil: { radius: fit?.radius ?? step.radius, turns: 1.02, phase: roll() * TURN, flat: fit?.flat } };
  });
}

function fitLoop({ findJoint, height }: CrewActor["figure"], level: Vector3) {
  const [chest, ...arms] = ["spine_03", ...["l", "r"].flatMap((side) => LIMBS[0].map((name) => `${name}_${side}`))].map((name) => findJoint?.(name)?.spot);
  if (!chest || arms.some((spot) => !spot)) return null;
  const spots = arms as Vector3[], scale = height / GROWN_METERS;
  const [left, right] = [spots.slice(0, 3), spots.slice(3)].map((chain) => findAtHeight(chain, level.y));
  const across = right.clone().sub(left).setY(0);
  const ahead = new Vector3(-across.z, 0, across.x).normalize();
  const middle = left.clone().lerp(right, 0.5).lerp(chest, 0.5).setY(level.y).addScaledVector(ahead, CHEST_AHEAD * scale);
  const reach = Math.max(...[left, right].map((spot) => Math.abs(spot.clone().sub(middle).dot(ahead))));
  const radius = across.length() / 2 + ARM_THICK * scale;
  const deep = Math.min(radius, Math.max(CHEST_DEEP * scale, reach + ARM_THICK * scale));
  return { middle, radius, flat: { yaw: Math.atan2(ahead.x, ahead.z), share: 1 - deep / radius } };
}

/// Місце руки на цій висоті; вище плеча — плече, нижче кисті — кисть.
function findAtHeight([shoulder, elbow, hand]: Vector3[], y: number): Vector3 {
  const [from, to] = y > elbow.y ? [shoulder, elbow] : [elbow, hand];
  const drop = from.y - to.y;
  return from.clone().lerp(to, drop > 0.01 ? Math.min(1, Math.max(0, (from.y - y) / drop)) : 0);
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
      const to = from.clone().addScaledVector(way, step.radius * (isBrow ? 0.35 + show.roll() * 0.65 : 0.6 + show.roll() * 0.5));
      const coil = { radius: isBrow ? step.radius * 0.2 : 0, turns: isBrow ? 1.6 : 0, phase: show.roll() * TURN };
      const path = hang(from, to, isBrow ? -0.12 : 0.02, (show.roll() - 0.5) * (isBrow ? 0.3 : 0.08));
      return { path, index: spin(stage, show, { ...step, snaps: true, width: step.width * (isBrow ? 0.3 + show.roll() * 0.35 : 0.7 + show.roll() * 0.6) }, { path, coil }, when, isBrow ? "draw" : "burst") };
    });
    stage.follow({ until: when + (step.lasts / 1000) * TORN_AT, step: () => {
      const moved = findHeart().sub(heart);
      const carry = (spot: Vector3) => spot.clone().add(moved);
      torn.forEach(({ path: [from, near, far, to], index }) => stage.threads.bend(index, [carry(from), carry(near), carry(far), carry(to)]));
    } });
  });
}

const FINGERS = ["thumb", "index", "middle", "ring", "pinky"];
/// Від останнього суглоба до нігтя, частка попередньої фаланги.
const NAIL_SHARE = 0.8;

/// Кігті тримаються пальців тієї руки, що простягнута вперед.
function growClaws(stage: EffectStage, show: EffectShow, step: ThreadStep, at: Vector3, when: number) {
  stage.wait(when, () => {
    const figure = stage.findActor(at)?.figure;
    if (!figure?.findJoint) return;
    const find = (bone: string) => figure.findJoint!(bone)!.spot;
    const side = find("hand_l").sub(at).dot(show.towards) > find("hand_r").sub(at).dot(show.towards) ? "l" : "r";
    const findClaws = () => FINGERS.map((finger): ThreadPath => {
      const knuckle = find(`${finger}_03_${side}`);
      const along = knuckle.clone().sub(find(`${finger}_02_${side}`));
      const tip = knuckle.clone().addScaledVector(along, NAIL_SHARE);
      const way = along.normalize();
      const reach = (share: number, drop: number) => tip.clone().addScaledVector(way, step.radius * share).addScaledVector(UP, -step.radius * drop);
      return [knuckle, reach(0.3, -0.12), reach(0.75, 0.05), reach(1, 0.45)];
    });
    const claws = findClaws().map((path) => spin(stage, show, step, { path, coil: { ...STRAIGHT, phase: show.roll() * TURN } }, when, "burst"));
    stage.follow({ until: when + step.lasts / 1000, step: () => findClaws().forEach((path, index) => stage.threads.bend(claws[index], path)) });
  });
}

/// Штрихи пишуться на сторінці, здіймаються й плутаються над нею, а тоді лягають назад рівними рядками.
function writeScript(stage: EffectStage, show: EffectShow, step: ThreadStep, at: Vector3, when: number) {
  stage.wait(when, () => {
    const actor = stage.findActor(at);
    if (!actor) return;
    const page = findChestFront(actor);
    const { roll } = show;
    const place = (spot: Vector3) => spot.clone().applyQuaternion(page.turn).add(page.spot);
    const strokes = Array.from({ length: step.count }, (_, row) => {
      const height = (0.5 - (row + 0.5) / step.count) * step.radius * 1.2;
      const line = [0, 1, 2, 3].map((part) => new Vector3((part / 3 - 0.5) * step.radius, height, PAGE_SKIN));
      const tangle = line.map(() => new Vector3((roll() - 0.5) * step.radius * 1.3, (roll() * 1.7 - 0.2) * step.radius, PAGE_SKIN - roll() * 0.08));
      const findPath = (lifted: number) => line.map((home, part) => place(home.clone().lerp(tangle[part], lifted))) as unknown as ThreadPath;
      return { findPath, index: spin(stage, show, step, { path: findPath(0), coil: { ...STRAIGHT, phase: roll() * TURN } }, when) };
    });
    if (show.isCalm) return;
    stage.follow({ until: when + step.lasts / 1000, step: (now) => {
      const share = (now - when) / (step.lasts / 1000);
      const lifted = smoothstep(share, 0.12, 0.38) - smoothstep(share, 0.58, 0.82);
      strokes.forEach(({ findPath, index }) => stage.threads.bend(index, findPath(lifted)));
    } });
  });
}

type VineCoil = { radius: number; turns: number; phase: number; flat?: { yaw: number; share: number } };
type Vine = { findPath: () => ThreadPath; coil: VineCoil; width: number; tone: "core" | "edge" };

const VINE_LEG = 0.095;
const VINE_TORSO = 0.23;
const THORNS_PER_VINE = 8;
const THORN = 0.11;

/// Лози з колючками ростуть із землі й обвивають ноги й тулуб упритул до тіла.
function bindWithVines(stage: EffectStage, show: EffectShow, step: ThreadStep, at: Vector3, when: number) {
  stage.wait(when, () => {
    const actor = stage.findActor(at);
    if (!actor?.figure.findJoint) return;
    listVines(stage, actor, step).forEach((vine) => growVine(stage, show, step, vine, when));
  });
}

function listVines(stage: EffectStage, { figure, yaw }: CrewActor, step: ThreadStep): Vine[] {
  const scale = figure.height / GROWN_METERS;
  const find = (bone: string) => figure.findJoint!(bone)!.spot;
  const legs = ["l", "r"].flatMap((side, leg): Vine[] => [1, -1].map((way) => ({
    findPath: () => {
      const foot = find(`foot_${side}`);
      return bendThrough(stage.findFloor(foot).setX(foot.x).setZ(foot.z), find(`calf_${side}`), find(`thigh_${side}`));
    },
    coil: { radius: VINE_LEG * scale, turns: (way > 0 ? 1.7 : 2.9) * way, phase: (leg + (way > 0 ? 0 : 0.5)) * Math.PI },
    width: step.width * (way > 0 ? 1 : 0.55),
    tone: way > 0 ? "core" : "edge",
  })));
  const torso = [1, -1].map((way): Vine => ({
    findPath: () => hang(find("pelvis").clone().addScaledVector(UP, -0.08 * scale), find("spine_03").clone().addScaledVector(UP, 0.14 * scale), 0, 0),
    coil: { radius: VINE_TORSO * scale, turns: 1.9 * way, phase: way > 0 ? 0 : Math.PI, flat: { yaw, share: 0.22 } },
    width: step.width * (way > 0 ? 0.85 : 0.5),
    tone: way > 0 ? "core" : "edge",
  }));
  return [...legs, ...torso];
}

function growVine(stage: EffectStage, show: EffectShow, step: ThreadStep, { findPath, coil, width, tone }: Vine, when: number) {
  const { roll, colors, isCalm } = show;
  const [lasts, opens] = [step.lasts / 1000, isCalm ? 0.01 : step.opensMs / 1000];
  const index = spin(stage, { ...show, colors: { ...colors, body: colors[tone] } }, { ...step, width }, { path: findPath(), coil }, when, "grow");
  const thorns = Array.from({ length: THORNS_PER_VINE }, (_, thorn) => {
    const share = (thorn + 0.3 + roll() * 0.5) / THORNS_PER_VINE;
    const size = THORN * (0.7 + roll() * 0.6);
    const sprouts = when + opens * (1 - (1 - share) ** (1 / 3));
    const placed = stage.props.place({ form: "thorn", matter: "wood", at: findCoilSpot(findPath(), coil, share).spot, turn: new Quaternion(), bornAt: sprouts, lasts: when + lasts - sprouts, opens: 0.15, seed: roll(), size: [size, size, size], tint: colors.edge, trim: colors.core, glow: 0, isBreaking: false });
    return { placed, share, size };
  });
  const place = () => {
    const path = findPath();
    stage.threads.bend(index, path);
    for (const { placed, share, size } of thorns) {
      const { spot, out } = findCoilSpot(path, coil, share);
      const way = out.addScaledVector(UP, 0.35).normalize();
      placed.move(spot.addScaledVector(way, size * 0.2), new Quaternion().setFromUnitVectors(UP, way), 1);
    }
  };
  place();
  stage.follow({ until: when + lasts, step: place });
}

/// Та сама формула звою, що у VERTEX ниток.
function findCoilSpot([a, b, c, d]: ThreadPath, { radius, turns, phase, flat }: VineCoil, share: number) {
  const axis = d.clone().sub(a).normalize();
  const side = new Vector3().crossVectors(axis, Math.abs(axis.y) > 0.8 ? new Vector3(1, 0, 0) : UP).normalize();
  const over = new Vector3().crossVectors(axis, side);
  const angle = turns * TURN * share + phase;
  const out = side.multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle));
  const offset = out.clone().multiplyScalar(radius);
  if (flat) {
    const ahead = new Vector3(Math.sin(flat.yaw), 0, Math.cos(flat.yaw));
    offset.addScaledVector(ahead, -offset.dot(ahead) * flat.share);
  }
  const rest = 1 - share;
  const spot = a.clone().multiplyScalar(rest ** 3).addScaledVector(b, 3 * rest * rest * share).addScaledVector(c, 3 * rest * share * share).addScaledVector(d, share ** 3).add(offset);
  return { spot, out };
}

/// Косий розтин по грудях: вбік, вгору, вперед від spine_03, у метрах дорослого.
const GASH = [[-0.25, 0.26, 0.11], [-0.09, 0.12, 0.23], [0.09, -0.03, 0.23], [0.25, -0.18, 0.11]] as const;
const GASH_APART = 0.11;
const BUBBLES = 16;
const DRIPS = 9;

/// Вузькі рани лягають по тілу, пузиряться й стікають на землю.
function openGashes(stage: EffectStage, show: EffectShow, step: ThreadStep, at: Vector3, when: number) {
  const { roll, colors, origin, isCalm } = show;
  stage.wait(when, () => {
    const actor = stage.findActor(at);
    const findHeart = () => actor?.figure.findJoint?.("spine_03")?.spot.clone() ?? findBodySpot(stage, at, "body");
    const scale = (actor?.figure.height ?? GROWN_METERS) / GROWN_METERS;
    const heart = findHeart();
    const ahead = new Vector3(origin.x - heart.x, 0, origin.z - heart.z).normalize();
    const across = new Vector3().crossVectors(UP, ahead);
    const gashes = Array.from({ length: step.count }, (_, gash) => {
      const rise = (gash - (step.count - 1) / 2) * GASH_APART;
      return GASH.map(([aside, up, out]) => new Vector3().addScaledVector(across, aside).addScaledVector(UP, up + rise).addScaledVector(ahead, out).multiplyScalar(scale)) as unknown as ThreadPath;
    });
    const place = (path: ThreadPath, moved: Vector3) => path.map((spot) => spot.clone().add(moved)) as unknown as ThreadPath;
    const drawn = gashes.map((path, gash) => ({ path, index: spin(stage, show, step, { path: place(path, heart), coil: { ...STRAIGHT, phase: roll() * TURN } }, when + gash * 0.05, "grow") }));
    stage.follow({ until: when + step.lasts / 1000, step: () => {
      const moved = findHeart();
      drawn.forEach(({ path, index }) => stage.threads.bend(index, place(path, moved)));
    } });
    if (isCalm) return;
    const findOnGash = () => {
      const path = gashes[Math.floor(roll() * gashes.length)];
      return findCoilSpot(place(path, heart), { radius: 0, turns: 0, phase: 0 }, 0.15 + roll() * 0.7).spot;
    };
    const flat = { jag: 0, dark: 0, glow: 0.12 };
    for (let bubble = 0; bubble < BUBBLES; bubble += 1) {
      const spot = findOnGash().addScaledVector(ahead, 0.02);
      stage.ribbons.draw({ ...flat, mode: "orb", jag: 1, points: [spot, spot, spot, spot], bornAt: when + 0.15 + (bubble / BUBBLES) * 1.3, travel: 0, lasts: 0.35, seed: roll(), width: 0.014 + roll() * 0.016 }, colors.body, colors.edge);
    }
    const floor = stage.findFloor(at).y;
    for (let drip = 0; drip < DRIPS; drip += 1) {
      const from = findOnGash();
      const to = from.clone().setY(floor + 0.02);
      stage.ribbons.draw({ ...flat, mode: "trail", points: [from, from.clone().lerp(to, 0.3), from.clone().lerp(to, 0.65), to], bornAt: when + 0.3 + (drip / DRIPS) * 1.2, travel: 0.45, lasts: 0.7, seed: roll(), width: 0.006, glow: 0 }, colors.edge, colors.edge);
    }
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
