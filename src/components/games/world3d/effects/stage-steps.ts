import { Vector3, Vector4 } from "three";
import type { CloudStep, EffectStep, EffectStepKind, FlashStep, FlightStep, GatherStep, SparksStep, WashStep } from "@/rules/world3d/spells/effect-steps";
import { findDirection, type SpellVolume } from "@/rules/world3d/volumes";
import { findFieldReach } from "../spell-field";
import type { EffectShow, EffectStage } from "./effect-stage";
import { breakSyllables, dropVeil, growCrystals, raiseFacet, raiseSpirits, sewSeam, strikeBeam, turnVortex, weaveRings, OPEN_AURA_METERS } from "./stage-bodies";
import { drawCircles, growStrands } from "./stage-circles";
import { listSpots } from "./stage-spots";
import { drawSlash } from "./stage-strikes";

type StepOf<Kind extends EffectStepKind> = Extract<EffectStep, { kind: Kind }>;
type Builders = { [Kind in EffectStepKind]: (stage: EffectStage, show: EffectShow, step: StepOf<Kind>) => void };

const BUILDERS: Builders = {
  gather: gatherPower, flight: launchFlight, cloud: openCloud, sparks: scatterSparks, wash: washSurfaces, flash: lightFlash,
  beam: strikeBeam, crystals: growCrystals, vortex: turnVortex, facet: raiseFacet, weave: weaveRings, seam: sewSeam, slash: drawSlash, spirits: raiseSpirits, syllables: breakSyllables, veil: dropVeil, circles: drawCircles, strands: growStrands,
};

export function stageStep<Kind extends EffectStepKind>(stage: EffectStage, show: EffectShow, step: StepOf<Kind>) {
  (BUILDERS[step.kind] as ((stage: EffectStage, show: EffectShow, step: StepOf<Kind>) => void))(stage, show, step);
}

const CURVE_POINTS = ["iA", "iB", "iC", "iD"] as const;
/// Рука ще йде вгору, тож сяйво тримається долоні, а не місця, де вона була.
function gatherPower(stage: EffectStage, { from, findPalm, startAt, colors, roll }: EffectShow, step: GatherStep) {
  const { sparks, ribbons } = stage;
  const lasts = step.lasts / 1000;
  const bornAt = startAt + step.at / 1000;
  const orb = ribbons.draw({ mode: "orb", points: [from, from, from, from], bornAt, travel: 0, lasts, seed: roll(), width: step.size, jag: 0, dark: 0, glow: 2.4 }, colors.core, colors.body);
  stage.follow({ until: bornAt + lasts, step: () => { const { x, y, z } = findPalm(); CURVE_POINTS.forEach((point) => ribbons.move(orb, point, x, y, z)); } });
  for (let index = 0; index < step.motes; index += 1) {
    const reach = step.size * (2.2 + roll() * 3.4);
    const way = listBall(roll);
    sparks.throw({ at: from, way: [way[0] * reach, way[1] * reach, way[2] * reach], bornAt: startAt + roll() * lasts * 0.35, lasts: lasts * (0.6 + roll() * 0.4), size: 0.012 + roll() * 0.012, pull: step.swirl * 2.5, limit: 99, seed: roll(), move: 2, glow: 5 }, colors.body);
  }
}

function launchFlight({ ribbons }: EffectStage, { from, startAt, marks, center, schedule, volume, colors, roll }: EffectShow, step: FlightStep) {
  const ends = volume ? [{ point: center, impactAt: startAt + schedule.impact / 1000 }] : marks;
  ends.forEach(({ point, impactAt }, index) => {
    const bornAt = startAt + (schedule.flightAt + step.at + index * step.gapMs) / 1000;
    ribbons.draw({
      mode: "trail", points: bendPath(from, point, step.path, roll), bornAt, travel: impactAt - bornAt, lasts: step.tailMs / 1000, seed: roll(),
      width: step.width, jag: step.path === "wander" ? 0.12 : 0, dark: step.head === "void" ? 0.95 : 0, glow: 3.4, isHeadless: step.head === "shaft",
    }, colors.core, colors.body);
  });
}

