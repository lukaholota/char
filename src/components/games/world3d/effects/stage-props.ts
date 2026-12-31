import { Euler, Quaternion, Vector3 } from "three";
import type { PropStep } from "@/rules/world3d/spells/effect-steps";
import { listPropPieces, posePiece, type PropCourse } from "@/rules/world3d/spells/prop-forms";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectShow, EffectStage } from "./effect-stage";
import { flinch } from "./stage-reactions";
import { listNeighbours, listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Зріст, під який підібрано розміри; для нижчих і вищих речі на тілі змінюються разом із ним.
export const USUAL_HEIGHT = 1.8;
const SWORD_GRIP_FROM_MIDDLE = 0.376;
/// Скроні над суглобом голови й відстань перед лицем, грудьми і за спиною.
const BROW: readonly [number, number, number] = [0, 0.165, 0.005];
const [FACE_AWAY, CHEST_AWAY, BEHIND_AWAY, OVERHEAD] = [0.46, 0.52, 0.8, 0.22];

type Anchor = { spot: Vector3; turn: Quaternion };

export function placeProps(stage: EffectStage, show: EffectShow, step: PropStep) {
  const { roll, colors, isCalm } = show;
  const [lasts, opens] = [step.lasts / 1000, step.opensMs / 1000];
  for (const { at, when } of listSpots(show, step)) {
    if (step.motion === "volley") {
      scatterVolley(stage, show, step, at, when);
      continue;
    }
    const actor = step.place === "center" ? null : stage.findActor(at);
    const isWorn = step.stands === "brow" || step.stands === "wrist";
    const size = step.size * (isWorn && actor ? actor.figure.height / USUAL_HEIGHT : 1);
    const radius = step.stands === "wrist" && step.form === "sword" ? -size * SWORD_GRIP_FROM_MIDDLE : step.radius;
    const course: PropCourse = { motion: step.motion, points: step.points, radius, tall: step.tall, size, turns: step.turns, opens, lasts };
    const pieces = listPropPieces(step.count, Boolean(step.isCrossed), roll).map((piece) => ({
      piece, placed: stage.props.place({ form: step.form, matter: step.matter, at, turn: new Quaternion(), bornAt: when, lasts, opens, seed: piece.seed, size: [size, size, size], tint: colors[step.tint], trim: colors[step.trim], glow: step.glow, isBreaking: step.ends === "break" && !isCalm }),
    }));
    if (step.turn !== undefined) {
      const offset = stage.base.stage.rig.now.yaw + step.turn - findAnchorYaw(show, actor) - pieces[0].piece.angle;
      pieces.forEach(({ piece }) => { piece.angle += offset; });
    }
    stage.follow({ until: when + lasts, step: (now) => {
      if (now < when && step.stands !== "palm") return;
      const anchor = findAnchor(stage, show, step, at, actor, size);
      for (const { piece, placed } of pieces) {
        const { side, up, ahead, yaw, pitch, roll: lean, scale } = posePiece(course, piece, Math.max(0, now - when), isCalm);
        placed.move(new Vector3(side, up, ahead).applyQuaternion(anchor.turn).add(anchor.spot), new Quaternion().setFromEuler(new Euler(pitch, yaw, lean, "YXZ")).premultiply(anchor.turn), Math.max(scale, 0.001));
      }
    } });
  }
}

const VOLLEY = { perNeighbour: 5, within: 2.5, arc: 0.12 };

/// Шипи розлітаються з місця влучання й лишаються стирчати: по кілька в тих, хто поруч, решта в землі.
function scatterVolley(stage: EffectStage, show: EffectShow, step: PropStep, at: Vector3, when: number) {
  const { roll, colors, isCalm } = show;
  const [lasts, flies] = [step.lasts / 1000, isCalm ? 0.001 : step.opensMs / 1000];
  const neighbours = listNeighbours(show, at).filter((spot) => spot.distanceTo(at) < VOLLEY.within);
  const inBodies = neighbours.flatMap((spot) => Array.from({ length: VOLLEY.perNeighbour }, () => spot.clone().add(new Vector3(roll() - 0.5, (roll() - 0.6) * 2.4, roll() - 0.5).multiplyScalar(0.22)))).slice(0, step.count / 2);
  const floor = stage.findFloor(at).y;
  const inGround = Array.from({ length: step.count - inBodies.length }, (_, index) => {
    const turn = ((index + roll() * 0.7) / (step.count - inBodies.length)) * Math.PI * 2;
    const reach = step.radius * (0.4 + roll() * 0.7);
    return new Vector3(at.x + Math.cos(turn) * reach, floor + step.size * 0.3, at.z + Math.sin(turn) * reach);
  });
  const thorns = [...inBodies, ...inGround].map((spot) => {
    const way = spot.clone().sub(at).normalize();
    const end = spot.addScaledVector(way, -step.size * 0.3);
    const turn = new Quaternion().setFromUnitVectors(UP, way);
    const size = step.size * (0.75 + roll() * 0.5);
    const placed = stage.props.place({ form: step.form, matter: step.matter, at, turn, bornAt: when, lasts, opens: 0.01, seed: roll(), size: [size, size, size], tint: colors[step.tint], trim: colors[step.trim], glow: step.glow, isBreaking: step.ends === "break" });
    return { placed, end, turn, size, pace: 0.8 + roll() * 0.4 };
  });
  stage.follow({ until: when + lasts, step: (now) => {
    if (now < when) return;
    for (const { placed, end, turn, size, pace } of thorns) {
      const share = Math.min(1, (now - when) / (flies * pace));
      const spot = at.clone().lerp(end, share);
      spot.y += Math.sin(share * Math.PI) * VOLLEY.arc;
      placed.move(spot, turn, size);
    }
  } });
  if (!isCalm) stage.wait(when + flies, () => neighbours.forEach((spot) => {
    const actor = stage.findActor(spot);
    if (actor) flinch(stage, show, actor, 0.8);
  }));
}

const findAnchorYaw = ({ towards }: EffectShow, actor: CrewActor | null) => actor?.yaw ?? Math.atan2(towards.x, towards.z);

/// Місце речі щокадру: ціль іде, хитається й падає, а річ іде з нею.
function findAnchor(stage: EffectStage, show: EffectShow, { stands, form, points, lift = 0 }: PropStep, at: Vector3, actor: CrewActor | null, size: number): Anchor {
  const yaw = findAnchorYaw(show, actor);
  const turn = new Quaternion().setFromAxisAngle(UP, yaw);
  if (stands === "palm") {
    actor?.figure.offerPalm?.();
    return { spot: show.findPalm().setY(show.findPalm().y + size * 0.5 + 0.02 + lift), turn };
  }
  if (stands === "wrist" && actor) return findWrist(actor, turn) ?? { spot: show.findPalm(), turn };
  const [feet, height] = actor ? [actor.spot, actor.figure.height] : [stage.findFloor(at), USUAL_HEIGHT];
  const stand = (up: number, ahead: number) => ({ spot: new Vector3(0, up + lift, ahead).applyQuaternion(turn).add(feet), turn });
  if (stands === "brow") {
    const head = actor?.figure.findJoint?.("head");
    return head ? { spot: new Vector3(...BROW).multiplyScalar(height / USUAL_HEIGHT).add(new Vector3(0, lift, 0)).applyQuaternion(head.turn).add(head.spot), turn: head.turn } : stand(height * 0.94, 0);
  }
  if (stands === "overhead") return stand(height + OVERHEAD + size * 0.5, 0);
  if (stands === "face") return stand(height * 0.92, FACE_AWAY);
  if (stands === "chest") return stand(height * 0.7, CHEST_AWAY);
  if (stands === "behind") return stand(height * 0.66, -BEHIND_AWAY);
  if (stands === "ground") return stand(0.015 + stage.props.measureHalf(form, points === "up" || points === "down") * size, 0);
  return stand(height * 0.5, 0);
}

/// Місце перед грудьми постаті, повернуте разом із нею: там стоять речі з stands "chest".
export function findChestFront({ spot, yaw, figure }: CrewActor) {
  const turn = new Quaternion().setFromAxisAngle(UP, yaw);
  return { spot: new Vector3(0, figure.height * 0.7, CHEST_AWAY).applyQuaternion(turn).add(spot), turn };
}

/// Де зараз лезо меча розміру size в руці: від гарди до вістря.
export function findBladeEdge(actor: CrewActor, size: number) {
  const wrist = findWrist(actor, new Quaternion().setFromAxisAngle(UP, actor.yaw));
  if (!wrist) return null;
  const long = (size * actor.figure.height) / USUAL_HEIGHT;
  const way = new Vector3(0, 0, -1).applyQuaternion(wrist.turn);
  return { guard: wrist.spot.clone().addScaledVector(way, long * 0.1), tip: wrist.spot.clone().addScaledVector(way, long * (0.5 + SWORD_GRIP_FROM_MIDDLE)) };
}

/// Браслет сидить упоперек передпліччя тієї руки, що простягнута.
function findWrist({ figure, yaw }: CrewActor, turn: Quaternion): Anchor | null {
  const ahead = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const [hand, elbow] = ["r", "l"].map((side) => [figure.findJoint?.(`hand_${side}`), figure.findJoint?.(`lowerarm_${side}`)] as const)
    .sort(([left], [right]) => (right?.spot.dot(ahead) ?? 0) - (left?.spot.dot(ahead) ?? 0))[0];
  if (!hand || !elbow) return null;
  const along = hand.spot.clone().sub(elbow.spot);
  return { spot: elbow.spot.clone().addScaledVector(along, 0.86), turn: new Quaternion().setFromUnitVectors(UP, along.normalize()).multiply(turn) };
}
