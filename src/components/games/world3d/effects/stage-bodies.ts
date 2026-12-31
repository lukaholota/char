import { type Color, Vector3 } from "three";
import type { BeamStep, FacetStep, SeamStep, SpiritsStep, SyllablesStep, VeilStep, VortexStep, WeaveStep } from "@/rules/world3d/spells/effect-steps";
import { listWallSegments } from "@/rules/world3d/wall-volume";
import { findDirection, isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";
import { findZoneBound } from "../spell-field";
import type { EffectShow, EffectStage } from "./effect-stage";
import type { Ribbon } from "./effect-ribbons";
import { BREATH_CELL, EVEN_CELL, FOREIGN_CELL, SPOKEN_CELLS } from "./effect-words";
import { listSpots, isWanted, listNeighbours } from "./stage-spots";
import { drawVoid, lashVine } from "./stage-lashes";
import { SpiritRiders } from "./spirit-riders";
import { VeilFigure } from "./veil-figure";

const FOOT = 0.3048;
/// Коло аури, поки зони ще немає: пів ходи навколо заклинача (15 футів).
export const OPEN_AURA_METERS = 15 * FOOT;
const UP = new Vector3(0, 1, 0);
const LINE_PIECE_METERS = 7;
const BODY_DEPTH = 0.27;
const between = (roll: () => number, low: number, high: number) => low + (high - low) * roll();

/// Напрям «праворуч» і «вгору» впоперек погляду від from до to.
export function findFrame(from: Vector3, to: Vector3) {
  const way = to.clone().sub(from);
  if (way.lengthSq() < 0.01) way.set(0, 0, 1);
  way.normalize();
  const side = new Vector3().crossVectors(Math.abs(way.y) > 0.95 ? new Vector3(1, 0, 0) : UP, way).normalize();
  return { way, side, up: new Vector3().crossVectors(way, side) };
}

export function strikeBeam(stage: EffectStage, show: EffectShow, step: BeamStep) {
  const bornAt = show.startAt + (step.from === "impact" ? show.schedule.impact : 0) / 1000 + step.at / 1000;
  if (step.along === "links") return earthBolt(stage, show, step, bornAt);
  if (step.along === "targets" || !show.volume) return show.marks.filter((mark) => isWanted(mark, step.when)).forEach(({ point }) => weaveBeam(stage, show, step, point, bornAt));
  const { roll, volume } = show;
  const way = new Vector3(...findDirection(volume.yaw, volume.pitch));
  const reach = Math.min(show.reach?.read(way.toArray()) ?? Infinity, volume.sizeFeet * FOOT);
  const spread = ((volume.widthFeet ?? 5) * FOOT) / 2;
  const { side, up } = findFrame(show.center, show.center.clone().add(way));
  const nodes = listNodes(show, way, reach, spread, side, up);
  const drawBolt = (from: Vector3, to: Vector3, look: Partial<Ribbon>) => {
    const [near, far] = [from.clone().lerp(to, 1 / 3), from.clone().lerp(to, 2 / 3)];
    stage.ribbons.draw({ mode: "bolt", points: [from, near, far, to], bornAt, travel: 0, lasts: step.lasts / 1000, seed: roll(), width: step.width, jag: spread * 0.42, dark: 0, glow: 5, ...look }, show.colors.core, show.colors.body);
  };
  const findThickness = (index: number) => (1 - 0.65 * (index / (nodes.length - 1))) * (index === 0 || index === nodes.length - 1 ? 1 : -1);
  nodes.slice(1).forEach((node, index) => {
    const ends = [findThickness(index), findThickness(index + 1)] as const;
    drawBolt(nodes[index], node, { ends });
    drawBolt(nodes[index], node, { ends, width: step.width * 0.4, jag: spread * 0.8, glow: 3, lasts: step.lasts / 1600 });
  });
  for (let index = 0; index < step.branches; index += 1) {
    const root = show.center.clone().addScaledVector(way, reach * between(roll, 0.06, 0.9));
    const turn = roll() * Math.PI * 2;
    const tip = root.clone().addScaledVector(way, between(roll, 0.6, 1.9)).addScaledVector(side, Math.cos(turn) * spread).addScaledVector(up, Math.sin(turn) * spread * 0.9);
    drawBolt(root, tip, { width: step.width * 0.28, jag: 0.16, glow: 3.4, lasts: (step.lasts / 1000) * between(roll, 0.25, 0.6) });
  }
}

/// Розряд зривається з долоні, хитається в межах ширини лінії й закінчується точно на ній.
function listNodes({ center, from, roll }: EffectShow, way: Vector3, reach: number, spread: number, side: Vector3, up: Vector3): Vector3[] {
  const pieces = Math.max(1, Math.round(reach / LINE_PIECE_METERS));
  return Array.from({ length: pieces + 1 }, (_, index) => {
    if (index === 0) return from.clone();
    const sway = index === pieces ? 0 : spread * 0.45;
    return center.clone().addScaledVector(way, (reach * index) / pieces).addScaledVector(side, between(roll, -sway, sway)).addScaledVector(up, between(roll, -sway, sway) * 0.6);
  });
}

function weaveBeam(stage: EffectStage, show: EffectShow, step: BeamStep, to: Vector3, bornAt: number) {
  const { ribbons } = stage;
  const { from, colors, roll } = show;
  const { side, up } = findFrame(from, to);
  if (step.path === "vine") return lashVine(stage, show, step, to, bornAt, side);
  if (step.path === "void") return drawVoid(stage, show, step, to, bornAt, side, up);
  const place = (share: number, lift: number) => from.clone().lerp(to, share).addScaledVector(side, lift * 0.5).addScaledVector(up, Math.abs(lift));
  if (step.path === "jagged") return strikeAcross(ribbons, colors, step, bornAt, roll, place);
  for (const lift of [0.18, -0.14]) {
    ribbons.draw({ mode: "bolt", points: [from, place(0.33, lift), place(0.66, -lift), to], bornAt, travel: 0.12, lasts: step.lasts / 1000, seed: roll(), width: step.width, jag: 0.035, dark: 0, glow: 3.2 }, colors.core, colors.body);
  }
}

/// Розряд до цілі: товстий хід, тонкий двійник і гілки, що гаснуть у повітрі.
function strikeAcross(ribbons: EffectStage["ribbons"], colors: EffectShow["colors"], step: BeamStep, bornAt: number, roll: () => number, place: (share: number, lift: number) => Vector3) {
  const draw = (points: Ribbon["points"], width: number, jag: number, lasts: number) => ribbons.draw({ mode: "bolt", points, bornAt, travel: 0, lasts: lasts / 1000, seed: roll(), width, jag, dark: 0, glow: 5 }, colors.core, colors.body);
  const path = [place(0, 0), place(0.33, between(roll, -0.2, 0.2)), place(0.66, between(roll, -0.2, 0.2)), place(1, 0)] as const;
  draw([...path], step.width, 0.2, step.lasts);
  draw([...path], step.width * 0.4, 0.42, step.lasts * 0.7);
  for (let index = 0; index < step.branches; index += 1) {
    const root = place(between(roll, 0.15, 0.85), 0);
    const tip = root.clone().add(new Vector3(between(roll, -1, 1), between(roll, -0.4, 0.8), between(roll, -1, 1)));
    draw([root, root.clone().lerp(tip, 1 / 3), root.clone().lerp(tip, 2 / 3), tip], step.width * 0.3, 0.14, step.lasts * 0.5);
  }
}

/// Розряд іде крізь першу ціль у землю й перескакує на сусідів, а від них теж у землю.
function earthBolt(stage: EffectStage, show: EffectShow, step: BeamStep, bornAt: number) {
  const struck = show.marks.find((mark) => isWanted(mark, step.when));
  if (!struck) return;
  const arc = (from: Vector3, to: Vector3) => {
    const { side, up } = findFrame(from, to);
    strikeAcross(stage.ribbons, show.colors, step, bornAt, show.roll, (share, lift) => from.clone().lerp(to, share).addScaledVector(side, lift).addScaledVector(up, lift * 0.5));
  };
  arc(struck.point, stage.findFloor(struck.point));
  listNeighbours(show, struck.point).slice(0, 2).forEach((point) => { arc(struck.point, point); arc(point, stage.findFloor(point)); });
}

/// Випадкове місце на підлозі всередині зони; null — ця спроба за її межею.
export function pickFloor({ base }: Pick<EffectStage, "base">, volume: SpellVolume, roll: () => number): Vector3 | null {
  const [x, z] = volume.shape === "cone" ? pickInCone(volume, roll) : volume.shape === "wall" ? pickAlongWall(volume, roll) : pickAround(volume, roll);
  const floors = base.stage.space.listSurfaces(x, z).map(({ y }) => y).filter((y) => isPointInVolume(volume, [x, y, z]));
  return floors.length ? new Vector3(x, floors[Math.floor(roll() * floors.length)], z).divideScalar(1000) : null;
}

function pickInCone({ origin, yaw, sizeFeet }: SpellVolume, roll: () => number) {
  const [ax, , az] = findDirection(yaw, 0);
  const along = sizeFeet * FOOT * (0.08 + 0.9 * roll() ** 0.8);
  const across = (roll() - 0.5) * along;
  return [origin[0] + (ax * along + az * across) * 1000, origin[2] + (az * along - ax * across) * 1000];
}

function pickAlongWall(volume: SpellVolume, roll: () => number) {
  const segments = listWallSegments(volume);
  const [from, to] = segments[Math.floor(roll() * segments.length)] ?? [volume.origin, volume.origin];
  const [share, off] = [roll(), (roll() - 0.5) * (volume.widthFeet ?? 1) * FOOT * 1000];
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const length = Math.hypot(dx, dz) || 1;
  return [from[0] + dx * share + (dz / length) * off, from[2] + dz * share - (dx / length) * off];
}

function pickAround(volume: SpellVolume, roll: () => number) {
  const { center, radius } = findZoneBound(volume);
  return [(center.x + between(roll, -radius, radius)) * 1000, (center.z + between(roll, -radius, radius)) * 1000];
}

const VORTEX_STRIPS = 6;
export function turnVortex(stage: EffectStage, show: EffectShow, step: VortexStep) {
  const { roll, colors } = show;
  for (const { at, when } of listSpots(show, step)) for (let index = 0; index < VORTEX_STRIPS; index += 1) {
    const feet = stage.findFloor(at);
    const [center, height] = [feet.clone().setY(feet.y + 0.03), 1.95];
    const shape = new Vector3(between(roll, 0.5, 0.92), height * between(roll, 0.8, 1.05), step.turn * between(roll, 0.9, 1.5));
    stage.ribbons.draw({ mode: "helix", points: [center, center, center, shape], bornAt: when + index * 0.03, travel: 0.1, lasts: step.lasts / 1000 - index * 0.02, seed: (index + roll() * 0.5) / VORTEX_STRIPS, width: between(roll, 0.03, 0.075), jag: 0, dark: 0, glow: 1.5, cutAt: step.turn > 0 ? 1 : 0 }, colors.core, colors.body);
  }
}

/// Без удару кокон лише стоїть: хвилі від влучання немає.
export function raiseFacet(stage: EffectStage, { origin, towards, marks, startAt, schedule, colors, roll }: EffectShow, step: FacetStep) {
  const isStruck = marks.some(({ target }) => target?.outcome);
  const actor = stage.findActor(origin);
  const [feet, head] = [actor ? actor.spot.y : stage.findFloor(origin).y, stage.findHead(origin).y];
  const half = (head - feet) * 0.62;
  const body = step.isWhole ? { at: origin.clone().setY(feet + half * 0.9), tall: half / step.size } : { at: origin.clone().setY(origin.y - 0.12) };
  stage.ward.raise({ ...body, towards, bornAt: startAt + step.at / 1000, lasts: step.lasts / 1000, size: step.size, hitAfter: isStruck ? schedule.impact / 1000 : 99, seed: roll() }, colors.core, colors.edge);
}

/// corners 0 — коло; два трикутники складають зірку чужих чарів.
const WEAVE_LINES = [
  { radius: 0.66, corners: 0, turn: 1, seed: 0, tilt: 0, width: 0.052 }, { radius: 0.62, corners: 3, turn: 1, seed: 0, tilt: 0, width: 0.036 },
  { radius: 0.62, corners: 3, turn: 1, seed: 0.5, tilt: 0, width: 0.036 }, { radius: 0.27, corners: 0, turn: -1, seed: 0.2, tilt: 0.5, width: 0.045 },
];
/// Розріз розводить половини плетива в різні боки; невдача чи закляття без цілі лишає його цілим.
export function weaveRings({ ribbons }: EffectStage, { marks, from, startAt, colors, isCalm }: EffectShow, step: WeaveStep) {
  for (const { target, point, impactAt } of marks) {
    const { way, side, up } = findFrame(from, point);
    const center = point.clone().addScaledVector(way, -0.42);
    const isCut = Boolean(target?.outcome) && target?.outcome !== "miss";
    const spin = isCalm ? 0 : 1;
    WEAVE_LINES.forEach(({ radius, corners, turn, seed, tilt, width }) => {
      const right = side.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(way, Math.sin(tilt));
      ribbons.draw({ mode: "ring", points: [center, right, up, new Vector3(radius, turn * spin, corners)], bornAt: startAt + step.at / 1000, travel: 0.16, lasts: step.lasts / 1000, seed, width, jag: isCut ? 1 : 0, dark: 0, glow: 2.6, cutAt: impactAt - startAt - step.at / 1000 }, colors.core, corners ? colors.edge : colors.body);
    });
  }
}

/// Шов світла на грудях із того боку, звідки лягає долоня.
export function sewSeam({ ribbons }: EffectStage, { marks, origin, colors, roll }: EffectShow, step: SeamStep) {
  for (const { point, target, impactAt } of marks) {
    const { side } = findFrame(origin.clone().setY(point.y), point);
    const way = findFrame(origin.clone().setY(point.y), point).way.multiplyScalar(-1);
    const scale = (target?.height ?? 1.75) / 1.75;
    const place = (across: number, rise: number, depth: number) => point.clone().addScaledVector(side, across * scale).addScaledVector(way, depth * scale).setY(point.y + rise * scale);
    ribbons.draw({ mode: "seam", points: [place(-0.16, 0.2, BODY_DEPTH - 0.03), place(-0.07, 0.09, BODY_DEPTH + 0.02), place(0.05, -0.06, BODY_DEPTH + 0.02), place(0.15, -0.19, BODY_DEPTH - 0.02)], bornAt: impactAt + step.at / 1000, travel: 0.35, lasts: step.lasts / 1000, seed: roll(), width: 0.12, jag: 0.055, dark: 0, glow: 5 }, colors.core, colors.body);
  }
}

/// Духи й межа зони йдуть за заклиначем; досяжність за стінами міряється знову, коли він спинився.
export function raiseSpirits(stage: EffectStage, show: EffectShow, step: SpiritsStep) {
  const { roll, colors, startAt, schedule, isCalm } = show;
  const radius = show.volume ? show.volume.sizeFeet * FOOT : OPEN_AURA_METERS;
  const feet = stage.findFloor(show.origin);
  const bornAt = startAt + (schedule.impact + step.at) / 1000;
  const lasts = step.lasts / 1000;
  const riders = new SpiritRiders(stage.spirits, { feet, radius, count: step.count, bornAt, staggers: isCalm ? 0 : 0.07, lasts, roll, core: colors.core, edge: colors.edge, isStill: isCalm, isFell: step.isFell });
  const { reach } = show;
  if (reach) stage.follow({ until: bornAt + lasts, step: (now) => riders.keepClear(reach, now) });
  const actor = stage.findActor(show.origin);
  if (!actor) return;
  const last = actor.spot.clone();
  const lift = show.center.y - last.y;
  let isMoving = false;
  stage.follow({ until: bornAt + lasts, step: () => {
    const hasMoved = last.distanceToSquared(actor.spot) > 0.0004;
    if (!hasMoved && !isMoving) return;
    isMoving = hasMoved;
    last.copy(actor.spot);
    riders.moveTo(last);
    if (show.volume) stage.moveAura(show, show.volume, last.clone().setY(last.y + lift), isMoving);
  } });
}

/// Склади йдуть один за одним, тож над головою їх водночас два-три, а не купа.
const SYLLABLE_GAP = 0.2;
const MOST_SYLLABLES = 5;
/// Перші склади зриваються з уст, решта ламається довкола голови жертви.
export function breakSyllables(stage: EffectStage, show: EffectShow, step: SyllablesStep) {
  if (step.course === "breath") return drawBreathIn(stage, show, step);
  if (step.course === "read") return drawReadWriting(stage, show, step);
  if (step.course === "retold") return drawRetold(stage, show, step);
  const { roll, colors, startAt, schedule, isCalm } = show;
  const mouth = stage.findHead(show.origin);
  const heads = show.marks.filter(({ target }) => !target || target.feet.distanceTo(show.origin) > target.height).map(({ point, target }) => ({ at: target ? target.feet.clone().setY(target.feet.y + target.height * 0.92) : point, isHit: target?.outcome !== "miss" }));
  const { way, side } = findFrame(mouth, heads[0]?.at ?? mouth.clone().add(show.towards));
  const first = Math.floor(roll() * 8);
  const count = Math.min(step.count, MOST_SYLLABLES);
  const say = (at: Vector3, index: number, delay: number, isBroken: boolean, share = 1) => {
    const drift: [number, number, number] = isCalm ? [0, 0, 0] : [way.x * 1.1 + between(roll, -0.4, 0.4), between(roll, 0.1, 0.6), way.z * 1.1 + between(roll, -0.4, 0.4)];
    stage.words.say({ at, way: drift, bornAt: startAt + delay, lasts: (step.lasts / 1000) * share * between(roll, 0.75, 1), size: between(roll, 0.48, 0.62), tilt: between(roll, 0.12, 0.4) * (index % 2 ? -1 : 1), syllable: (first + index * 3) % SPOKEN_CELLS, breaksAt: isBroken ? 0.3 : 1 }, colors.core, colors.body);
  };
  for (let index = 0; index < 3; index += 1) say(mouth.clone().addScaledVector(way, 0.35 + index * 0.4).addScaledVector(side, (index - 1) * 0.12).setY(mouth.y + 0.05 + (index % 2) * 0.26), index, step.at / 1000 + index * 0.09, false);
  heads.forEach(({ at, isHit }) => {
    for (let index = 3; index < count + 3; index += 1) {
      const turn = (((index - 3) * 2 + roll() * 0.3) / count) * Math.PI * 2;
      say(at.clone().add(new Vector3(Math.cos(turn) * 0.85, 0.14 + (index % 2 ? 0.5 : -0.2), Math.sin(turn) * 0.85)), index, schedule.impact / 1000 + (index - 3) * SYLLABLE_GAP, isHit, 0.6);
    }
  });
}

/// Час біжить назад: видихнуте вертається від слухачів у рот заклинача. 3.5 — дільник шляху клаптя в шейдері.
function drawBreathIn(stage: EffectStage, show: EffectShow, step: SyllablesStep) {
  const { roll, colors, startAt, towards, isCalm } = show;
  const mouth = stage.findHead(show.origin);
  const heard = show.findNearby();
  const sources = heard.length ? heard : [mouth.clone().addScaledVector(towards, 1.6)];
  for (let index = 0; index < step.count; index += 1) {
    const at = mouth.clone().lerp(sources[index % sources.length], between(roll, 0.3, 0.9));
    at.y += between(roll, -0.15, 0.3);
    const way = mouth.clone().sub(at).multiplyScalar(isCalm ? 0 : 3.5);
    stage.words.say({ at, way: [way.x, way.y, way.z], bornAt: startAt + step.at / 1000 + (index / step.count) * (step.lasts / 1500), lasts: (step.lasts / 2600) * between(roll, 0.8, 1), size: between(roll, 0.18, 0.3), tilt: between(roll, -1, 1), syllable: BREATH_CELL, breaksAt: 1 }, colors.core, colors.body);
  }
}

type Writing = { from: Vector3; to: Vector3; after: number; lasts: number; size: number; tilt: number; cell: number; ink: [Color, Color] };

/// Рядки письма летять з місця в місце: 3.5 — дільник шляху клаптя в шейдері.
function carryWriting(stage: EffectStage, { startAt, isCalm }: EffectShow, { from, to, after, lasts, size, tilt, cell, ink: [core, edge] }: Writing) {
  const way = to.clone().sub(from).multiplyScalar(isCalm ? 0 : 3.5);
  stage.words.say({ at: isCalm ? to : from, way: [way.x, way.y, way.z], bornAt: startAt + after, lasts, size, tilt, syllable: cell, breaksAt: 1 }, core, edge);
}

/// Чужі рядки летять від мовця до очей і лягають перед заклиначем рівним письмом.
function drawReadWriting(stage: EffectStage, show: EffectShow, step: SyllablesStep) {
  const { roll, colors, towards } = show;
  const eyes = stage.findHead(show.origin).addScaledVector(towards, 0.3);
  const speaker = show.findNearby()[0];
  const mouth = speaker ? stage.findHead(speaker) : eyes.clone().addScaledVector(towards, 1.6);
  const [start, lasts] = [step.at / 1000, step.lasts / 1000];
  const scatter = (reach: number) => new Vector3(between(roll, -reach, reach), between(roll, -reach, reach), between(roll, -reach, reach));
  for (let index = 0; index < step.count; index += 1) {
    carryWriting(stage, show, { from: mouth.clone().add(scatter(0.1)).setY(mouth.y + (index % 3 - 1) * 0.24), to: eyes.clone().add(scatter(0.08)), after: start + (index / step.count) * lasts * 0.45, lasts: lasts * 0.4, size: between(roll, 0.38, 0.48), tilt: between(roll, -0.35, 0.35), cell: FOREIGN_CELL, ink: [colors.body, colors.dark] });
  }
  for (let line = 0; line < 3; line += 1) {
    const at = eyes.clone().setY(eyes.y + 0.3 - line * 0.3);
    carryWriting(stage, show, { from: at, to: at.clone().addScaledVector(towards, -0.08), after: start + lasts * (0.45 + line * 0.07), lasts: lasts * 0.55, size: 0.56, tilt: 0, cell: EVEN_CELL, ink: [colors.core, colors.body] });
  }
}

/// Слова йдуть до вуха, відмотуються назад у рот, і слухач чує вже інші.
function drawRetold(stage: EffectStage, show: EffectShow, step: SyllablesStep) {
  const { colors, towards } = show;
  const mouth = stage.findHead(show.origin).addScaledVector(towards, 0.18);
  const heard = show.findNearby().slice(0, 2);
  const ears = heard.length ? heard.map((spot) => stage.findHead(spot)) : [mouth.clone().addScaledVector(towards, 1.6)];
  const [start, lasts] = [step.at / 1000, step.lasts / 1000];
  const said: [Color, Color] = [colors.body, colors.dark];
  for (const ear of ears) {
    for (let index = 0; index < 3; index += 1) {
      const near = ear.clone().lerp(mouth, 0.1 + index * 0.09).setY(ear.y + (index - 1) * 0.28);
      const lean = (index - 1) * 0.3;
      carryWriting(stage, show, { from: mouth, to: near, after: start + index * 0.09, lasts: lasts * 0.3, size: 0.46, tilt: lean, cell: FOREIGN_CELL, ink: said });
      carryWriting(stage, show, { from: near, to: mouth, after: start + lasts * 0.34 + index * 0.07, lasts: lasts * 0.22, size: 0.36, tilt: -lean, cell: FOREIGN_CELL, ink: said });
      carryWriting(stage, show, { from: mouth, to: near, after: start + lasts * 0.56 + index * 0.1, lasts: lasts * 0.44, size: 0.56, tilt: 0, cell: EVEN_CELL, ink: [colors.core, colors.body] });
    }
  }
}

const VEIL_RISES = 0.42;
/// Частки життя, за які жар чи іній розходиться тілом і сходить.
const COAT_SPREADS = 0.3;
const COAT_FADES = 0.3;
/// Тремтіння повітря над розпеченим: потребує кольору кадру, тож лише на високому профілі.
function shakeAir(stage: EffectStage, { colors, isCalm }: EffectShow, actor: { spot: Vector3; figure: { height: number } }, bornAt: number, lasts: number) {
  const { ribbons, depth } = stage;
  if (!depth.hasColor || isCalm) return;
  const place = () => actor.spot.clone().setY(actor.spot.y + actor.figure.height * 0.72);
  const at = place();
  const index = ribbons.draw({ mode: "haze", points: [at, at, at, at], bornAt, travel: 0, lasts, seed: 0, width: actor.figure.height * 1.25, jag: 0, dark: 0, glow: 1 }, colors.core, colors.body);
  stage.follow({ until: bornAt + lasts, step: () => ribbons.move(index, "iA", ...place().toArray()) });
}
export function dropVeil(stage: EffectStage, show: EffectShow, step: VeilStep) {
  const lasts = step.lasts / 1000;
  for (const { target, impactAt } of show.marks) {
    const actor = target && stage.base.crew.find(target.key);
    if (!actor || (step.when === "hit" && target?.outcome === "miss")) continue;
    const bornAt = impactAt + step.at / 1000;
    if (step.coat === "hot") shakeAir(stage, show, actor, bornAt, lasts);
    let veil: VeilFigure | null = null;
    stage.follow({
      until: bornAt + lasts,
      step: (now) => {
        const life = (now - bornAt) / lasts;
        if (life < 0) return;
        veil ??= new VeilFigure(actor.figure.root, actor.spot.y, actor.figure.height, show.palette, step.coat);
        if (step.coat) return veil.wear(Math.min(1, life / COAT_SPREADS), Math.min(1, (1 - life) / COAT_FADES) * (show.isCalm ? 1 : 0.88 + 0.12 * Math.sin((now - bornAt) * 5)));
        const back = Math.max(0, (life - 0.88) / 0.12);
        veil.show(back > 0 ? 1.75 - back : Math.min(1.75, life < VEIL_RISES ? life / VEIL_RISES : 1 + (life - VEIL_RISES) * 3), 1);
      },
      stop: () => veil?.dispose(),
    });
  }
}
