import { CubicBezierCurve3, MathUtils, Vector3, Vector4 } from "three";
import type { CloudLook, CloudStep, EffectStep, EffectStepKind, FlashStep, FlightStep, GatherStep, SparksStep, VolumeLook, WashStep } from "@/rules/world3d/spells/effect-steps";
import { findCrossingMs } from "@/rules/world3d/spells/effect-timing";
import { findDirection, isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";
import { findFieldReach } from "../spell-field";
import { findBodySpot } from "./body-spots";
import type { EffectShow, EffectStage } from "./effect-stage";
import { breakSyllables, dropVeil, raiseFacet, raiseSpirits, sewSeam, strikeBeam, turnVortex, weaveRings, OPEN_AURA_METERS } from "./stage-bodies";
import { drawCircles, growStrands } from "./stage-circles";
import { growCrystals } from "./stage-crystals";
import { raiseDoubles } from "./stage-doubles";
import { drawFigure } from "./stage-figures";
import { blowStream, burnTongues } from "./stage-flames";
import { pourLiquid, throwDrops } from "./stage-liquids";
import { growPlants } from "./stage-plants";
import { fastenPlates } from "./stage-plates";
import { placeProps } from "./stage-props";
import { startleBody } from "./stage-reactions";
import { inscribeSigns } from "./stage-signs";
import { tearRift } from "./stage-rifts";
import { castOmens } from "./stage-omens";
import { changeSkin } from "./stage-skins";
import { launchFireworks } from "./stage-fireworks";
import { isWanted, listSpots } from "./stage-spots";
import { releaseSwarm, windRibbons } from "./stage-swarms";
import { dropRocks, raiseSurface, splitGround } from "./stage-surfaces";
import { breathe } from "./stage-breaths";
import { throwSnowballs } from "./stage-snowballs";
import { drawSlash } from "./stage-strikes";
import { raiseStructure } from "./stage-structures";
import { raiseBody } from "./stage-summons";
import { spinThreads } from "./stage-threads";
import { spreadOverWall } from "./stage-walls";

type StepOf<Kind extends EffectStepKind> = Extract<EffectStep, { kind: Kind }>;
type Builders = { [Kind in EffectStepKind]: (stage: EffectStage, show: EffectShow, step: StepOf<Kind>) => void };

const BUILDERS: Builders = {
  gather: gatherPower, flight: launchFlight, cloud: openCloud, sparks: scatterSparks, wash: washSurfaces, flash: lightFlash,
  beam: strikeBeam, crystals: growCrystals, vortex: turnVortex, facet: raiseFacet, weave: weaveRings, seam: sewSeam, slash: drawSlash, spirits: raiseSpirits, syllables: breakSyllables, veil: dropVeil, circles: drawCircles, strands: growStrands, figure: drawFigure,
  surface: raiseSurface, crack: splitGround, fall: dropRocks, tongues: burnTongues, growth: growPlants, skin: changeSkin,
  prop: placeProps, plates: fastenPlates, swarm: releaseSwarm, ribbon: windRibbons, react: startleBody,
  thread: spinThreads, double: raiseDoubles, liquid: pourLiquid, sign: inscribeSigns,
  breath: breathe, rift: tearRift, structure: raiseStructure, body: raiseBody, fireworks: launchFireworks, omen: castOmens,
};

export function stageStep<Kind extends EffectStepKind>(stage: EffectStage, show: EffectShow, step: StepOf<Kind>) {
  spreadOverWall(show, step, () => stage.base.stage.rig.now.yaw).forEach(([shown, part]) => (BUILDERS[part.kind] as (stage: EffectStage, show: EffectShow, step: EffectStep) => void)(stage, shown, part));
}

const CURVE_POINTS = ["iA", "iB", "iC", "iD"] as const;
/// Рука ще йде вгору, тож сяйво тримається долоні, а не місця, де вона була.
function gatherPower(stage: EffectStage, { from, findPalm, startAt, colors, roll, isCalm }: EffectShow, step: GatherStep) {
  const { sparks, ribbons, flash } = stage;
  const lasts = step.lasts / 1000;
  const bornAt = startAt + step.at / 1000;
  const orb = ribbons.draw({ mode: "orb", points: [from, from, from, from], bornAt, travel: 0, lasts, seed: roll(), width: step.size, jag: 0, dark: 0, glow: 2.2 }, colors.core, colors.body);
  const light = { at: from.clone(), color: colors.body, meters: 0.9 + step.size * 4, reach: flash.openReach };
  if (step.size > QUIET_CHARGE) {
    flash.add({ ...light, strength: PALM_LIGHT * 0.4, bornAt: bornAt + lasts * 0.3, lasts: lasts * 2 });
    flash.add({ ...light, strength: PALM_LIGHT, bornAt: bornAt + lasts * 0.9, lasts: 0.35 });
  }
  const release = isCalm ? [] : [releasePower(stage, { from, colors, roll }, step.size, bornAt + lasts)];
  stage.follow({ until: bornAt + lasts + RELEASE_SECONDS, step: () => { const { x, y, z } = findPalm(); [orb, ...release].forEach((drawn) => CURVE_POINTS.forEach((point) => ribbons.move(drawn, point, x, y, z))); } });
  for (let index = 0; index < step.motes; index += 1) {
    const reach = step.size * (2.2 + roll() * 3.4);
    const way = listBall(roll);
    sparks.throw({ at: from, way: [way[0] * reach, way[1] * reach, way[2] * reach], bornAt: startAt + roll() * lasts * 0.35, lasts: lasts * (0.6 + roll() * 0.4), size: 0.012 + roll() * 0.012, pull: step.swirl * 2.5, limit: 99, seed: roll(), move: 2, glow: 5 }, colors.body);
  }
}

const PALM_LIGHT = 3.2;
/// Малий заряд тихих заклинань (невидимість) одягу не освітлює.
const QUIET_CHARGE = 0.12;
const RELEASE_SECONDS = 0.18;
/// Заряд не гасне, а зривається з долоні: рваний спалах і віяло жарин.
function releasePower({ sparks, ribbons }: EffectStage, { from, colors, roll }: Pick<EffectShow, "from" | "colors" | "roll">, size: number, at: number) {
  for (let index = 0; index < 14; index += 1) {
    const [x, y, z] = listBall(roll);
    const speed = 1.4 + roll() * 2.2;
    sparks.throw({ at: from, way: [x * speed, y * speed, z * speed], bornAt: at, lasts: 0.22 + roll() * 0.2, size: 0.012 + roll() * 0.014, pull: 3, limit: 99, seed: roll(), move: 0, glow: 6 }, colors.body);
  }
  return ribbons.draw({ mode: "orb", points: [from, from, from, from], bornAt: at, travel: 0, lasts: RELEASE_SECONDS, seed: roll(), width: size * 1.7, jag: 1, dark: 0, glow: 3 }, colors.core, colors.body);
}

/// Частка життя шматка, після якої він тане: до влучання летить цілий.
const CHIP_STAYS = 0.72;
function launchFlight(stage: EffectStage, show: EffectShow, step: FlightStep) {
  if (step.course === "back") return flyBack(stage, show, step);
  const { ribbons, sparks } = stage;
  const { from, startAt, marks, center, schedule, volume, colors, roll, isCalm } = show;
  const ends = volume ? [{ point: center, impactAt: startAt + schedule.impact / 1000 }] : marks;
  ends.forEach(({ point, impactAt }, index) => {
    const bornAt = startAt + (schedule.flightAt + step.at + index * step.gapMs) / 1000;
    if (step.head === "stream") return blowStream(stage, show, step, point, bornAt, impactAt);
    if (step.head === "drops") return throwDrops(stage, show, step, point, bornAt, impactAt);
    if (step.head === "snowballs") return throwSnowballs(stage, show, step, bornAt, impactAt);
    const path = bendPath(from, point, step.path, roll);
    ribbons.draw({
      mode: "trail", points: path, bornAt, travel: impactAt - bornAt, lasts: step.tailMs / 1000, seed: roll(),
      width: step.width, jag: step.path === "wander" ? 0.12 : 0, dark: step.head === "void" ? 0.95 : step.head === "orb" ? 0.45 : 0, glow: step.head === "orb" ? 1.7 : 3.4, isHeadless: step.head === "shaft",
    }, step.head === "orb" ? colors.body : colors.core, colors.body);
    if (step.head !== "shaft" && !isCalm) shedEmbers(stage, show, step, path, bornAt, impactAt - bornAt);
    carryChip(stage, show, step, [from, point], bornAt, impactAt - bornAt);
  });
}

function carryChip({ sparks }: EffectStage, { colors, roll }: EffectShow, { carries }: FlightStep, [from, to]: [Vector3, Vector3], bornAt: number, travel: number) {
  if (!carries) return;
  const way = to.clone().sub(from);
  sparks.throw({ at: from, way: [way.x, way.y, way.z], bornAt, lasts: travel / CHIP_STAYS, size: carries.size, pull: travel, limit: 99, seed: roll(), move: 4, glow: 1, chip: carries.chip }, colors.core);
}

/// Снаряд губить жарини: вони ще летять за ним і падають, коли він уже влучив.
const SHED_EMBERS = 12;
function shedEmbers({ sparks }: EffectStage, { colors, roll }: EffectShow, step: FlightStep, path: ReturnType<typeof bendPath>, bornAt: number, travel: number) {
  const curve = new CubicBezierCurve3(...path);
  const ahead = path[3].clone().sub(path[0]).normalize();
  for (let index = 0; index < SHED_EMBERS; index += 1) {
    const moment = (index + 0.5 + roll() * 0.5) / SHED_EMBERS;
    const [x, y, z] = listBall(roll);
    const drift = 0.8 + roll() * 1.8;
    sparks.throw({
      at: curve.getPoint(moment * moment * (1.8 - 0.8 * moment)), way: [ahead.x * drift + x * 0.6, ahead.y * drift + y * 0.6, ahead.z * drift + z * 0.6], bornAt: bornAt + moment * travel,
      lasts: 0.35 + roll() * 0.6, size: step.width * (0.12 + roll() * 0.14), pull: 1.6, limit: 99, seed: roll(), move: 0, glow: 3.5,
    }, colors.body);
  }
}

/// Рука за цей час рухається, тож кожен переліт шукає долоню заново.
function flyBack(stage: EffectStage, show: EffectShow, step: FlightStep) {
  show.marks.filter((mark) => isWanted(mark, step.when)).forEach(({ point, impactAt }) => {
    const crossing = findCrossingMs(step, show.from.distanceTo(point)) / 1000;
    for (let index = 0; index < (step.crossings ?? 1); index += 1) {
      const bornAt = impactAt + step.at / 1000 + index * (crossing + step.gapMs / 1000);
      stage.wait(bornAt, () => {
        const palm = show.findPalm();
        const [from, to] = index % 2 ? [palm, point] : [point, palm];
        stage.ribbons.draw({ mode: "trail", points: bendPath(from, to, step.path, show.roll), bornAt, travel: crossing, lasts: step.tailMs / 1000, seed: show.roll(), width: step.width, jag: 0, dark: step.head === "void" ? 0.95 : 0, glow: 3.4, isHeadless: false }, show.colors.core, show.colors.body);
        carryChip(stage, show, step, [from, to], bornAt, crossing);
      });
    }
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

/// Полумʼя йде за долонею, поки рука простягнута, хай і вгору; коли рука опускається — лишається, де було.
const STRETCHED = 0.75;
function gripPalm(stage: EffectStage, show: EffectShow, volume: SpellVolume) {
  const hold = findHold(show, volume);
  const reach = stage.findReach(show);
  let farthest = hold.w;
  const until = show.startAt + show.schedule.end / 1000;
  stage.follow({ until, step: (now) => {
    if (now >= until) return;
    const next = findHold({ ...show, from: show.findPalm() }, volume);
    farthest = Math.max(farthest, next.w);
    if (next.w >= farthest * STRETCHED) stage.clouds.grip(reach, hold.copy(next));
  } });
  return hold;
}

const VOLUMES: readonly string[] = ["funnel", "gas", "shaft"] satisfies VolumeLook[];
const isVolumeLook = (look: CloudLook | VolumeLook): look is VolumeLook => VOLUMES.includes(look);
/// Низька важка хмара нижча за свою зону; стовп світла вгорі вужчий.
const GAS_TALL = 2;
const SHAFT_NARROWS = 0.55;
/// Частка висоти нічної хмари, на якій голова; те саме число в findWindow.
const HEAD_IN_WINDOW = 0.56;
function raiseVolume(stage: EffectStage, show: EffectShow, step: CloudStep, look: VolumeLook) {
  const { towards, isCalm, colors, roll } = show;
  const palette = step.palette ?? show.palette;
  const volume = step.meters === null ? show.volume : null;
  const radius = step.meters ?? (volume ? volume.sizeFeet * 0.3048 : OPEN_AURA_METERS);
  const tall = step.tall ?? (look === "gas" ? Math.min(radius, GAS_TALL) : radius * 2);
  const lean = step.lean ?? 0;
  const axis = new Vector3(0, tall, 0);
  const way = new Vector3(towards.x, 0, towards.z).normalize();
  if (look === "shaft") axis.addScaledVector(new Vector3(-way.z, 0, way.x), lean);
  const isRay = step.form === "ray", isHeld = step.place === "hand";
  if (isRay) axis.copy(volume ? new Vector3(...findDirection(volume.yaw, volume.pitch)) : towards);
  if (step.form === "creep") return creepAlong(stage, show, step, { radius, tall });
  for (const { at: spot, when } of listSpots(show, step)) {
    const at = isHeld ? spot : step.form === "window" ? findBodySpot(stage, spot, "head").add({ x: 0, y: -tall * HEAD_IN_WINDOW, z: 0 }) : stage.findFloor(spot);
    const shape = { at, radius, tall, lean: look === "funnel" ? lean : 0, swirl: step.swirl, strength: step.strength, glow: step.glow ?? 0, bornAt: when, lasts: step.lasts / 1000, opens: isCalm ? 0.02 : step.opensMs / 1000, seed: roll() };
    const moveTo = stage.volumes.show({ ...shape, look, form: step.form, way, axis: axis.clone().normalize(), narrows: SHAFT_NARROWS, reach: volume ? stage.findReach(show) : stage.flash.openReach, palette });
    if (look === "funnel") stage.gusts.spin({ ...shape, isCalm, colors });
    if (isHeld) stage.follow({ until: when + shape.lasts, step: () => {
      stage.findActor(show.origin)?.figure.offerPalm?.();
      moveTo(show.findPalm());
    } });
  }
}

/// Мряка йде від тіла до тіла по черзі: з place "source" — від заклинача, інакше від першої цілі; одне тіло лише огортає ноги.
/// shortcut: щонайбільше три переходи, бо стільки хмар газу в запасі; збільшити CAPACITY.gas, коли заразі треба буде більше тіл.
const CREEP_HOPS = 3;
function creepAlong(stage: EffectStage, show: EffectShow, step: CloudStep, { radius, tall }: { radius: number; tall: number }) {
  const [lasts, opens] = [step.lasts / 1000, show.isCalm ? 0.02 : step.opensMs / 1000];
  const stops = (step.place === "source" ? [...listSpots(show, step), ...listSpots(show, { ...step, place: "targets" })] : listSpots(show, step)).map(({ at, when }) => ({ at: step.on ? findBodySpot(stage, at, step.on).add({ x: 0, y: -tall / 2, z: 0 }) : stage.findFloor(at), when }));
  const [first] = stops;
  const hops = stops.length > 1 ? stops.slice(1, CREEP_HOPS + 1).map(({ at }, index) => ({ from: stops[index].at, way: at.clone().sub(stops[index].at).setY(0) })) : stops.map(({ at }) => ({ from: at, way: new Vector3() }));
  hops.forEach(({ from, way }, index) => stage.volumes.show({ look: "gas", form: "creep", at: from, axis: new Vector3(0, 1, 0), way, radius: radius + way.length(), tall, lean: 0, narrows: 1, swirl: step.swirl, strength: step.strength, glow: 0, reach: stage.flash.openReach, palette: step.palette ?? show.palette, bornAt: first.when + index * opens, lasts: lasts - index * opens, opens, seed: show.roll() }));
}

function openCloud(stage: EffectStage, show: EffectShow, step: CloudStep) {
  const { look } = step;
  if (isVolumeLook(look)) return raiseVolume(stage, show, step, look);
  const volume = step.meters === null ? show.volume : null;
  const isColumn = step.look === "mist" && step.meters !== null && step.place !== "targets";
  const hold = volume && isFromApex(volume) ? gripPalm(stage, show, volume) : null;
  for (const { at: spot, when } of listSpots(show, step)) {
    const floor = isColumn ? stage.findFloor(spot) : null;
    const at = floor ? floor.setY(floor.y + step.meters! * 0.62) : spot;
    stage.clouds.show({ look, at, volume, meters: step.meters ?? 2, reach: volume ? stage.findReach(show) : stage.flash.openReach, hold, palette: step.palette ?? show.palette, bornAt: when, lasts: step.lasts / 1000, opens: step.opensMs / 1000, swirl: step.swirl, strength: step.strength, seed: show.roll() });
  }
}

const LIES_ON_FLOOR: readonly WashStep["look"][] = ["light", "roots", "slick", "pool", "cracks", "dust"];
function washSurfaces(stage: EffectStage, show: EffectShow, step: WashStep) {
  const volume = step.meters === null ? show.volume : null;
  for (const { at, when } of listSpots(show, step)) {
    const ground = LIES_ON_FLOOR.includes(step.look) && !volume ? stage.findFloor(at) : at;
    stage.washes.show({ look: step.look, at: ground, volume, meters: step.meters ?? OPEN_AURA_METERS, reach: volume ? stage.findReach(show) : stage.flash.openReach, palette: show.palette, bornAt: when, lasts: step.lasts / 1000, opens: (step.opensMs ?? 450) / 1000, seed: show.roll() });
  }
}

function lightFlash(stage: EffectStage, show: EffectShow, step: FlashStep) {
  for (const { at, when } of listSpots(show, step)) {
    stage.flash.add({ at: at.clone(), color: show.colors.body.clone().lerp(show.colors.core, 0.4), strength: step.strength * (isBlow(step) ? weighHit(show.cue) : 1), meters: step.meters, bornAt: when, lasts: step.lasts / 1000, reach: stage.measureFlash(at, step.meters) });
  }
}

const listBall = (roll: () => number): [number, number, number] => {
  const [height, turn] = [roll() * 2 - 1, roll() * Math.PI * 2];
  const flat = Math.sqrt(1 - height * height);
  return [Math.cos(turn) * flat, height, Math.sin(turn) * flat];
};

/// Іскри від удару в тіло летять нерівно: голки різної довжини, жмут зсунутий, третина осідає на землю.
const CAP_LEAN = 0.45;
const CAP_FALL = 9;
const BLOW_SPREAD = 0.6;
const weighHit = ({ force, isCritical }: EffectShow["cue"]) => MathUtils.clamp(force ?? (isCritical ? 1.5 : 1), 0.6, 1.8);
/// Удар у тіло, а не жар чи вихор довкола нього.
const isBlow = (step: SparksStep | FlashStep) => step.place === "targets" && step.when === "hit";
/// Іскри влучання летять конусом далі за ударом; нападника не видно чи це зона — навсібіч.
function aimBlow(show: EffectShow, at: Vector3): Vector3 | null {
  if (!show.cue.from || show.volume) return null;
  return at.clone().sub(show.origin).setY(0).normalize();
}
function spreadBlow({ x, z }: Vector3, roll: () => number): [number, number, number] {
  const [dx, dy, dz] = listBall(roll);
  const way = new Vector3(x + dx * BLOW_SPREAD, dy * BLOW_SPREAD + 0.25, z + dz * BLOW_SPREAD).normalize();
  return [way.x, way.y, way.z];
}
function scatterSparks(stage: EffectStage, show: EffectShow, step: SparksStep) {
  if (show.cue.withoutSparks) return;
  const { roll } = show;
  const isHit = isBlow(step) && (step.form === "ball" || step.form === "fan");
  const power = isHit ? weighHit(show.cue) : 1;
  const reach = step.place === "center" ? show.reach : null;
  const isCap = step.form === "ball" && step.place === "targets" && !step.chip;
  /// Іскри на тілі чи в руці міряються тілом, а не зоною, в якій воно стоїть.
  const zone = step.place === "center" ? show.volume : null;
  for (const { at, when } of listSpots(show, step)) {
    const lean = scaleWay(listBall(roll), isCap ? CAP_LEAN : 0);
    const away = at.clone().sub(show.from).normalize();
    if (step.opensMs && show.volume) { rideFront(stage, show, step, at, when); continue; }
    const band = findSwirlBand(at, zone);
    const blow = isHit ? aimBlow(show, at) : null;
    for (let index = 0; index < Math.ceil(step.amount * power); index += 1) {
      /// Втягування зони йде від самого її краю, а не з аршина довкола середини.
      const isDrawnIn = step.form === "inward" && reach !== null && show.volume !== null;
      const [x, y, z] = blow ? spreadBlow(blow, roll) : turnInward(zone, aimSpark(isDrawnIn && isFromApex(show.volume!) ? { ...step, form: "cone" } : step, show, away));
      const way: [number, number, number] = blow ? [x, y, z] : [x + lean[0], y + lean[1], z + lean[2]];
      const pull = isCap && index % 3 === 0 ? Math.max(step.pull, CAP_FALL) : step.pull;
      const limit = reach && show.volume ? Math.min(reach.read(way), show.volume.sizeFeet * 0.3048) * 0.98 : 99;
      const spot = step.form === "rise" ? spreadUp(at, zone, roll, limit, way) : step.form === "swirl" ? band.spot : at;
      const speed = step.speed * Math.sqrt(power) * (isCap ? 0.2 + 1.1 * roll() ** 1.8 : 0.35 + roll() * 0.65);
      const move = step.form === "swirl" ? 1 : step.form === "inward" ? 2 : 0;
      const vector: [number, number, number] = move === 1 ? [rollSwirl(zone, roll), band.low + roll() * band.tall, step.speed * (0.7 + roll() * 0.6)] : move === 2 ? scaleWay(way, isDrawnIn ? limit * (0.35 + roll() * 0.65) : 0.9) : [way[0] * speed, way[1] * speed, way[2] * speed];
      const bornAt = when + roll() * (step.form === "rise" || move === 1 ? step.lasts * 0.0004 : 0.05);
      const lasts = (step.lasts / 1000) * (0.35 + roll() * 0.6);
      /// Жар спершу летить своїм напрямком і лише потім підіймається: у зоні мають бути обидва кінці.
      const share = Math.min(...[pull, 0].map((pull) => findShareInside(zone, spot, findSparkTravel(vector, move, lasts, pull, limit))));
      stage.sparks.throw({ at: spot, way: move === 1 ? [vector[0] * share, vector[1] * share, vector[2]] : scaleWay(vector, share), bornAt, lasts, size: step.size * (step.chip ? 0.75 + roll() * 0.5 : 0.5 + roll()), pull: move !== 2 && pull < 0 ? pull * share : pull, limit: limit * share, seed: roll(), move, glow: step.chip ? 1 : 6, chip: step.chip }, show.colors[step.tint]);
    }
  }
}

const isFromApex = ({ shape }: SpellVolume) => shape === "cone" || shape === "line";
/// sizeFeet куба — його сторона, а кулі — радіус.
const rollSwirl = (volume: SpellVolume | null, roll: () => number) => !volume ? 0.3 + roll() * 0.8 : volume.shape === "cube" ? Math.min(volume.sizeFeet * 0.14, 0.3 + roll() * volume.sizeFeet * 0.13) : 0.3 + roll() * volume.sizeFeet * 0.26;
const scaleWay = ([x, y, z]: readonly [number, number, number], by: number): [number, number, number] => [x * by, y * by, z * by];

/// Куб і циліндр стоять на своїй точці, а не довкола неї.
const findStandingAxis = (volume: SpellVolume | null) => volume?.shape === "cube" ? findDirection(volume.yaw, volume.pitch) : volume?.shape === "cylinder" ? [0, 1, 0] : null;

/// Вихор кружляє довкола осі зони, а не довкола грані, з якої куб викинуто.
function findSwirlBand(at: Vector3, volume: SpellVolume | null) {
  const axis = findStandingAxis(volume);
  if (!volume || !axis) return { spot: at, low: -0.6, tall: 2 };
  const half = (volume.shape === "cube" ? volume.sizeFeet : volume.heightFeet ?? volume.sizeFeet) * 0.1524;
  const tall = Math.min(1, half);
  return { spot: new Vector3(at.x + axis[0] * half, at.y + axis[1] * tall, at.z + axis[2] * half), low: tall * -0.5, tall };
}

/// Напрямок назад віддзеркалюється всередину зони.
function turnInward(volume: SpellVolume | null, way: [number, number, number]): [number, number, number] {
  const axis = findStandingAxis(volume);
  if (!axis) return way;
  const behind = Math.min(0, way[0] * axis[0] + way[1] * axis[1] + way[2] * axis[2]) * 2;
  return [way[0] - axis[0] * behind, way[1] - axis[1] * behind, way[2] - axis[2] * behind];
}

/// Куди іскра дістанеться до згасання; рух той самий, що у VERTEX іскор, без падіння.
const DRAG = 1.9;
function findSparkTravel(vector: readonly [number, number, number], move: 0 | 1 | 2, lasts: number, pull: number, limit: number): Vector3 {
  if (move === 2) return new Vector3(...vector);
  if (move === 1) return new Vector3(vector[0], vector[1] + Math.max(0, -pull) * lasts, 0);
  const gone = (1 - Math.exp(-DRAG * lasts)) / DRAG;
  const travel = new Vector3(...vector).multiplyScalar(gone).clampLength(0, limit);
  return travel.setY(travel.y + (Math.max(0, -pull) * (lasts - gone)) / DRAG);
}

/// Яку частку шляху можна пройти, не вилетівши за зону. Конус і лінію тримає сам напрямок, а стіна росте з усієї основи.
const HALVINGS = 8;
function findShareInside(volume: SpellVolume | null, at: Vector3, travel: Vector3): number {
  if (!volume || isFromApex(volume) || volume.shape === "wall") return 1;
  const isInside = (share: number) => isPointInVolume(volume, [(at.x + travel.x * share) * 1000, (at.y + travel.y * share) * 1000, (at.z + travel.z * share) * 1000]);
  if (isInside(1)) return 1;
  let [inside, outside] = [0, 1];
  for (let step = 0; step < HALVINGS; step += 1) {
    const middle = (inside + outside) / 2;
    if (isInside(middle)) inside = middle;
    else outside = middle;
  }
  return inside * 0.98;
}

/// Скалки тримаються самого хребта хвилі й ніколи не вилітають за нього.
function rideFront(stage: EffectStage, show: EffectShow, step: SparksStep, at: Vector3, when: number) {
  const { roll, reach, volume } = show;
  const far = findFieldReach(volume!);
  const start = isFromApex(volume!) ? show.from : at;
  const back = at.clone().sub(start);
  for (let index = 0; index < step.amount; index += 1) {
    const [x, y, z] = turnInward(volume, aimSpark(step, show, UP));
    const limit = Math.min(reach?.read([x, y, z]) ?? 99, far) * 0.97;
    const way = new Vector3(x, y, z).multiplyScalar(far * (1 - 0.5 * roll() ** 2.2));
    const share = findShareInside(volume, at, way.clone().clampLength(0, limit));
    way.multiplyScalar(share).add(back);
    stage.sparks.throw({ at: start, way: [way.x, way.y, way.z], bornAt: when, lasts: (step.lasts / 1000) * (0.75 + roll() * 0.25), size: step.size * (step.chip ? 0.75 + roll() * 0.5 : 0.35 + 2.2 * roll() ** 4), pull: step.opensMs! / 1000, limit: limit * share, seed: roll(), move: 3, glow: step.chip ? 1 : 2.6, chip: step.chip }, show.colors[step.tint]);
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
function spreadUp(at: Vector3, volume: SpellVolume | null, roll: () => number, limit: number, way: readonly [number, number, number]) {
  if (!volume) return new Vector3(at.x + (roll() - 0.5) * 0.5, at.y + (roll() - 0.6) * 0.9, at.z + (roll() - 0.5) * 0.5);
  const [reach, turn] = [Math.sqrt(roll()) * volume.sizeFeet * (volume.shape === "cube" ? 0.14 : 0.2), roll() * Math.PI * 2];
  const offset = new Vector3(...turnInward(volume, [Math.cos(turn) * reach, (way[1] - 0.8) * Math.min(1, limit * 0.3), Math.sin(turn) * reach]));
  return offset.multiplyScalar(findShareInside(volume, at, offset)).add(at);
}
