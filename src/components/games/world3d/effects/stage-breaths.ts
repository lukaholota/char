import { Vector3 } from "three";
import type { BreathStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
const PUFFS = { once: { high: 9, light: 6 }, across: { high: 13, light: 8 }, snort: { high: 6, light: 4 } };
/// Від суглоба голови до губ дорослого й від губ до ніздрів, у частках зросту.
const LIPS = { up: 0.035, ahead: 0.075 };
const NOSTRILS = { up: 0.02, apart: 0.008 };
/// Яку частку подиху з рота ще виходить пара і за яку кожен клуб долітає.
const LEAVES_FOR = 0.5;
const TRAVELS_FOR = 0.52;
/// Кожен четвертий клуб не долітає: пара рідшає нерівно.
const LOST_SHARE = 0.25;
const WARMTH = 0.5;
/// Від суглоба голови до вуха, у частках зросту.
const EAR = { up: 0.04, out: 0.06 };

/// Подих видно, як узимку: клуби пари виходять із губ і розпливаються, збираються в рот, струменять із ніздрів або пливуть до чужих губ.
export function breathe(stage: EffectStage, show: EffectShow, step: BreathStep) {
  for (const { at, when } of listSpots(show, step)) {
    for (let index = 0; index < step.breaths; index += 1) {
      const bornAt = when + index * step.gapMs / 1000;
      stage.wait(bornAt, () => {
        const actor = stage.findActor(at);
        if (!actor) return;
        if (step.course === "across") sendAcross(stage, show, step, actor, bornAt);
        else if (step.course === "snort") snort(stage, show, step, actor, bornAt);
        else puffOnce(stage, show, step, actor, bornAt);
      });
    }
  }
}

const findAhead = ({ yaw }: CrewActor) => new Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
function findLips(actor: CrewActor) {
  const { height } = actor.figure;
  const head = actor.figure.findJoint?.("head")?.spot ?? actor.spot.clone().setY(actor.spot.y + height * 0.88);
  return head.clone().addScaledVector(UP, LIPS.up * height).addScaledVector(findAhead(actor), LIPS.ahead * height);
}

const countPuffs = (stage: EffectStage, { high, light }: { high: number; light: number }) => stage.base.quality === "light" ? light : high;

type Puff = { points: [Vector3, Vector3, Vector3, Vector3]; bornAt: number; travel: number; lasts: number; width: number; ends: [number, number] };
/// Пара освітлена сценою, а тепло слова ледь жевріє всередині.
function drawPuff({ ribbons }: EffectStage, { roll, colors }: EffectShow, { glow = WARMTH }: BreathStep, puff: Puff) {
  ribbons.draw({ ...puff, mode: "mist", jag: 0.18, dark: 0, glow: glow * (0.4 + roll() * 0.9), seed: roll() }, colors.core, colors.body);
}

function puffOnce(stage: EffectStage, show: EffectShow, step: BreathStep, actor: CrewActor, bornAt: number) {
  const { roll } = show;
  const { height } = actor.figure;
  const isEar = step.course === "ear";
  const facing = findAhead(actor);
  const aside = new Vector3(facing.z, 0, -facing.x);
  if (isEar && aside.dot(stage.base.stage.rig.camera.position.clone().sub(actor.spot)) < 0) aside.negate();
  const ahead = isEar ? aside : facing;
  const side = new Vector3(ahead.z, 0, -ahead.x);
  const lips = isEar ? findLips(actor).addScaledVector(facing, -LIPS.ahead * height).addScaledVector(UP, (EAR.up - LIPS.up) * height).addScaledVector(aside, EAR.out * height) : findLips(actor);
  const lasts = step.lasts / 1000;
  const count = countPuffs(stage, isEar ? PUFFS.snort : PUFFS.once);
  const isIn = step.course === "in";
  for (let index = 0; index < count; index += 1) {
    const far = step.meters * (0.5 + roll() * 0.5);
    const [across, rise] = [(roll() - 0.5) * 0.7, (roll() - 0.6) * 0.4];
    const place = (share: number) => lips.clone().addScaledVector(ahead, far * share).addScaledVector(side, far * across * share * share).addScaledVector(UP, far * (rise * share + 0.25 * share * share));
    const [from, near, late, to] = isIn ? [place(1), place(0.67), place(0.33), place(0)] : [place(0), place(0.33), place(0.67), place(1)];
    const travel = lasts * (0.5 + roll() * 0.15);
    drawPuff(stage, show, step, { points: [from, near, late, to], bornAt: bornAt + (index / count) * lasts * 0.35, travel, lasts: travel * (isIn ? 1.05 : 1.25), width: step.meters * (0.26 + roll() * 0.2), ends: isIn ? [1, 0.12] : [0.15, 1] });
  }
}

/// Два короткі струмені донизу й нарізно; далі пара підіймається.
function snort(stage: EffectStage, show: EffectShow, step: BreathStep, actor: CrewActor, bornAt: number) {
  const { roll } = show;
  const { height } = actor.figure;
  const ahead = findAhead(actor);
  const side = new Vector3(ahead.z, 0, -ahead.x);
  const nose = findLips(actor).addScaledVector(UP, NOSTRILS.up * height);
  const lasts = step.lasts / 1000;
  const count = countPuffs(stage, PUFFS.snort);
  for (const hand of [-1, 1]) for (let index = 0; index < count; index += 1) {
    const far = step.meters * (0.55 + roll() * 0.45);
    const place = (out: number, down: number) => nose.clone().addScaledVector(side, hand * (NOSTRILS.apart * height + far * out * 0.75)).addScaledVector(ahead, far * out).addScaledVector(UP, -far * down);
    const travel = lasts * (0.45 + roll() * 0.2);
    drawPuff(stage, show, step, { points: [place(0, 0), place(0.45, 0.28), place(0.85, 0.4), place(1, 0.2 + roll() * 0.15)], bornAt: bornAt + (index / count) * lasts * 0.3, travel, lasts: travel * 1.45, width: step.meters * (0.16 + roll() * 0.12), ends: [0.12, 1] });
  }
}

/// З губ виходить одна хмарка, стелиться низько й дорогою ділиться: частина входить у кожні уста, частина — у груди.
function sendAcross(stage: EffectStage, show: EffectShow, step: BreathStep, actor: CrewActor, bornAt: number) {
  const { roll, marks } = show;
  const from = findLips(actor);
  const lasts = step.lasts / 1000;
  const mouths = marks.flatMap(({ point }) => { const breather = stage.findActor(point); return breather ? [{ lips: findLips(breather), chest: point }] : []; });
  const shared = mouths.reduce((sum, { lips }) => sum.add(lips), new Vector3()).divideScalar(Math.max(mouths.length, 1)).sub(from);
  const count = countPuffs(stage, PUFFS.across);
  for (const { lips, chest } of mouths) for (let index = 0; index < count; index += 1) {
    const to = index % 2 ? chest : lips;
    const way = to.clone().sub(from);
    const stray = (wide: number) => new Vector3(roll() - 0.5, (roll() - 0.5) * 0.6, roll() - 0.5).multiplyScalar(wide);
    const near = from.clone().addScaledVector(shared, 0.4).addScaledVector(UP, -step.meters * 0.7).add(stray(0.55));
    const late = from.clone().addScaledVector(way, 0.72).addScaledVector(UP, -step.meters * 0.45).add(stray(0.8));
    const travel = lasts * TRAVELS_FOR * (0.9 + roll() * 0.22);
    drawPuff(stage, show, step, { points: [from, near, late, to], bornAt: bornAt + ((index + roll() * 0.8) / count) * lasts * LEAVES_FOR, travel, lasts: travel * (roll() < LOST_SHARE ? 0.75 : 1.12), width: 0.13 + roll() * 0.13, ends: [0.25, 0.2] });
  }
}
