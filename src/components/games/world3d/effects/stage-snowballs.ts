import { CubicBezierCurve3, Euler, Quaternion, Vector3 } from "three";
import type { FlightStep } from "@/rules/world3d/spells/effect-steps";
import { listStrikeSpots } from "@/rules/world3d/spells/ground-courses";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectShow, EffectStage } from "./effect-stage";
import { flinch } from "./stage-reactions";

const FOOT = 0.3048;
/// Перша грудка влучає разом із числами, решта — урозсип за цей час.
const RAGGED_SECONDS = 0.95;
const SLOWEST_SECONDS = 0.75;
const ARC = 0.09;
const BURST_SECONDS = 0.5;
/// Розмір уламків на землі в частках грудки.
const CRUMBS = [1, 0.65, 0.4];
const JERK = 0.42;
/// Де на одягненому тілі зросту 1,8 м лишається сніг: кістка, висота від суглоба, відступ від осі.
const BODY_SPOTS = [
  { bone: "spine_03", spare: 0.76, up: 0.06, out: 0.17 }, { bone: "spine_01", spare: 0.6, up: 0.02, out: 0.16 },
  { bone: "upperarm_l", spare: 0.74, up: -0.06, out: 0.09 }, { bone: "thigh_r", spare: 0.42, up: -0.14, out: 0.1 }, { bone: "upperarm_r", spare: 0.74, up: -0.04, out: 0.09 },
] as const;
const USUAL_HEIGHT = 1.8;
const FALLING = 4.9;
const UP = new Vector3(0, 1, 0);

type Landing = { at: Vector3; actor: CrewActor | null; hold: (() => Vector3) | null; hitsAt: number; size: number };

export function throwSnowballs(stage: EffectStage, show: EffectShow, step: FlightStep, bornAt: number, impactAt: number) {
  const landings = listLandings(stage, show, step, impactAt);
  for (const landing of landings) {
    const { at, actor, hitsAt, size } = landing;
    if (!show.isCalm) {
      hurlBall(stage, show, landing, Math.max(bornAt, hitsAt - Math.min(SLOWEST_SECONDS, show.from.distanceTo(at) / step.metersPerSecond)));
      scatterPowder(stage, show, landing);
      if (actor && hitsAt > impactAt) stage.wait(hitsAt, () => flinch(stage, show, actor, JERK));
    }
    leaveSnow(stage, show, landing, step.tailMs / 1000);
    if (!actor) stage.washes.show({ look: "blown", at, volume: null, meters: size * 3.2, reach: stage.flash.openReach, palette: show.palette, bornAt: hitsAt, lasts: step.tailMs / 1000, opens: 0.12, seed: show.roll() });
  }
}

/// Кожна друга грудка — в тіло, доки тіл вистачає; решта лягає по землі зони.
function listLandings(stage: EffectStage, show: EffectShow, step: FlightStep, impactAt: number): Landing[] {
  const { roll, marks, volume, center } = show;
  const count = step.balls ?? 1;
  const bodies = marks.flatMap(({ target, point }) => (target ? stage.findActor(point) ?? [] : []));
  const thrownAtBodies = Math.min(Math.round(count * 0.55), bodies.length * BODY_SPOTS.length);
  const ground = listStrikeSpots(count - thrownAtBodies, (volume?.sizeFeet ?? 5) * FOOT, roll);
  return Array.from({ length: count }, (_, index) => {
    const hitsAt = impactAt + (index ? ((index + roll() * 0.8) / count) * RAGGED_SECONDS : 0);
    const size = step.width * (0.65 + roll() ** 2 * 0.95);
    const turn = Math.floor(index / 2);
    const isAtBody = index % 2 ? count - thrownAtBodies <= turn : turn < thrownAtBodies;
    if (isAtBody && bodies.length) {
      const actor = bodies[turn % bodies.length];
      const hold = holdOnBody(actor, BODY_SPOTS[Math.floor(turn / bodies.length) % BODY_SPOTS.length], show);
      return { at: hold(), actor, hold, hitsAt, size };
    }
    const { x, z } = ground[index % ground.length];
    return { at: stage.findFloor(new Vector3(center.x + x, center.y, center.z + z)), actor: null, hold: null, hitsAt, size };
  });
}

/// Місце на боці тіла, оберненому до чарівника; далі воно їде разом із кісткою.
function holdOnBody(actor: CrewActor, { bone, spare, up, out }: (typeof BODY_SPOTS)[number], { from, roll }: EffectShow): () => Vector3 {
  const share = actor.figure.height / USUAL_HEIGHT;
  const side = from.clone().sub(actor.spot).setY(0).normalize().applyAxisAngle(UP, (roll() - 0.5) * 0.9).multiplyScalar(out * share);
  side.y = up * share;
  const start = actor.figure.findJoint?.(bone);
  if (!start) return () => actor.spot.clone().add(side).setY(actor.spot.y + actor.figure.height * spare);
  const own = side.clone().applyQuaternion(start.turn.clone().invert());
  return () => {
    const { spot, turn } = actor.figure.findJoint?.(bone) ?? start;
    return own.clone().applyQuaternion(turn).add(spot);
  };
}

