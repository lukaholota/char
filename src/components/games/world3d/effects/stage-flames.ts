import { Vector3 } from "three";
import type { BodyPart, FlightStep, TonguesStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
/// Язик живе частку секунди: довший читався б як свічка, а не вогонь.
const TONGUE_SECONDS = 0.62;
const TONGUE_GIRTH = 0.17;
/// Скільки шляху до цілі має лишатися перед рукою, щоб струмінь ще тримався пальця, а не йшов за опущеною рукою.
const STILL_AIMED = 0.8;
/// Частка зросту, з якої починають горіти язики, і розкид довкола неї.
const BODY_PARTS: Record<BodyPart, { at: number; tall: number }> = { body: { at: 0.52, tall: 0.5 }, feet: { at: 0.02, tall: 0.05 }, shoulders: { at: 0.8, tall: 0.06 }, head: { at: 0.95, tall: 0.06 } };
/// Полумʼя входить у тіло, а не зупиняється перед ним.
const SINKS_METERS = 0.12;
const SHED_METERS = 0.24;
const MOST_SHED = 28;

export function blowStream(stage: EffectStage, show: EffectShow, step: FlightStep, point: Vector3, bornAt: number, impactAt: number) {
  const { from, findPalm, roll, colors } = show;
  const way = point.clone().sub(from);
  const reach = way.length();
  const to = point.clone().addScaledVector(way.normalize(), SINKS_METERS);
  const lasts = step.tailMs / 1000;
  const flame = stage.flames.light({ from, to, bornAt, travel: impactAt - bornAt, lasts, width: step.width, seed: roll(), burns: step.burns ?? "bright" }, colors);
  if (!show.isCalm) shedTongues(stage, show, step, from, to, bornAt, impactAt);
  const until = impactAt + lasts * 0.4;
  const held = from.clone();
  stage.follow({ until, step: () => {
    const palm = findPalm();
    const isAimed = point.distanceTo(palm) < reach + 0.05 && palm.clone().sub(show.origin).dot(way) > from.clone().sub(show.origin).dot(way) * STILL_AIMED;
    if (isAimed) stage.flames.hold(flame, held.copy(palm), to);
  } });
}

/// Дорогою струмінь губить клапті полумʼя: вони лижуть угору й гаснуть, і тому він читається вогнем, а не мотузкою.
function shedTongues(stage: EffectStage, { roll, colors }: EffectShow, step: FlightStep, from: Vector3, to: Vector3, bornAt: number, impactAt: number) {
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
  const { roll, colors, findPalm, isCalm } = show;
  const lasts = step.lasts / 1000;
  /// Зменшений рух: ті самі язики стоять увесь крок, а не спалахують один за одним.
  const burnsFor = isCalm ? lasts : Math.min(TONGUE_SECONDS, lasts);
  for (const { at, when } of listSpots(show, step)) {
    const body = step.place === "targets" || step.place === "source" ? stage.findActor(at) : null;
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