function bendPath(from: Vector3, to: Vector3, path: FlightStep["path"], roll: () => number): [Vector3, Vector3, Vector3, Vector3] {
  const way = to.clone().sub(from);
  const reach = way.length();
  const side = new Vector3(-way.z, 0, way.x).normalize();
  const bend = path === "wander" ? { side: (roll() - 0.5) * 1.5, rise: 0.1 + roll() * 0.4 } : { side: 0, rise: path === "arc" ? 0.07 : 0 };
  const place = (share: number, power: number) => from.clone().addScaledVector(way, share).addScaledVector(side, bend.side * reach * 0.34 * power).setY(from.y + way.y * share + bend.rise * reach * 0.5 * power);
  return [from, place(0.3, 1), place(0.7, path === "wander" ? 0.7 : 1), to];
}

/// Вершина зони — у грудях, а полумʼя має зриватися з долоні: де вона вздовж осі (w) й на скільки збоку від неї.
const HAND_LIMIT = 1.1;
function findHold({ from, center }: EffectShow, volume: SpellVolume) {
  const axis = new Vector3(...findDirection(volume.yaw, volume.pitch));
  const reach = from.clone().sub(center);
  const along = reach.dot(axis);
  const aside = reach.addScaledVector(axis, -along).clampLength(0, HAND_LIMIT);
  return new Vector4(aside.x, aside.y, aside.z, Math.min(HAND_LIMIT, Math.max(0, along)));
}

/// Рука ще випростується, коли полумʼя вже зірвалося: воно йде за долонею, а коли рука опускається — лишається, де було.
function gripPalm(stage: EffectStage, show: EffectShow, volume: SpellVolume) {
  const hold = findHold(show, volume);
  const reach = stage.findReach(show);
  stage.follow({ until: show.startAt + show.schedule.end / 1000, step: () => {
    const next = findHold({ ...show, from: show.findPalm() }, volume);
    if (next.w >= hold.w) stage.clouds.grip(reach, hold.copy(next));
  } });
  return hold;
}

function openCloud(stage: EffectStage, show: EffectShow, step: CloudStep) {
  const volume = step.meters === null ? show.volume : null;
  const isColumn = step.look === "mist" && step.meters !== null && step.place !== "targets";
  const hold = volume && isFromApex(volume) ? gripPalm(stage, show, volume) : null;
  for (const { at: spot, when } of listSpots(show, step)) {
    const floor = isColumn ? stage.findFloor(spot) : null;
    const at = floor ? floor.setY(floor.y + step.meters! * 0.62) : spot;
    stage.clouds.show({ look: step.look, at, volume, meters: step.meters ?? 2, reach: volume ? stage.findReach(show) : stage.flash.openReach, hold, palette: show.palette, bornAt: when, lasts: step.lasts / 1000, opens: step.opensMs / 1000, swirl: step.swirl, strength: step.strength, seed: show.roll() });
  }
}

const LIES_ON_FLOOR: readonly WashStep["look"][] = ["light", "roots", "slick"];
function washSurfaces(stage: EffectStage, show: EffectShow, step: WashStep) {
  const volume = step.meters === null ? show.volume : null;
  for (const { at, when } of listSpots(show, step)) {
    const ground = LIES_ON_FLOOR.includes(step.look) && !volume ? stage.findFloor(at) : at;
    stage.washes.show({ look: step.look, at: ground, volume, meters: step.meters ?? OPEN_AURA_METERS, reach: volume ? stage.findReach(show) : stage.flash.openReach, palette: show.palette, bornAt: when, lasts: step.lasts / 1000, opens: (step.opensMs ?? 450) / 1000, seed: show.roll() });
  }
}

function lightFlash(stage: EffectStage, show: EffectShow, step: FlashStep) {
  for (const { at, when } of listSpots(show, step)) {
    stage.flash.add({ at: at.clone(), color: show.colors.body.clone().lerp(show.colors.core, 0.4), strength: step.strength, meters: step.meters, bornAt: when, lasts: step.lasts / 1000, reach: stage.measureFlash(at, step.meters) });
  }
}

const listBall = (roll: () => number): [number, number, number] => {
  const [height, turn] = [roll() * 2 - 1, roll() * Math.PI * 2];
  const flat = Math.sqrt(1 - height * height);
  return [Math.cos(turn) * flat, height, Math.sin(turn) * flat];
};

