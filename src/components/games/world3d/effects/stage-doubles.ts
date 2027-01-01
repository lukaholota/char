import { Matrix4, Vector3 } from "three";
import type { DoubleStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import { DoubleFigure } from "./double-figure";
import { findSpirit, GhostFigure } from "./ghost-figure";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
const CLOSES_SHARE = 0.18;
const APPEARS_SECONDS = 0.35;
/// Привид довше збирається з диму й довше розходиться ним.
const GATHERS_SHARE = 0.85;
const SCATTERS_SHARE = 0.32;
const LONGEST_TRAIL = 1.2;
/// На такій частці шляху від тіла відлуння вже має повну густину: на самому тілі його не видно.
const PARTS_SHARE = 0.3;
/// Світло на землі під привидом: слабке, без кола.
const GROUND_LIGHT = { strength: 0.5, meters: 2.2 };
/// Пласка скибка й тінь на землі: зовсім нульова товщина зіпсувала б нормалі.
const FLAT = 0.02;
const LOOM_LEAN = 0.2;
/// Пів товщини тіла, щоб лежачий не тонув у землі, і наскільки його підносить, поки він встає.
const [BACK_METERS, HOVER_METERS] = [0.14, 0.35];
/// Скільки метрів двійник проходить від дзеркала і скільки часу зрізу дзеркало ще стоїть.
const STEP_OUT = 0.45;
const PANE_SHARE = 1.5;
const LIGHT_COUNT = 2;
type Frame = { side: Vector3; ahead: Vector3; up: Vector3; offset: Vector3 };

export function raiseDoubles(stage: EffectStage, show: EffectShow, step: DoubleStep) {
  const spots = step.place === "center" ? listSpots(show, { ...step, place: "source" }).map(({ when }) => ({ at: show.origin, when })) : listSpots(show, step);
  const count = stage.base.quality === "light" ? Math.min(LIGHT_COUNT, step.count) : step.count;
  for (const { at, when } of spots) {
    const actor = stage.findActor(at);
    if (!actor) continue;
    for (let index = 0; index < count; index += 1) raiseDouble(stage, show, step, actor, when, isEcho(step) ? trailShift(step.shift, index, count) : turnShift(step.shift, index, count));
  }
}

function raiseDouble(stage: EffectStage, show: EffectShow, step: DoubleStep, actor: CrewActor, when: number, shift: DoubleStep["shift"]) {
  const [lasts, seed] = [step.lasts / 1000, show.roll()];
  if (step.motion === "slice") raisePane(stage, show, step, actor, when, shift);
  let double: DoubleFigure | GhostFigure | null = null;
  /// Світло відлуння стояло б упритул до тіла й вибілювало його.
  if (step.look === "ghost" && !isEcho(step)) lightGround(stage, show, step, actor, when, shift);
  stage.follow({
    until: when + lasts,
    step: (now) => {
      const age = now - when;
      if (age < 0) return;
      if (!double) stage.base.stage.scene.add((double = createDouble(stage, show, step, actor, seed)).root);
      const { grown, shown } = findProgress(step, age, lasts, show.isCalm);
      const aimed = step.roams && !show.isCalm ? swingShift(shift, step.roams * (Math.sin(age * 2.1 + seed * 7) + 0.45 * Math.sin(age * 6.7 + seed * 13))) : shift;
      const far = step.place === "center" ? stage.findFloor(show.center).sub(actor.spot) : new Vector3();
      const frame = buildFrame(step, actor.yaw, aimed, grown);
      const offset = frame.offset.add(far);
      const [placed, foot, height] = [placeFrame(frame, findBasis(step, actor.yaw, aimed), actor.spot), actor.spot.clone().add(offset), actor.figure.height * step.size];
      if (double instanceof GhostFigure) double.show(placed, { foot, height, along: frame.up.clone().normalize(), trail: findTrail(step, offset.clone().sub(far)) }, shown, now);
      else double.show(placed, [foot.x, foot.y, foot.z], height, shown, now);
    },
    stop: () => double?.dispose(),
  });
}

function createDouble({ base, doubleUniforms }: EffectStage, { palette }: EffectShow, step: DoubleStep, { figure }: CrewActor, seed: number) {
  if (step.look !== "ghost") return new DoubleFigure(figure.root, step, palette, seed, doubleUniforms);
  return new GhostFigure(figure.root, step, palette, seed, doubleUniforms, { renderer: base.stage.renderer, camera: base.stage.rig.camera, isLight: base.quality === "light" });
}

/// Слід тягнеться туди, звідки привид прийшов.
const findTrail = ({ motion }: DoubleStep, away: Vector3) => away.multiplyScalar(motion === "join" ? 1 : -1).clampLength(0, LONGEST_TRAIL);

function lightGround(stage: EffectStage, { colors }: EffectShow, step: DoubleStep, { spot, yaw }: CrewActor, bornAt: number, shift: DoubleStep["shift"]) {
  const at = spot.clone().add(buildFrame(step, yaw, shift, 1).offset).setY(spot.y + 0.7);
  stage.flash.add({ ...GROUND_LIGHT, at, color: colors.body.clone().lerp(colors.core, 0.3), strength: GROUND_LIGHT.strength * (0.4 + step.glow), bornAt, lasts: step.lasts / 1000, reach: stage.flash.openReach });
}

/// Дзеркало спалахує там, звідки двійник ступить уперед.
function raisePane(stage: EffectStage, { colors, roll }: EffectShow, step: DoubleStep, { figure, spot, yaw }: CrewActor, bornAt: number, shift: DoubleStep["shift"]) {
  const { offset } = buildFrame(step, yaw, shift, 0);
  stage.surfaces.lay({ look: "mirror", form: "upright", motion: "fade", at: spot.clone().add(offset), yaw, width: figure.height * step.size * 0.62, height: figure.height * step.size * 1.12, bend: 0, bornAt, lasts: (step.opensMs / 1000) * PANE_SHARE, seed: roll(), body: colors.body, edge: colors.core, opacity: 1 });
}

/// Справжній одяг не тане, тож суцільний двійник зникає тим самим рухом назад.
function findProgress({ look, opensMs, motion, spirit }: DoubleStep, age: number, lasts: number, isCalm: boolean) {
  const closing = Math.min(1, (1 - age / lasts) / CLOSES_SHARE);
  if (look === "solid" && motion !== "join" && motion !== "rise") return { grown: ease(isCalm ? 1 : Math.min(age / (opensMs / 1000), closing)), shown: 1 };
  /// У спокої привид, що вертається, стоїть там, звідки прийшов: на тілі його не видно.
  const grown = isCalm ? Number(look !== "ghost" || motion !== "join") : ease(age / (opensMs / 1000));
  if (look !== "ghost") return { grown, shown: Math.min(1, age / APPEARS_SECONDS) * ease(closing) };
  const gathers = Math.min(lasts * SCATTERS_SHARE, Math.max(APPEARS_SECONDS, (opensMs / 1000) * GATHERS_SHARE));
  const parted = !isCalm && isEcho({ look, motion, spirit }) ? ease((motion === "join" ? 1 - grown : grown) / PARTS_SHARE) : 1;
  return { grown, shown: ease(age / gathers) * ease((1 - age / lasts) / SCATTERS_SHARE) * parted };
}

const ease = (share: number) => { const held = Math.min(1, Math.max(0, share)); return held * held * (3 - 2 * held); };

const findLift = (grown: number) => ease((grown - 0.45) / 0.55);

/// Решта двійників стають дугою за спиною, останній — навпроти першого.
function turnShift([side, ahead, up]: DoubleStep["shift"], index: number, count: number): DoubleStep["shift"] {
  if (!index) return [side, ahead, up];
  const [reach, first] = [Math.hypot(side, ahead), Math.atan2(ahead, side)];
  const turn = first + ((-Math.PI - 2 * first) * index) / (count - 1);
  return [Math.cos(turn) * reach, Math.sin(turn) * reach, up];
}

const swingShift = ([side, ahead, up]: DoubleStep["shift"], turn: number): DoubleStep["shift"] => [side * Math.cos(turn) - ahead * Math.sin(turn), side * Math.sin(turn) + ahead * Math.cos(turn), up];

const isEcho = ({ look, ...step }: Pick<DoubleStep, "look" | "motion" | "spirit">) => look === "ghost" && findSpirit(step) === "echo";

/// Відлуння стають одне за одним на тому самому шляху.
const trailShift = ([side, ahead, up]: DoubleStep["shift"], index: number, count: number): DoubleStep["shift"] => {
  const share = (index + 1) / count;
  return [side * share, ahead * share, up * share];
};

const isLaid = ({ motion }: Pick<DoubleStep, "motion">) => motion === "stand" || motion === "lie";
const pointAhead = (yaw: number) => new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
const pointAside = (yaw: number) => new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

/// Тінь на землі сплющується вздовж свого напрямку, а не вздовж погляду тіла.
function findBasis(step: DoubleStep, yaw: number, [side, ahead]: DoubleStep["shift"]) {
  const facing = isLaid(step) ? yaw + (side || ahead ? Math.atan2(side, ahead) : Math.PI) : yaw;
  return { side: pointAside(facing), ahead: pointAhead(facing) };
}

function buildFrame(step: DoubleStep, yaw: number, shift: DoubleStep["shift"], grown: number): Frame {
  const { side, ahead } = findBasis(step, yaw, shift);
  const away = pointAside(yaw).multiplyScalar(shift[0]).addScaledVector(pointAhead(yaw), shift[1]).addScaledVector(UP, shift[2]);
  const { size } = step;
  const put = (wide: number, deep: number, tall: number, offset: Vector3): Frame => ({ side: side.clone().multiplyScalar(wide), ahead: ahead.clone().multiplyScalar(deep), up: UP.clone().multiplyScalar(tall), offset });
  if (step.motion === "split" || step.motion === "join") return put(size, size, size, away.multiplyScalar(step.motion === "split" ? grown : 1 - grown));
  if (step.motion === "resize") {
    const now = 1 + (size - 1) * grown;
    return put(now, now, now, away);
  }
  if (step.motion === "rise") {
    const lifted = findLift(grown), lean = (1 - lifted) * (Math.PI / 2);
    const offset = away.multiplyScalar(1 - lifted).addScaledVector(UP, BACK_METERS * Math.sin(lean) + HOVER_METERS * Math.sin(lifted * Math.PI));
    return { side: side.clone().multiplyScalar(size), up: UP.clone().multiplyScalar(Math.cos(lean)).addScaledVector(ahead, -Math.sin(lean)).multiplyScalar(size), ahead: ahead.clone().multiplyScalar(Math.cos(lean)).addScaledVector(UP, Math.sin(lean)).multiplyScalar(size), offset };
  }
  if (step.motion === "slice") return put(size * Math.min(1, grown * 4), size * Math.max(FLAT, (grown - 0.3) / 0.7), size, away.addScaledVector(pointAhead(yaw), (Math.max(0, grown - 0.3) / 0.7 - 1) * STEP_OUT));
  if (step.motion === "loom") {
    const now = 0.75 + (size - 0.75) * grown;
    const frame = put(now, now * 0.6, now * (0.7 + 0.3 * grown), away.multiplyScalar(grown));
    return step.look === "ghost" ? frame : { ...frame, up: frame.up.addScaledVector(ahead, LOOM_LEAN * grown * now) };
  }
  const rise = step.motion === "stand" ? grown * (Math.PI / 2) : 0;
  const long = size * (step.motion === "lie" ? grown : 1);
  const deep = size * (step.motion === "stand" ? Math.max(FLAT, (grown - 0.6) / 0.4) : FLAT);
  return {
    side: side.clone().multiplyScalar(size), up: ahead.clone().multiplyScalar(Math.cos(rise)).addScaledVector(UP, Math.sin(rise)).multiplyScalar(long),
    ahead: UP.clone().multiplyScalar(Math.cos(rise)).addScaledVector(ahead, -Math.sin(rise)).multiplyScalar(deep), offset: UP.clone().multiplyScalar(0.03).addScaledVector(away, step.motion === "stand" ? grown : 0),
  };
}

/// Місця тіла міряються від його стоп у старих осях і відкладаються в нових.
function placeFrame({ side, ahead, up, offset }: Frame, from: { side: Vector3; ahead: Vector3 }, spot: Vector3): Matrix4 {
  const measure = new Matrix4().makeBasis(from.side, UP, from.ahead).transpose();
  return new Matrix4().makeTranslation(spot.x + offset.x, spot.y + offset.y, spot.z + offset.z).multiply(new Matrix4().makeBasis(side, up, ahead)).multiply(measure).multiply(new Matrix4().makeTranslation(-spot.x, -spot.y, -spot.z));
}
