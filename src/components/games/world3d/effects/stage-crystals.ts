import { MathUtils, Vector3 } from "three";
import { BLOCKS_EFFECT } from "@/rules/world3d/solids";
import { listClusterSpots, listRunSpots } from "@/rules/world3d/spells/crystal-course";
import type { CrystalsStep } from "@/rules/world3d/spells/effect-steps";
import { findFrontTime } from "@/rules/world3d/spells/effect-timing";
import { isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";
import { findFieldReach } from "../spell-field";
import { BREAKS_AT, RIME_REACH, type Crystal } from "./effect-crystals";
import type { EffectShow, EffectStage } from "./effect-stage";
import { pickFloor } from "./stage-bodies";

const FOOT = 0.3048;
/// У light крига не заломлює сцени й на інеї губиться, тож кілька високих брил спереду гарантовані за будь-якого жереба.
const LEADING_CRYSTALS = 4;
/// Вище за це над підлогою — летить: брили з землі його не дістали б.
const AIRBORNE_METERS = 0.8;
const PIT_METERS = 0.6;
const RAY_HEIGHT = 0.4;
const BODY_CLEARANCE = 0.6;
const CLUSTER_METERS = 0.55;
const between = (roll: () => number, low: number, high: number) => low + (high - low) * roll();

type Mark = EffectShow["marks"][number];

export function growCrystals(stage: EffectStage, show: EffectShow, step: CrystalsStep) {
  if (step.course === "path") return growRun(stage, show, step);
  if (step.course) return growStack(stage, show, step, step.course);
  if (step.meters) return growAround(stage, show, step, step.meters);
  return fillVolume(stage, show, step);
}

/// Лід росте лише там, куди конус справді дістає; хвиля йде від заклинача й найвище встає на дальньому краю.
function fillVolume(stage: EffectStage, show: EffectShow, step: CrystalsStep) {
  const { volume, reach, roll, startAt, schedule } = show;
  if (!volume || !reach) return;
  const size = volume.sizeFeet * FOOT;
  const bodies = stage.base.crew.list().map(({ spot: feet }) => feet);
  let left = step.amount;
  let leaders = stage.base.quality === "light" ? LEADING_CRYSTALS : 0;
  for (let attempt = 0; attempt < step.amount * 5 && left > 0; attempt += 1) {
    const spot = pickFloor(stage, volume, roll);
    if (!spot) continue;
    const offset = spot.clone().sub(show.center);
    const far = offset.length();
    if (reach.read(offset.toArray()) < far - 0.25) continue;
    const share = far / size;
    const wait = findFrontTime(far / findFieldReach(volume)) * (step.opensMs / 1000) + roll() * 0.07;
    const bornAt = startAt + (schedule.impact + step.at) / 1000 + wait;
    const lasts = (step.lasts / 1000) * between(roll, 0.8, 1) - wait;
    const lean = offset.setY(0).normalize().multiplyScalar(0.45);
    const clearance = MathUtils.smoothstep(Math.min(...bodies.map((feet) => feet.distanceTo(spot)), 9), BODY_CLEARANCE, 1.9);
    const isLeading = leaders > 0 && far > 2 && far < 10 && clearance > 0.8;
    const grandeur = (0.6 + Math.max(roll() ** 2, isLeading ? 0.6 : 0) * 1.8) * (0.28 + 0.72 * clearance);
    const shards = grandeur > 1.3 ? 5 : grandeur > 0.6 ? 3 : 2;
    const cluster = Array.from({ length: shards }, (_, shard): Crystal => {
      const turn = (shard / shards) * Math.PI * 2 + roll();
      const spreads = shard === 0 ? 0.1 : 0.62;
      const way = new Vector3(lean.x + Math.cos(turn) * spreads, 1, lean.z + Math.sin(turn) * spreads);
      const height = step.size * grandeur * (0.6 + share * 0.9) * (shard === 0 ? 1.25 : between(roll, 0.3, 0.85));
      const at = shard === 0 ? spot : spot.clone().add(new Vector3(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(height * 0.16));
      return { at, way, bornAt: bornAt + shard * 0.035, lasts, width: 0.03 + height * between(roll, 0.14, 0.26), height, seed: roll() };
    }).filter((crystal) => isRimeInside(volume, crystal));
    if (!cluster.length) continue;
    cluster.forEach((crystal) => plantCrystal(stage, show, step, crystal));
    if (isLeading) leaders -= 1;
    left -= 1;
  }
}

/// Гроно довкола самої цілі; момент удару в цілі зони вже враховує, коли до неї дійшла хвиля.
function growAround(stage: EffectStage, show: EffectShow, step: CrystalsStep, meters: number) {
  for (const mark of show.marks) {
    if (isWanted(mark, step)) growCluster(stage, show, step, mark.point, meters, mark.impactAt + step.at / 1000);
  }
}

/// Хід по землі під снарядом, а біля цілі — гроно. Через стіну й провалля не росте, до того, хто в повітрі, не тягнеться.
function growRun(stage: EffectStage, show: EffectShow, step: CrystalsStep) {
  const [mark] = show.marks;
  if (!mark || !isWanted(mark, step)) return;
  const feet = mark.target?.feet;
  const goal = stage.findFloor(feet ?? mark.point);
  if (feet && feet.y - goal.y > AIRBORNE_METERS) return;
  growCluster(stage, show, step, goal, CLUSTER_METERS, mark.impactAt + step.at / 1000);
  const start = stage.findFloor(show.origin);
  if (!isGroundOpen(stage, start, goal)) return;
  const { roll, startAt, schedule } = show;
  const way = goal.clone().sub(start);
  const flat = Math.hypot(way.x, way.z);
  const side = new Vector3(-way.z, 0, way.x).normalize();
  const flightAt = startAt + schedule.flightAt / 1000;
  const breaksAt = mark.impactAt + step.lasts / 1000;
  const bodies = stage.base.crew.list().map(({ spot }) => spot);
  for (const spot of listRunSpots(flat, step.amount, roll)) {
    const level = start.clone().addScaledVector(way, spot.share).addScaledVector(side, spot.aside);
    const at = stage.findFloor(level);
    if (Math.abs(at.y - level.y) > PIT_METERS || bodies.some((body) => Math.hypot(body.x - at.x, body.z - at.z) < BODY_CLEARANCE)) continue;
    const bornAt = flightAt + (mark.impactAt - flightAt) * spot.share;
    for (const lean of [0, -1, 1]) {
      const height = step.size * spot.height * (lean ? between(roll, 0.35, 0.6) : between(roll, 0.85, 1.15));
      const lies = new Vector3(way.x / flat, 0, way.z / flat).multiplyScalar(0.5).addScaledVector(side, lean * 0.7).setY(1);
      plantCrystal(stage, show, step, { at: at.clone().addScaledVector(side, lean * height * 0.3), way: lies, bornAt, lasts: (breaksAt - bornAt) * between(roll, 0.85, 1), width: 0.03 + height * between(roll, 0.16, 0.24), height, seed: roll() });
    }
  }
}

function growCluster(stage: EffectStage, show: EffectShow, step: CrystalsStep, center: Vector3, meters: number, bornAt: number) {
  const { roll, origin } = show;
  const away = Math.atan2(center.z - origin.z, center.x - origin.x);
  listClusterSpots(step.amount, meters, away, roll).forEach(({ x, z, height: share }, index) => {
    const at = stage.findFloor(new Vector3(center.x + x, center.y, center.z + z));
    const height = step.size * share * between(roll, 0.85, 1.15);
    const rises = bornAt + (index ? (roll() * step.opensMs) / 1000 : 0.08);
    const crystal = { at, way: new Vector3((x / meters) * 0.4, 1, (z / meters) * 0.4), bornAt: rises, lasts: (step.lasts / 1000) * between(roll, 0.85, 1), width: 0.02 + height * between(roll, 0.16, 0.24), height, seed: roll() };
    if (!show.volume || isRimeInside(show.volume, crystal)) plantCrystal(stage, show, step, crystal);
  });
}

/// Стіна чи стовп із землі: брили навалені ярусами, верх нерівний, з нього сиплеться ґрунт.
function growStack(stage: EffectStage, show: EffectShow, step: CrystalsStep, course: "wall" | "pillar") {
  const { roll, center, origin, startAt, schedule, colors } = show;
  const rising = startAt + (schedule.impact + step.at) / 1000;
  const ends = rising + step.lasts / 1000;
  const floor = stage.findFloor(center);
  const way = center.clone().sub(origin).setY(0).normalize();
  const side = new Vector3(-way.z, 0, way.x);
  const rock = course === "wall" ? 1.05 : 0.95;
  const layer = rock * 0.4;
  const spots = course === "wall" ? listWallColumns(step.meters ?? 4, rock * 0.46) : listPillarColumns(step.meters ?? 0.4);
  for (const [along, across] of spots) {
    const base = floor.clone().addScaledVector(side, along).addScaledVector(way, across);
    const layers = Math.max(1, Math.round((step.size / layer - 1) * between(roll, 0.72, 1.12)));
    for (let level = 0; level < layers; level += 1) {
      const at = base.clone().add(new Vector3(between(roll, -0.12, 0.12), level * layer, between(roll, -0.12, 0.12)));
      const bornAt = rising + (level / layers) * (step.opensMs / 1000) + roll() * 0.12;
      const height = rock * between(roll, 0.82, 1.18) * (level === layers - 1 ? 0.8 : 1);
      plantCrystal(stage, show, step, { at, way: new Vector3(0, 1, 0), bornAt, lasts: ends - bornAt, width: height * 0.2, height, seed: roll(), drop: [0, -0.8, 0, 0.6] });
    }
    for (let grain = 0; grain < 7; grain += 1) {
      const from = base.clone().add(new Vector3(between(roll, -0.3, 0.3), layers * layer * between(roll, 0.6, 1.1), between(roll, -0.3, 0.3)));
      stage.sparks.throw({ at: from, way: [between(roll, -0.4, 0.4), between(roll, -0.2, 0.5), between(roll, -0.4, 0.4)], bornAt: between(roll, rising + 0.3, ends - 1.2), lasts: between(roll, 0.7, 1.1), size: between(roll, 0.04, 0.09), pull: 7, limit: 99, seed: roll(), move: 0, glow: 1, chip: "grain" }, colors.dark);
    }
    const foot = base.clone().addScaledVector(way, (roll() < 0.5 ? -1 : 1) * between(roll, 0.45, 0.8));
    plantCrystal(stage, show, step, { at: stage.findFloor(foot), way: new Vector3(0, 1, 0), bornAt: rising + roll() * 0.3, lasts: ends - rising - 0.3, width: 0.07, height: between(roll, 0.25, 0.5), seed: roll() });
  }
}

const listWallColumns = (length: number, spacing: number) => {
  const gaps = Math.round(length / spacing);
  return Array.from({ length: gaps + 1 }, (_, index): [number, number] => [(index / gaps - 0.5) * length, 0]);
};

const listPillarColumns = (radius: number) => [0, 1, 2].map((index): [number, number] => [Math.cos(index * 2.1) * radius, Math.sin(index * 2.1) * radius]);

const isWanted = ({ target }: Mark, { when }: CrystalsStep) => !when || (when === "miss") === (target?.outcome === "miss");

function isGroundOpen(stage: EffectStage, start: Vector3, goal: Vector3): boolean {
  const toRay = ({ x, y, z }: Vector3): [number, number, number] => [x * 1000, (y + RAY_HEIGHT) * 1000, z * 1000];
  return stage.base.stage.space.isRayClear(toRay(start), toRay(goal), BLOCKS_EFFECT);
}

function plantCrystal(stage: EffectStage, show: EffectShow, step: CrystalsStep, crystal: Crystal) {
  const breaks = Boolean(step.breaks) && !show.isCalm;
  stage.crystals.grow({ ...crystal, matter: step.matter, breaks });
  if (breaks) shatterCrystal(stage, show, step, crystal);
}

/// Скалки кидаються одразу, але народжуються в мить, коли брила ламається: рух і строк рахує відеокарта.
function shatterCrystal(stage: EffectStage, { roll, colors }: EffectShow, step: CrystalsStep, { at, way, bornAt, lasts, width, height }: Crystal) {
  if (stage.base.quality === "light" && roll() < 0.6) return;
  const pieces = height > 0.6 ? 4 : height > 0.25 ? 2 : 1;
  const along = way.clone().normalize();
  const isRock = step.matter === "stone" || step.matter === "molten";
  for (let index = 0; index < pieces; index += 1) {
    const [turn, speed] = [roll() * Math.PI * 2, between(roll, 0.8, 2.6)];
    const from = at.clone().addScaledVector(along, height * ((index + 0.5) / pieces) * 0.9);
    stage.sparks.throw({ at: from, way: [Math.cos(turn) * speed, between(roll, 0.8, 2.8), Math.sin(turn) * speed], bornAt: bornAt + lasts * BREAKS_AT - 0.06, lasts: between(roll, 0.55, 0.95), size: 0.03 + width * 0.6, pull: 12, limit: 99, seed: roll(), move: 0, glow: 1, chip: isRock ? "grain" : "shard" }, !isRock ? colors.body : step.matter === "molten" && index % 2 ? colors.edge : colors.dark);
  }
}

/// Паморозь довкола кристала — теж слід закляття, тож за межу зони не заходить.
function isRimeInside(volume: SpellVolume, { at, width }: Crystal) {
  return Array.from({ length: 8 }, (_, index) => (index / 8) * Math.PI * 2)
    .every((turn) => isPointInVolume(volume, [at.x + Math.cos(turn) * width * RIME_REACH, at.y, at.z + Math.sin(turn) * width * RIME_REACH].map((meters) => meters * 1000) as [number, number, number]));
}
