import { Color, Vector3 } from "three";
import type { FlightStep, LiquidStep } from "@/rules/world3d/spells/effect-steps";
import { findBodySpot } from "./body-spots";
import type { EffectShow, EffectStage } from "./effect-stage";
import type { Liquid } from "./effect-liquids";
import { raiseBreakers } from "./stage-breakers";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
const TURN = Math.PI * 2;
const DROPS = { high: 8, light: 5 };
const JET_REACH = 0.6;
/// Фонтан бʼє поштовхами, а не стоїть суцільною дугою.
const JET_SECONDS = 0.5;
const JET_BURSTS = 4;
const CROWN_LIFT = 0.75;
/// Половина ширини й глибини одягненого тіла в частках зросту.
const BODY_WIDE = 0.14;
const BODY_DEEP = 0.095;
type Look = Pick<Liquid, "clear" | "foam" | "glow" | "colors"> & { dye?: Color };
type Place = { at: Vector3; when: number };

export function pourLiquid(stage: EffectStage, show: EffectShow, step: LiquidStep) {
  const look: Look = { clear: step.clear, foam: step.foam, glow: step.glow, colors: show.colors, dye: step.dye ? new Color(step.dye) : undefined };
  const [lasts, opens] = [step.lasts / 1000, show.isCalm ? 0.02 : step.opensMs / 1000];
  const base = { ...look, lasts, opens, size: step.size, lift: 0 };
  const bursts = show.isCalm ? 1 : Math.min(JET_BURSTS, Math.ceil(lasts / JET_SECONDS));
  for (const spot of listSpots(show, step)) {
    if (step.form === "pool") spillPools(stage, show, step, look, spot);
    else if (step.form === "bubble") stage.liquids.pour({ ...base, body: "bubble", at: findBodySpot(stage, spot.at, step.on), to: UP, bornAt: spot.when, seed: show.roll() });
    else if (step.form === "globe") hangGlobe(stage, show, step, look, spot);
    else if (step.form === "breaker" || step.form === "roller") raiseBreakers(stage, show, step, look, spot);
    else if (step.form === "whirlpool") stage.whirlpools.spin({ ...base, colors: show.colors, at: stage.findFloor(spot.at), bornAt: spot.when, radius: step.size, deep: step.lift ?? 0.6, seed: show.roll(), isCalm: show.isCalm });
    else if (step.form === "mire") stage.mires.soften({ colors: show.colors, at: stage.findFloor(spot.at), bornAt: spot.when, radius: step.size, deep: step.lift ?? 0.18, lasts, opens, seed: show.roll(), isCalm: show.isCalm });
    else if (step.form === "crown") splash(stage, show, step, look, spot);
    else if (step.form === "stream") streamFromHand(stage, show, step, look, spot);
    else if (step.form === "jets") listAround(step.amount, (turn) => {
      const at = stage.findFloor(spot.at.clone().add(new Vector3(Math.cos(turn) * step.radius, 0, Math.sin(turn) * step.radius)));
      const lift = 0.9 + show.roll() * 0.5;
      const starts = show.isCalm ? 0 : show.roll() * 0.25;
      for (let burst = 0; burst < bursts; burst += 1) stage.liquids.pour({ ...base, body: "stream", at, to: at.clone().add(new Vector3(Math.cos(turn) * JET_REACH, 0, Math.sin(turn) * JET_REACH)), lift, lasts: lasts / bursts + opens / 2, bornAt: spot.when + starts + (burst * lasts) / bursts, seed: show.roll() });
    });
    else runDown(stage, show, step, look, spot);
  }
}

const listAround = (count: number, build: (turn: number, index: number) => void) => { for (let index = 0; index < count; index += 1) build((index / count) * TURN, index); };