function hurlBall(stage: EffectStage, show: EffectShow, landing: Landing, leavesAt: number) {
  const { roll, colors, from } = show;
  const { at, hold, hitsAt, size } = landing;
  const flight = hitsAt - leavesAt;
  const start = from.clone().add(new Vector3(roll() - 0.5, roll() * 0.5, roll() - 0.5).multiplyScalar(0.45));
  const path = findArc(start, at, roll);
  const axis = new Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).normalize();
  const spin = 7 + roll() * 9;
  const turn = new Quaternion().setFromAxisAngle(axis, roll() * 6);
  const ball = stage.props.place({
    form: "snowball", matter: "snow", at: start, turn, bornAt: leavesAt, lasts: findBreakingLife(flight), opens: 0.06, seed: roll(),
    size: [size * (0.85 + roll() * 0.3), size * (0.8 + roll() * 0.25), size], tint: colors.core, trim: colors.edge, glow: 0, isBreaking: true,
  });
  stage.follow({ until: hitsAt + BURST_SECONDS, step: (now) => {
    const share = Math.min(1, Math.max(0, (now - leavesAt) / flight));
    ball.move(share < 1 ? path.getPoint(share) : hold?.() ?? at, turn.clone().multiply(new Quaternion().setFromAxisAngle(axis, spin * share * flight)), 1);
  } });
  for (let index = 0; index < 14; index += 1) {
    const share = (index + roll()) / 14;
    stage.sparks.throw({
      at: path.getPoint(share), way: [(roll() - 0.5) * 0.5, (roll() - 0.3) * 0.3, (roll() - 0.5) * 0.5], bornAt: leavesAt + share * flight, lasts: 0.4 + roll() * 0.5,
      size: size * (0.07 + roll() * 0.13), pull: 1.8, limit: 99, seed: roll(), move: 0, glow: 0.95,
    }, colors.core);
  }
}

/// Річ ламається наприкінці свого життя: добираємо його так, щоб перші тріщини припали на влучання.
const findBreakingLife = (flight: number) => (flight < 1.05 ? flight / 0.6 : flight + 0.7);

function findArc(start: Vector3, end: Vector3, roll: () => number) {
  const lift = start.distanceTo(end) * ARC * (0.6 + roll());
  const sway = new Vector3(end.z - start.z, 0, start.x - end.x).multiplyScalar((roll() - 0.5) * 0.12);
  const [near, far] = [0.33, 0.67].map((share) => start.clone().lerp(end, share).add(sway).setY(start.y + (end.y - start.y) * share + lift));
  return new CubicBezierCurve3(start, near, far, end);
}

/// Удар розбиває грудку на порошок: більшість летить назад і вбоки від тіла, з землі — вгору.
function scatterPowder({ sparks }: EffectStage, { from, colors, roll }: EffectShow, { at, actor, hitsAt, size }: Landing) {
  const back = from.clone().sub(at).setY(0).normalize().multiplyScalar(actor ? 1 : 0.2);
  for (let index = 0; index < 30; index += 1) {
    const speed = 0.5 + roll() * 1.7;
    const isDust = index % 3 > 0;
    sparks.throw({
      at, way: [(back.x * 0.6 + roll() * 2 - 1) * speed, (0.3 + roll() * (actor ? 0.8 : 1.5)) * speed, (back.z * 0.6 + roll() * 2 - 1) * speed], bornAt: hitsAt, lasts: isDust ? 0.6 + roll() * 0.7 : 0.4 + roll() * 0.3,
      size: size * (isDust ? 0.05 + roll() * 0.07 : 0.12 + roll() * 0.1), pull: isDust ? 1.6 : 5, limit: 99, seed: roll(), move: 0, glow: 0.95,
    }, colors.core);
  }
}

/// Приліплений сніг їде на одязі, а тоді сам відвалюється й розсипається об землю; на землі лишаються уламки грудки.
function leaveSnow(stage: EffectStage, show: EffectShow, { at, hold, hitsAt, size }: Landing, stays: number) {
  const { roll, colors, from } = show;
  const bornAt = show.isCalm ? hitsAt : hitsAt + 0.05;
  const snow = { form: "snowball", matter: "snow", bornAt, opens: 0.09, tint: colors.core, trim: colors.edge, glow: 0 } as const;
  if (!hold) {
    for (const share of CRUMBS) {
      const spot = at.clone().add(new Vector3(roll() - 0.5, 0, roll() - 0.5).multiplyScalar(size * 2.4)).setY(at.y + size * share * 0.18);
      stage.props.place({ ...snow, at: spot, turn: new Quaternion().setFromEuler(new Euler((roll() - 0.5) * 0.7, roll() * 6, (roll() - 0.5) * 0.7)), lasts: stays * (0.75 + roll() * 0.25), seed: roll(), size: [size * share, size * share * 0.62, size * share * (0.7 + roll() * 0.3)], isBreaking: false });
    }
    return;
  }
  const floor = stage.findFloor(at).y;
  const holds = stays * (0.45 + roll() * 0.4);
  const lasts = findBreakingLife(holds + Math.sqrt(Math.max(0, at.y - floor) / FALLING));
  const turn = new Quaternion().setFromEuler(new Euler(0, Math.atan2(from.x - at.x, from.z - at.z), roll() * 6, "YXZ"));
  const lump = stage.props.place({ ...snow, at, turn, lasts, seed: roll(), size: [size * 0.95, size * 0.75, size * 0.36], isBreaking: true });
  let left = at;
  stage.follow({ until: bornAt + lasts, step: (now) => {
    const falls = now - bornAt - holds;
    if (falls <= 0) left = hold();
    lump.move(falls <= 0 ? left : left.clone().setY(Math.max(floor + 0.03, left.y - FALLING * falls * falls)), turn, 1);
  } });
}