function scatterSparks(stage: EffectStage, show: EffectShow, step: SparksStep) {
  const { roll } = show;
  const reach = step.place === "center" ? show.reach : null;
  for (const { at, when } of listSpots(show, step)) {
    const away = at.clone().sub(show.from).normalize();
    if (step.opensMs && show.volume) { rideFront(stage, show, step, at, when); continue; }
    for (let index = 0; index < step.amount; index += 1) {
      /// Втягування зони йде від самого її краю, а не з аршина довкола середини.
      const isDrawnIn = step.form === "inward" && reach !== null && show.volume !== null;
      const way = aimSpark(isDrawnIn && isFromApex(show.volume!) ? { ...step, form: "cone" } : step, show, away);
      const limit = reach && show.volume ? Math.min(reach.read(way), show.volume.sizeFeet * 0.3048) * 0.98 : 99;
      const spot = step.form === "rise" ? spreadUp(at, show, limit, way) : at;
      const speed = step.speed * (0.35 + roll() * 0.65);
      const move = step.form === "swirl" ? 1 : step.form === "inward" ? 2 : 0;
      const vector: [number, number, number] = move === 1 ? [0.3 + roll() * (show.volume ? show.volume.sizeFeet * 0.26 : 0.8), roll() * 2 - 0.6, step.speed * (0.7 + roll() * 0.6)] : move === 2 ? scaleWay(way, isDrawnIn ? limit * (0.35 + roll() * 0.65) : 0.9) : [way[0] * speed, way[1] * speed, way[2] * speed];
      stage.sparks.throw({ at: spot, way: vector, bornAt: when + roll() * (step.form === "rise" || move === 1 ? step.lasts * 0.0004 : 0.05), lasts: (step.lasts / 1000) * (0.35 + roll() * 0.6), size: step.size * (0.5 + roll()), pull: step.pull, limit, seed: roll(), move, glow: 6 }, show.colors[step.tint]);
    }
  }
}

const isFromApex = ({ shape }: SpellVolume) => shape === "cone" || shape === "line";
const scaleWay = ([x, y, z]: readonly [number, number, number], by: number): [number, number, number] => [x * by, y * by, z * by];

/// Скалки тримаються самого хребта хвилі й ніколи не вилітають за нього.
function rideFront(stage: EffectStage, show: EffectShow, step: SparksStep, at: Vector3, when: number) {
  const { roll, reach, volume } = show;
  const far = findFieldReach(volume!);
  const start = isFromApex(volume!) ? show.from : at;
  const back = at.clone().sub(start);
  for (let index = 0; index < step.amount; index += 1) {
    const [x, y, z] = aimSpark(step, show, UP);
    const share = far * (1 - 0.5 * roll() ** 2.2);
    stage.sparks.throw({ at: start, way: [x * share + back.x, y * share + back.y, z * share + back.z], bornAt: when, lasts: (step.lasts / 1000) * (0.75 + roll() * 0.25), size: step.size * (0.35 + 2.2 * roll() ** 4), pull: step.opensMs! / 1000, limit: Math.min(reach?.read([x, y, z]) ?? 99, far) * 0.97, seed: roll(), move: 3, glow: 2.6 }, show.colors[step.tint]);
  }
}

const UP = new Vector3(0, 1, 0);
function aimSpark({ form }: SparksStep, { roll, volume }: EffectShow, away: Vector3): [number, number, number] {
  const [x, y, z] = listBall(roll);
  if (form === "rise") return [x * 0.4, 0.6 + Math.abs(y) * 0.6, z * 0.4];
  if (form === "cone") {
    const [ax, ay, az] = findDirection(volume?.yaw, volume?.pitch);
    const wide = Math.sqrt(roll()) * (volume?.shape === "line" ? (volume.widthFeet ?? 5) / 2 / volume.sizeFeet : 0.48);
    const reach = Math.hypot(ax + x * wide, ay + y * wide, az + z * wide);
    return [(ax + x * wide) / reach, (ay + y * wide) / reach, (az + z * wide) / reach];
  }
  if (form === "fan") return [away.x * 0.75 + x * 0.6, away.y * 0.4 + y * 0.6 + 0.25, away.z * 0.75 + z * 0.6];
  return [x, y, z];
}

/// Жар підіймається з усього вигорілого місця, а не з однієї точки.
function spreadUp(at: Vector3, { roll, volume }: EffectShow, limit: number, way: readonly [number, number, number]) {
  if (!volume) return new Vector3(at.x + (roll() - 0.5) * 0.5, at.y + (roll() - 0.6) * 0.9, at.z + (roll() - 0.5) * 0.5);
  const [reach, turn] = [Math.sqrt(roll()) * volume.sizeFeet * 0.2, roll() * Math.PI * 2];
  return new Vector3(at.x + Math.cos(turn) * reach, at.y + (way[1] - 0.8) * Math.min(1, limit * 0.3), at.z + Math.sin(turn) * reach);
}