function splash(stage: EffectStage, show: EffectShow, step: LiquidStep, look: Look, { at, when }: Place) {
  const { roll } = show;
  const isBody = step.place === "targets";
  const back = isBody ? show.origin.clone().sub(at).setY(0).normalize() : new Vector3();
  const axis = isBody ? back.clone().addScaledVector(UP, CROWN_LIFT).normalize() : UP.clone();
  const place = isBody ? at.clone().addScaledVector(back, 0.16) : stage.findFloor(at);
  listAround(step.amount, (turn, index) => {
    const spot = place.clone().add(new Vector3(Math.cos(turn), 0, Math.sin(turn)).multiplyScalar(step.radius));
    const bornAt = when + (show.isCalm ? 0 : index * 0.09);
    stage.liquids.pour({ ...look, body: "crown", at: spot, to: axis, bornAt, lasts: step.lasts / 1000, opens: 0.1, size: step.size, lift: 0, seed: roll() });
    if (show.isCalm) return;
    listAround(stage.base.quality === "light" ? DROPS.light : DROPS.high, (around) => {
      const way = new Vector3(Math.cos(around + roll()), 0, Math.sin(around + roll())).multiplyScalar((1 + roll() * 1.7) * step.size * 4).addScaledVector(axis, (1.2 + roll() * 2) * step.size * 5);
      stage.liquids.pour({ ...look, body: "drop", at: spot, to: way, bornAt: bornAt + roll() * 0.08, lasts: 0.55 + roll() * 0.4, opens: 0.1, size: step.size * (0.06 + roll() * 0.08), lift: 0, seed: roll() });
    });
  });
}

/// Перша калюжа під самим місцем, решта менші й проступають одна за одною довкола.
const POOL_GAP = 0.25;
function spillPools(stage: EffectStage, { roll, isCalm, colors }: EffectShow, step: LiquidStep, look: Look, { at, when }: Place) {
  const [lasts, opens] = [step.lasts / 1000, isCalm ? 0.02 : step.opensMs / 1000];
  for (let index = 0; index < step.amount; index += 1) {
    const [turn, out, late] = [index * 2.4 + roll() * 0.8, index ? step.radius * (0.65 + roll() * 0.5) : 0, isCalm ? 0 : index * POOL_GAP];
    stage.pools.spill({ ...look, colors, isMarbled: step.isMarbled, at: stage.findFloor(at.clone().add(new Vector3(Math.cos(turn) * out, 0, Math.sin(turn) * out))), meters: step.size * (index ? 0.5 + roll() * 0.35 : 1), bornAt: when + late, lasts: lasts - late, opens, seed: roll() });
  }
}

/// Куля розривається й падає зливою: товсті струмені в підлогу, корони й бризки там, куди вони бʼють.
const FALL = { streams: 18, seconds: 0.85, lands: 0.25, spread: 0.3, bursts: 0.9 };
const DRAWN = { streams: 16, seconds: 1, reach: 3.2 };
/// Волога стікається з повітря довкола в масу, поки та росте.
function drawMoisture(stage: EffectStage, { roll }: EffectShow, step: LiquidStep, look: Look, to: Vector3, when: number) {
  listAround(DRAWN.streams, (turn, index) => {
    const around = turn + roll();
    const at = to.clone().add(new Vector3(Math.cos(around), roll() - 0.35, Math.sin(around)).multiplyScalar(step.size * DRAWN.reach * (0.6 + roll() * 0.4)));
    stage.liquids.pour({ ...look, body: "stream", at, to, bornAt: when + (index % 4) * 0.2 + roll() * 0.15, lasts: DRAWN.seconds, opens: 0.55, size: 0.025 + roll() * 0.05, lift: 0.2 + roll() * 0.3, seed: roll() });
  });
}
function dropGlobe(stage: EffectStage, show: EffectShow, step: LiquidStep, look: Look, floor: Vector3, when: number) {
  const { roll } = show;
  const [radius, lift] = [step.size, step.lift ?? 0.15];
  listAround(FALL.streams, (turn) => {
    const [around, out] = [turn + roll(), roll() * radius];
    const way = new Vector3(Math.cos(around), 0, Math.sin(around)).multiplyScalar(out);
    const at = floor.clone().add(way).setY(floor.y + lift + radius * (0.4 + roll()));
    stage.liquids.pour({ ...look, body: "stream", at, to: floor.clone().addScaledVector(way, 1.5), bornAt: when + roll() * FALL.spread, lasts: FALL.seconds, opens: FALL.lands, size: radius * (0.18 + roll() * 0.28), lift: 0, seed: roll() });
  });
  [0, FALL.spread].forEach((later) => splash(stage, show, { ...step, amount: 4, radius: radius * (0.7 + later * 2), size: radius, lasts: FALL.bursts * 1000 }, look, { at: floor, when: when + FALL.lands + later }));
}

