import { Vector3 } from "three";
import type { BodyPart, FlightStep, TonguesStep } from "@/rules/world3d/spells/effect-steps";
import { toMm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { listWallSegments } from "@/rules/world3d/wall-volume";
import { findWallHeight, toMeters } from "../spell-field";
import type { EffectShow, EffectStage } from "./effect-stage";
import { findBladeEdge } from "./stage-props";
import { isWanted, listSpots, listNeighbours } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Язик живе частку секунди: довший читався б як свічка, а не вогонь.
const TONGUE_SECONDS = 0.62;
export const TONGUE_GIRTH = 0.17;
/// Скільки шляху до цілі має лишатися перед рукою, щоб струмінь ще тримався пальця, а не йшов за опущеною рукою.
const STILL_AIMED = 0.8;
/// Частка зросту, з якої починають горіти язики, і розкид довкола неї.
const BODY_PARTS: Record<BodyPart, { at: number; tall: number }> = { body: { at: 0.52, tall: 0.5 }, feet: { at: 0.02, tall: 0.05 }, shoulders: { at: 0.8, tall: 0.06 }, head: { at: 0.95, tall: 0.06 } };
/// Звідки й доки горить саме тіло і яке воно там завширшки — у частках зросту.
const FIRE_PARTS: Record<BodyPart, { from: number; to: number; girth: number }> = { body: { from: 0, to: 0.79, girth: 0.145 }, feet: { from: 0, to: 0.06, girth: 0.12 }, shoulders: { from: 0.74, to: 0.83, girth: 0.14 }, head: { from: 0.9, to: 0.98, girth: 0.07 } };
/// Стільки язиків у кроці вже вкривають тіло суцільним вогнем.
const FULL_FIRE = 24;
/// Полумʼя входить у тіло, а не зупиняється перед ним.
const SINKS_METERS = 0.12;
const SHED_METERS = 0.24;
const MOST_SHED = 28;
const EMBERS_PER_METER = 6;
/// Скільки разів хвиля встигає пробігти лезом за один крок.
const BLADE_RUNS = 3;
const LEAP_SECONDS = 0.2;
const LEAP_METERS = 0.7;
/// Звідки над ціллю починає падати струмінь: трохи з боку камери, щоб удар у голову було видно. shortcut: про стелю сцена не знає — у низькій кімнаті початок сховає стеля; потрібна висота кімнати під ціллю.
const FALLS_FROM = new Vector3(0.3, 3.4, 0.7);

export function blowStream(stage: EffectStage, show: EffectShow, step: FlightStep, point: Vector3, bornAt: number, impactAt: number) {
  const { findPalm, roll, colors } = show;
  const from = step.course === "fall" ? point.clone().add(FALLS_FROM.clone().applyAxisAngle(UP, stage.base.stage.rig.now.yaw)) : show.from;
  const way = point.clone().sub(from);
  const reach = way.length();
  const to = point.clone().addScaledVector(way.normalize(), SINKS_METERS);
  const lasts = step.tailMs / 1000;
  const flame = stage.flames.light({ from, to, bornAt, travel: impactAt - bornAt, lasts, width: step.width, seed: roll(), burns: step.burns ?? "bright" }, colors);
  if (!show.isCalm) shedTongues(stage, show, step, from, to, bornAt, impactAt);
  if (step.course === "fall") return;
  const until = impactAt + lasts * 0.4;
  const held = from.clone();
  stage.follow({ until, step: () => {
    const palm = findPalm();
    const isAimed = point.distanceTo(palm) < reach + 0.05 && palm.clone().sub(show.origin).dot(way) > from.clone().sub(show.origin).dot(way) * STILL_AIMED;
    if (isAimed) stage.flames.hold(flame, held.copy(palm), to);
  } });
}

/// Дорогою струмінь губить клапті полумʼя: вони лижуть угору й гаснуть, і тому він читається вогнем, а не мотузкою.
function shedTongues(stage: EffectStage, { roll, colors }: EffectShow, step: Pick<FlightStep, "width" | "tailMs" | "burns">, from: Vector3, to: Vector3, bornAt: number, impactAt: number) {
  const way = to.clone().sub(from);
  const count = Math.min(MOST_SHED, Math.round(way.length() / SHED_METERS));
  const ahead = way.clone().normalize();
  for (let index = 0; index < count; index += 1) {
    const share = (index + 0.4 + roll() * 0.6) / count;
    const root = from.clone().addScaledVector(way, share);
    const height = step.width * (2.4 + roll() * 2.4);
    const tip = root.clone().addScaledVector(UP, height * (0.55 + roll() * 0.6)).addScaledVector(ahead, height * (roll() - 0.1));
    const at = bornAt + (impactAt - bornAt) * share + roll() * step.tailMs * 0.00055;
    stage.flames.light({ from: root, to: tip, bornAt: at, travel: 0, lasts: 0.36 + roll() * 0.3, width: height * TONGUE_GIRTH + 0.006, seed: roll(), burns: step.burns ?? "bright" }, colors);
  }
}

export function burnTongues(stage: EffectStage, show: EffectShow, step: TonguesStep) {
  if (step.blade) return burnBlade(stage, show, step, step.blade);
  if (step.leaps) return leapFire(stage, show, step);
  const { roll, colors, findPalm, isCalm } = show;
  const lasts = step.lasts / 1000;
  /// Зменшений рух: ті самі язики стоять увесь крок, а не спалахують один за одним.
  const burnsFor = isCalm ? lasts : Math.min(TONGUE_SECONDS, lasts);
  for (const { at, when } of listSpots(show, step)) {
    if (step.row) {
      raiseFireWall(stage, show, step, step.row, stage.findFloor(at), when);
      continue;
    }
    const body = step.place === "targets" || step.place === "source" ? stage.findActor(at) : null;
    if (body && step.burns === "bright") {
      wrapInFire(stage, show, step, body, when);
      continue;
    }
    const { at: share, tall } = BODY_PARTS[step.on ?? "body"];
    const flames = Array.from({ length: step.amount }, (_, index) => {
      const turn = ((index * 0.618) % 1) * Math.PI * 2;
      const far = step.spread * (0.55 + roll() * 0.45);
      const lift = body ? body.spot.y + body.figure.height * (share + (roll() - 0.5) * tall) - at.y : (roll() - 0.5) * step.spread;
      const root = new Vector3(Math.cos(turn) * far, lift, Math.sin(turn) * far);
      const height = step.size * (0.55 + roll() * 0.45);
      const tip = root.clone().addScaledVector(UP, height).add(new Vector3(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(height * 0.22));
      const bornAt = when + (isCalm ? 0 : (index / step.amount) * Math.max(0, lasts - burnsFor));
      const flame = { bornAt, travel: 0, lasts: burnsFor, width: height * TONGUE_GIRTH + 0.006, seed: roll(), burns: step.burns };
      return { root, tip, index: stage.flames.light({ ...flame, from: at.clone().add(root), to: at.clone().add(tip) }, colors) };
    });
    if (step.place !== "hand") continue;
    stage.follow({ until: when + lasts, step: () => {
      const palm = findPalm();
      flames.forEach(({ root, tip, index }) => stage.flames.hold(index, palm.clone().add(root), palm.clone().add(tip)));
    } });
  }
}

function burnBlade(stage: EffectStage, show: EffectShow, step: TonguesStep, size: number) {
  const { roll, colors, origin, isCalm } = show;
  const actor = stage.findActor(origin);
  if (!actor) return;
  const lasts = step.lasts / 1000;
  const burnsFor = isCalm ? lasts : Math.min(TONGUE_SECONDS, lasts);
  const up = UP.clone().multiplyScalar(step.isRunning ? 0.25 : 1);
  for (const { when } of listSpots(show, step)) {
    const flames = Array.from({ length: step.amount }, (_, index) => {
      const share = (index * (step.isRunning ? BLADE_RUNS / step.amount : 0.618)) % 1;
      const height = step.size * (0.55 + roll() * 0.45);
      const bornAt = when + (isCalm ? 0 : (index / step.amount) * Math.max(0, lasts - burnsFor));
      const flame = stage.flames.light({ from: origin, to: origin, bornAt, travel: 0, lasts: burnsFor, width: height * TONGUE_GIRTH + 0.006, seed: roll(), burns: step.burns }, colors);
      return { share, height, bornAt, flame };
    });
    const hold = () => {
      const edge = findBladeEdge(actor, size);
      if (!edge) return;
      const way = edge.tip.clone().sub(edge.guard).normalize().multiplyScalar(step.isRunning ? 1 : 0.35);
      flames.forEach(({ share, height, flame }) => {
        const root = edge.guard.clone().lerp(edge.tip, share);
        stage.flames.hold(flame, root, root.clone().add(way.clone().add(up).multiplyScalar(height)));
      });
    };
    hold();
    stage.follow({ until: when + lasts, step: hold });
    if (!step.isRunning || isCalm) continue;
    flames.forEach(({ share, bornAt }, index) => stage.wait(bornAt, () => {
      const edge = findBladeEdge(actor, size);
      if (edge) stage.sparks.throw({ at: edge.guard.lerp(edge.tip, share), way: [(roll() - 0.5) * 0.3, -0.1, (roll() - 0.5) * 0.3], bornAt, lasts: 0.55, size: 0.022, pull: 5, limit: 99, seed: roll(), move: 0, glow: 4 }, index % 3 ? colors.body : colors.core);
    }));
  }
}

/// Язик відривається від першої цілі, рветься на вершині дуги й падає на наступну.
function leapFire(stage: EffectStage, show: EffectShow, step: TonguesStep) {
  const { roll, colors, isCalm } = show;
  const struck = show.marks.find((mark) => isWanted(mark, step.when));
  const next = struck && listNeighbours(show, struck.point)[0];
  if (!struck || !next) return;
  const apex = struck.point.clone().lerp(next, 0.5).addScaledVector(UP, LEAP_METERS);
  [[struck.point, apex], [apex, next]].forEach(([from, to], hop) => {
    const bornAt = struck.impactAt + step.at / 1000 + hop * LEAP_SECONDS;
    const flame = { width: step.size * TONGUE_GIRTH, burns: step.burns };
    stage.flames.light({ ...flame, from, to, bornAt, travel: LEAP_SECONDS, lasts: step.lasts / 1000, seed: roll() }, colors);
    if (!isCalm) shedTongues(stage, show, { ...flame, tailMs: step.lasts }, from, to, bornAt, bornAt + LEAP_SECONDS);
  });
}

function wrapInFire(stage: EffectStage, { roll, colors, isCalm }: EffectShow, step: TonguesStep, { spot, figure }: { spot: Vector3; figure: { height: number } }, bornAt: number) {
  const { from: low, to: high, girth } = FIRE_PARTS[step.on ?? "body"];
  const tall = figure.height * (high - low);
  const lasts = step.lasts / 1000;
  const from = new Vector3(spot.x, spot.y + figure.height * low, spot.z);
  const wide = Math.max(figure.height * girth, step.spread * 0.5);
  stage.flames.wrap({ from, bornAt, lasts, girth: wide, tall, reach: step.size, fullness: Math.min(1, step.amount / FULL_FIRE), seed: roll(), isCalm }, colors);
  if (isCalm) return;
  for (let index = 0; index < step.amount; index += 1) {
    const turn = roll() * Math.PI * 2;
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    const root = new Vector3(from.x + x * wide, from.y + roll() * tall, from.z + z * wide);
    stage.sparks.throw({ at: root, way: [x * roll() * 0.5, 0.8 + roll() * 1.3, z * roll() * 0.5], bornAt: bornAt + 0.15 + roll() * lasts * 0.8, lasts: 0.5 + roll() * 0.6, size: 0.01 + roll() * 0.014, pull: -0.7, limit: 99, seed: roll(), move: 0, glow: 4 }, index % 3 ? colors.body : colors.core);
  }
}

type WallLine = { shape: "line" | "ring"; from: Vector3; to: Vector3 };

function raiseFireWall(stage: EffectStage, show: EffectShow, step: TonguesStep, row: NonNullable<TonguesStep["row"]>, center: Vector3, bornAt: number) {
  const { roll, colors, isCalm, volume } = show;
  const lasts = step.lasts / 1000;
  const ownLines = volume?.shape === "wall" ? listVolumeLines(volume) : [];
  const tall = ownLines.length > 0 ? findWallHeight(volume!) : step.size;
  for (const line of ownLines.length > 0 ? ownLines : [layLine(stage, row, center)]) {
    stage.flames.raise({ ...line, bornAt, lasts, tall, depth: step.spread * 2, fullness: Math.min(1, step.amount / FULL_FIRE), seed: roll(), isCalm }, colors);
    if (!isCalm) shedEmbers(stage, show, line, tall, bornAt, lasts);
  }
}

function listVolumeLines(volume: SpellVolume): WallLine[] {
  if (volume.bend) return [{ shape: "ring", from: toMeters(volume.origin), to: toMeters(volume.origin).add(new Vector3(toMm(volume.sizeFeet) / 2000, 0, 0)) }];
  return listWallSegments(volume).map(([from, to]) => ({ shape: "line", from: toMeters(from), to: toMeters(to) }));
}

function layLine(stage: EffectStage, { shape, meters }: NonNullable<TonguesStep["row"]>, center: Vector3): WallLine {
  if (shape === "ring") return { shape, from: center, to: center.clone().setX(center.x + meters) };
  const { yaw } = stage.base.stage.rig.now;
  const along = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(meters / 2);
  return { shape, from: center.clone().sub(along), to: center.clone().add(along) };
}

function shedEmbers(stage: EffectStage, { roll, colors }: EffectShow, { shape, from, to }: WallLine, tall: number, bornAt: number, lasts: number) {
  const run = to.clone().sub(from);
  const length = run.length() * (shape === "ring" ? Math.PI * 2 : 1);
  for (let index = 0; index < Math.min(FULL_FIRE * 4, Math.round(length * EMBERS_PER_METER)); index += 1) {
    const at = shape === "ring" ? from.clone().add(run.clone().applyAxisAngle(UP, roll() * Math.PI * 2)) : from.clone().addScaledVector(run, roll());
    at.y += tall * (0.2 + roll() * 0.6);
    stage.sparks.throw({ at, way: [(roll() - 0.5) * 0.6, 0.9 + roll() * 1.6, (roll() - 0.5) * 0.6], bornAt: bornAt + 0.4 + roll() * lasts * 0.7, lasts: 0.6 + roll() * 0.8, size: 0.012 + roll() * 0.016, pull: -0.7, limit: 99, seed: roll(), move: 0, glow: 4 }, index % 3 ? colors.body : colors.core);
  }
}
