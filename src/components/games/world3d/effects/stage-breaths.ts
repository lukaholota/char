import { Vector3 } from "three";
import type { BreathStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

const UP = new Vector3(0, 1, 0);
const WISPS = 5;
/// Від суглоба голови до губ дорослого, у частках зросту.
const LIPS = { up: 0.035, ahead: 0.075 };

/// Пара освітлена сценою, як узимку: сама не світиться.
const VAPOUR = { mode: "trail", jag: 0.12, dark: 0, glow: 0.12, isHeadless: true } as const;
/// Частка життя видиху, за яку він долітає до чужих губ.
const ARRIVES_AT = 0.5;

/// Подих видно, як узимку: пасма пари виходять із губ і розпливаються, збираються в рот або тягнуться до чужих губ.
export function breathe(stage: EffectStage, show: EffectShow, step: BreathStep) {
  for (const { at, when } of listSpots(show, step)) {
    for (let index = 0; index < step.breaths; index += 1) {
      const bornAt = when + index * step.gapMs / 1000;
      stage.wait(bornAt, () => {
        const actor = stage.findActor(at);
        if (!actor) return;
        if (step.course === "across") sendAcross(stage, show, step, actor, bornAt);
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

function puffOnce({ ribbons, sparks }: EffectStage, { roll, colors }: EffectShow, step: BreathStep, actor: CrewActor, bornAt: number) {
  const ahead = findAhead(actor);
  const side = new Vector3(ahead.z, 0, -ahead.x);
  const lips = findLips(actor);
  const lasts = step.lasts / 1000;
  for (let index = 0; index < WISPS; index += 1) {
    const far = step.meters * (0.45 + roll() * 0.55);
    const [across, rise] = [(roll() - 0.5) * 1.1, (roll() - 0.62) * 0.5];
    const place = (share: number) => lips.clone().addScaledVector(ahead, far * share).addScaledVector(side, far * across * share * share).addScaledVector(UP, far * rise * share + 0.1 * share * share * (index % 2));
    const path = [place(0), place(0.33), place(0.67), place(1)];
    if (step.course === "in") path.reverse();
    const [from, near, late, to] = path;
    ribbons.draw({ ...VAPOUR, points: [from, near, late, to], bornAt: bornAt + roll() * 0.14, travel: lasts * (0.35 + roll() * 0.2), lasts: lasts * 0.6, seed: roll(), width: step.meters * (0.03 + roll() * 0.045) }, colors.core, colors.core);
    const drift = to.clone().sub(from);
    sparks.throw({ at: from, way: [drift.x, drift.y, drift.z], bornAt, lasts: lasts * (0.6 + roll() * 0.4), size: 0.007 + roll() * 0.006, pull: 0, limit: far, seed: roll(), move: 0, glow: 0.5 }, colors.core);
  }
}

/// Кожне пасмо пливе своєю дугою, тож до губ вони доходять урозтіч.
function sendAcross(stage: EffectStage, { roll, colors, marks }: EffectShow, step: BreathStep, actor: CrewActor, bornAt: number) {
  const from = findLips(actor);
  const lasts = step.lasts / 1000;
  for (const { point } of marks) {
    const breather = stage.findActor(point);
    if (!breather) continue;
    const to = findLips(breather);
    const way = to.clone().sub(from);
    for (let index = 0; index < WISPS; index += 1) {
      const aside = new Vector3(-way.z, 0, way.x).multiplyScalar((roll() - 0.5) * 0.22);
      const [near, late] = [0.33, 0.7].map((share) => from.clone().addScaledVector(way, share).add(aside).addScaledVector(UP, (roll() - 0.45) * step.meters));
      stage.ribbons.draw({ ...VAPOUR, points: [from, near, late, to], bornAt: bornAt + roll() * 0.12, travel: lasts * ARRIVES_AT * (0.8 + roll() * 0.4), lasts: lasts * 0.4, seed: roll(), width: 0.008 + roll() * 0.014 }, colors.core, colors.core);
    }
  }
}