/// Краплі зриваються з низу кулі, доки вона висить.
const DRIPS_PER_SECOND = 3;
const DRIP_SECONDS = 0.7;
/// Частка життя кулі, після якої вона вже розпливається (effect-globes).
const GLOBE_BREAKS = 0.9;
function hangGlobe(stage: EffectStage, show: EffectShow, step: LiquidStep, look: Look, { at, when }: Place) {
  const { roll, isCalm, colors } = show;
  const floor = stage.findFloor(at);
  const [radius, lasts, lift] = [step.size, step.lasts / 1000, step.lift ?? 0.15];
  stage.globes.fill({ ...look, at: floor.clone().setY(floor.y + lift + radius), bornAt: when, radius, lasts, opens: isCalm ? 0.02 : step.opensMs / 1000, seed: roll(), isCalm, isRagged: !!step.breaks, colors });
  if (isCalm) return;
  if (step.breaks) drawMoisture(stage, show, step, look, floor.clone().setY(floor.y + lift + radius), when);
  if (step.breaks) dropGlobe(stage, show, step, look, floor, when + lasts * GLOBE_BREAKS);
  for (let index = 0; index < (lasts - 1) * DRIPS_PER_SECOND; index += 1) {
    const [turn, out] = [roll() * TURN, 0.35 + roll() * 0.5];
    const spot = floor.clone().add(new Vector3(Math.cos(turn) * out * radius, lift + radius * (1 - Math.sqrt(1 - out * out)), Math.sin(turn) * out * radius));
    stage.liquids.pour({ ...look, body: "drop", at: spot, to: new Vector3(0, -0.3, 0), bornAt: when + 0.5 + (index + roll()) / DRIPS_PER_SECOND, lasts: DRIP_SECONDS, opens: 0.1, size: 0.02 + roll() * 0.035, lift: 0, seed: roll() });
  }
}

/// Де струмінь рветься на краплі, скільки їх капає на підлогу і як часто хлюпає там, куди він бʼє.
const STREAM = { tears: 0.6, drips: 4, splashEvery: 0.32, splashWide: 2.4, splashSeconds: 0.45, wholeTears: 3 };
/// Струмінь лишається в долоні, поки рука рухається; далі тоншає, рветься на краплі й хлюпає об ціль.
function streamFromHand(stage: EffectStage, show: EffectShow, step: LiquidStep, look: Look, { at, when }: Place) {
  const { findPalm, from, origin, roll, isCalm } = show;
  const isBack = step.course === "back";
  const to = step.place === "targets" ? findBodySpot(stage, at, step.on) : stage.findFloor(at);
  const [lasts, opens, far] = [step.lasts / 1000, step.opensMs / 1000, from.distanceTo(to)];
  const flows = Array.from({ length: step.amount }, () => {
    const flow = { ...look, at: from, to: to.clone().add(new Vector3(roll() - 0.5, 0, roll() - 0.5).multiplyScalar(step.radius * 2)), bornAt: when, lasts, opens, size: step.size, lift: far * 0.09, tears: STREAM.tears * (0.85 + roll() * 0.3) };
    if (isBack) Object.assign(flow, { at: flow.to, to: from, tears: STREAM.wholeTears });
    if (!isCalm) dripFrom(stage, show, flow);
    return (isBack ? (["stream"] as const) : (["stream", "beads", "beads"] as const)).map((body) => stage.liquids.pour({ ...flow, body, seed: roll() }));
  }).flat();
  stage.follow({ until: when + lasts, step: () => { stage.findActor(origin)?.figure.offerPalm?.(); const palm = findPalm(); flows.forEach((index) => stage.liquids.move(index, isBack ? "iTo" : "iFrom", palm.x, palm.y, palm.z)); } });
  for (let lands = opens; lands < (isCalm ? opens + 0.01 : lasts - 0.1); lands += STREAM.splashEvery) if (isBack) stage.wait(when + lands, () => {
    stage.liquids.pour({ ...look, body: "crown", at: findPalm(), to: UP, bornAt: when + lands, lasts: STREAM.splashSeconds, opens: 0.1, size: step.size * (1.5 + roll()), lift: 0, seed: roll() });
  });
  else splash(stage, show, { ...step, amount: 1, radius: 0, size: step.size * STREAM.splashWide * (0.8 + roll() * 0.5), lasts: STREAM.splashSeconds * 1000 }, look, { at: to, when: when + lands });
}

/// Важке відстає від струменя, падає прямовисно і бризкає на підлозі.
function dripFrom(stage: EffectStage, { roll }: EffectShow, flow: Omit<Liquid, "body" | "seed">) {
  for (let index = 0; index < STREAM.drips; index += 1) {
    const share = 0.15 + ((index + roll()) / STREAM.drips) * 0.75;
    const spot = flow.at.clone().lerp(flow.to, share);
    spot.y += 4 * share * (1 - share) * flow.lift;
    const drift = flow.to.clone().sub(flow.at).setY(0).normalize().multiplyScalar(0.4 + roll());
    const falls = Math.sqrt(Math.max(spot.y - stage.findFloor(spot).y, 0.05) / 4.9);
    const bornAt = flow.bornAt + flow.opens * share + roll() * (flow.lasts - flow.opens);
    const size = flow.size * (0.3 + roll() * 0.3);
    stage.liquids.pour({ ...flow, body: "drop", at: spot, to: drift, bornAt, lasts: falls, size, seed: roll() });
    stage.liquids.pour({ ...flow, body: "crown", at: stage.findFloor(spot.clone().addScaledVector(drift, falls)), to: UP, bornAt: bornAt + falls, lasts: 0.35, size: size * 2.2, seed: roll() });
  }
}

/// Патьоки йдуть по грудях, спині й боках від частини тіла вниз.
function runDown(stage: EffectStage, { roll, isCalm }: EffectShow, step: LiquidStep, look: Look, { at, when }: Place) {
  const top = findBodySpot(stage, at, step.on ?? "shoulders");
  const actor = stage.findActor(at);
  const [height, yaw] = [actor?.figure.height ?? 1.8, actor?.yaw ?? 0];
  listAround(step.amount, (turn) => {
    const around = turn + roll() * 0.5;
    const side = new Vector3(Math.cos(around) * BODY_WIDE, 0, Math.sin(around) * BODY_DEEP).multiplyScalar(height).applyAxisAngle(UP, yaw);
    const long = (top.y - stage.findFloor(at).y) * (0.35 + roll() * 0.4);
    stage.liquids.pour({ ...look, body: "run", at: top.clone().add(side), to: top.clone().addScaledVector(side, 1.15).setY(top.y - long), bornAt: when + (isCalm ? 0 : roll() * 0.3), lasts: step.lasts / 1000, opens: isCalm ? 0.02 : (step.opensMs / 1000) * (0.8 + roll() * 0.5), size: step.size, lift: 0, seed: roll() });
  });
}

/// Дві краплі летять поруч, дорогою їх стягує в одну.
const DROPS_LIFT = 0.07;
const DROPS_CLEAR = 0.6;
export function throwDrops(stage: EffectStage, { from, roll, colors, isCalm }: EffectShow, step: FlightStep, point: Vector3, bornAt: number, impactAt: number) {
  const lasts = impactAt - bornAt;
  stage.liquids.pour({ body: "twins", at: from, to: point, bornAt, lasts, opens: lasts, size: isCalm ? step.width * 1.2 : step.width, lift: from.distanceTo(point) * DROPS_LIFT, seed: roll(), clear: DROPS_CLEAR, foam: 0.1, glow: 0.1, colors });
}
