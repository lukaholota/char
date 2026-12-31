import { Color, Vector3 } from "three";
import { listLightSources } from "@/rules/world3d/pool-glows";
import { BLOCKS_EFFECT } from "@/rules/world3d/solids";
import type { OmenStep } from "@/rules/world3d/spells/effect-steps";
import { isFlame } from "../exposure";
import { TONGUE_GIRTH } from "./stage-flames";
import { USUAL_HEIGHT } from "./stage-props";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";

type Omen = { stage: EffectStage; show: EffectShow; step: OmenStep; at: Vector3; when: number; lasts: number };

const OMENS: Record<OmenStep["form"], (omen: Omen) => void> = { flare: flareFlames, eyes: kindleEyes, shed: shedGrime, gust: slamGust, steam: breatheSteam, shower: rainMotes };
const UP = new Vector3(0, 1, 0);
const EYE: readonly [number, number, number] = [0.045, 0.11, 0.1];
const between = (roll: () => number, low: number, high: number) => low + (high - low) * roll();
/// Зерно, з яким жарина завжди стає димчастим клаптем; різні k дають різні розміри.
const findWispSeed = (roll: () => number) => (0.96 + Math.floor(roll() * 30)) / 31.7;

export function castOmens(stage: EffectStage, show: EffectShow, step: OmenStep) {
  for (const { at, when } of listSpots(show, step)) OMENS[step.form]({ stage, show, step, at, when, lasts: step.lasts / 1000 });
}

/// Вогні сцени намальовані в геометрії, тож спалах — це великі язики й відсвіт над кожним із них; потім вони міняють колір.
function flareFlames({ stage, show, step, when, lasts }: Omen) {
  const { roll, origin, colors } = show;
  const lit = listLightSources(stage.base.stage.nodes)
    .filter((node) => isFlame(node.style) && !node.isOff)
    .map(({ at: [x, y, z] }) => new Vector3(x / 1000, y / 1000, z / 1000))
    .filter((spot) => spot.distanceTo(origin) < step.meters);
  const eerie = { ...colors, core: new Color("#e8ffd0"), body: new Color("#2fe06a"), dark: new Color("#06451f") };
  const waves = [{ at: 0, lasts: 0.9, height: 1.1, hues: colors }, { at: 0.95, lasts: lasts - 0.95, height: 0.85, hues: eerie }];
  for (const spot of lit.length ? lit : [show.findPalm()]) for (const wave of waves) {
    const bornAt = when + wave.at;
    for (let index = 0; index < 4; index += 1) {
      const root = spot.clone().add(new Vector3(between(roll, -0.12, 0.12), -0.1, between(roll, -0.12, 0.12)));
      const height = wave.height * between(roll, 0.55, 1);
      const tip = root.clone().add(new Vector3(between(roll, -0.15, 0.15), height, between(roll, -0.15, 0.15)));
      stage.flames.light({ from: root, to: tip, bornAt: bornAt + index * 0.06, travel: 0, lasts: wave.lasts - index * 0.06, width: height * TONGUE_GIRTH, seed: roll(), burns: "bright" }, wave.hues);
    }
    stage.flash.add({ at: spot.clone(), color: wave.hues.body.clone(), strength: 2.4, meters: 5, bornAt, lasts: wave.lasts, rise: 0.15, reach: stage.flash.openReach });
  }
}

function kindleEyes({ stage, show, when, lasts, at }: Omen) {
  const { roll, colors } = show;
  const actor = stage.findActor(at);
  let next = when;
  stage.follow({ until: when + lasts, step: (now) => {
    if (now < next) return;
    next = now + 0.07;
    const head = actor?.figure.findJoint?.("head");
    if (!actor || !head) return;
    const scale = actor.figure.height / USUAL_HEIGHT;
    for (const side of [-1, 1]) {
      const eye = new Vector3(EYE[0] * side, EYE[1], EYE[2]).multiplyScalar(scale).applyQuaternion(head.turn).add(head.spot);
      stage.sparks.throw({ at: eye, way: [0, 0, 0], bornAt: now, lasts: 0.22, size: 0.22 * scale, pull: 0, limit: 0, seed: 0, move: 0, glow: 9 }, colors.body);
      stage.sparks.throw({ at: eye, way: [between(roll, -0.25, 0.25), between(roll, 0.35, 0.8), between(roll, -0.25, 0.25)], bornAt: now, lasts: between(roll, 0.35, 0.7), size: 0.1 * scale, pull: -0.6, limit: 1, seed: findWispSeed(roll), move: 0, glow: 5 }, colors.edge);
    }
  } });
  if (actor) stage.flash.add({ at: stage.findHead(at), color: colors.body.clone(), strength: 1.6, meters: 2.2, bornAt: when, lasts, rise: 0.3, reach: stage.flash.openReach });
}

/// Бруд відстає від тіла клаптями й летить за вітром убік.
function shedGrime({ stage, show, at, when }: Omen) {
  const { roll } = show;
  const actor = stage.findActor(at);
  const feet = actor?.spot ?? stage.findFloor(at);
  const height = actor?.figure.height ?? USUAL_HEIGHT;
  const yaw = stage.base.stage.rig.now.yaw;
  const wind = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const amount = stage.base.quality === "light" ? 90 : 200;
  const grime = [new Color("#1c140c"), new Color("#3a2a17"), new Color("#55452c")];
  for (let index = 0; index < amount; index += 1) {
    const turn = roll() * Math.PI * 2;
    const out = new Vector3(Math.cos(turn), 0, Math.sin(turn));
    const up = roll() * height * 0.95;
    const way = wind.clone().multiplyScalar(between(roll, 0.5, 2)).addScaledVector(out, 0.35).addScaledVector(UP, between(roll, 0.2, 1.1));
    const bornAt = when + (1 - up / height) * 0.9 + roll() * 0.5;
    stage.sparks.throw({ at: feet.clone().addScaledVector(out, between(roll, 0.18, 0.34)).addScaledVector(UP, up), way: [way.x, way.y, way.z], bornAt, lasts: between(roll, 0.8, 1.5), size: between(roll, 0.04, 0.1), pull: 0.8, limit: 99, seed: roll(), move: 0, glow: 1, chip: "grain" }, grime[index % grime.length]);
  }
}

/// Порив розходиться навсібіч і там, де впирається в стіну чи двері, вибиває з них пил.
function slamGust({ stage, show, step, at, when }: Omen) {
  const { roll } = show;
  const floor = stage.findFloor(at);
  const toRay = ({ x, y, z }: Vector3): [number, number, number] => [x * 1000, y * 1000, z * 1000];
  const chest = floor.clone().setY(floor.y + 1);
  const dust = [new Color("#b9a98c"), new Color("#7d6b50")];
  for (let ray = 0; ray < 20; ray += 1) {
    const turn = (ray / 20) * Math.PI * 2 + roll() * 0.2;
    const way = new Vector3(Math.cos(turn), 0, Math.sin(turn));
    let reach = 1;
    while (reach < step.meters && stage.base.stage.space.isRayClear(toRay(chest), toRay(chest.clone().addScaledVector(way, reach + 0.25)), BLOCKS_EFFECT)) reach += 0.25;
    const hit = floor.clone().addScaledVector(way, reach - 0.15);
    const bangs = when + reach / 12;
    for (let index = 0; index < 14; index += 1) {
      const isCloud = index % 3 === 0;
      const along = new Vector3(-way.z, 0, way.x).multiplyScalar(between(roll, -1.4, 1.4)).addScaledVector(way, -between(roll, 0.4, 2.2));
      stage.sparks.throw({ at: hit.clone().addScaledVector(UP, between(roll, 0.1, 1.9)), way: [along.x, between(roll, -0.2, 1.4), along.z], bornAt: bangs + roll() * 0.12, lasts: between(roll, 0.7, 1.4), size: isCloud ? between(roll, 0.28, 0.5) : between(roll, 0.05, 0.11), pull: isCloud ? 0.4 : 5, limit: 99, seed: isCloud ? findWispSeed(roll) : roll(), move: 0, glow: 1, ...(isCloud ? {} : { chip: "grain" as const }) }, dust[index % dust.length]);
    }
  }
}

function breatheSteam({ stage, show, when, lasts }: Omen) {
  const { roll, colors } = show;
  let next = when;
  let turn = 0;
  stage.follow({ until: when + lasts * 0.7, step: (now) => {
    if (now < next) return;
    next = now + 0.04;
    turn += 0.55;
    const palm = show.findPalm();
    stage.sparks.throw({ at: palm.clone().add(new Vector3(Math.cos(turn) * 0.16, 0.05, Math.sin(turn) * 0.16)), way: [Math.cos(turn + 1.6) * 0.3, between(roll, 0.55, 0.85), Math.sin(turn + 1.6) * 0.3], bornAt: now, lasts: 1.3, size: between(roll, 0.14, 0.26), pull: -0.3, limit: 2, seed: findWispSeed(roll), move: 0, glow: 2 }, turn % 2 < 1 ? colors.core : colors.body);
  } });
}

const FALL_METERS = 2.6;
const FALL_SECONDS = 1.25;

function rainMotes({ stage, show, step, at, when }: Omen) {
  const { roll, colors } = show;
  const floor = stage.findFloor(at);
  const hues = [colors.core, colors.body, colors.edge];
  for (let index = 0; index < 90; index += 1) {
    const [turn, far] = [roll() * Math.PI * 2, Math.sqrt(roll()) * step.meters];
    const under = floor.clone().add(new Vector3(Math.cos(turn) * far, 0, Math.sin(turn) * far));
    const bornAt = when + roll() * 1.6;
    const hue = hues[index % hues.length];
    stage.sparks.throw({ at: under.clone().addScaledVector(UP, FALL_METERS), way: [0, 0, 0], bornAt, lasts: FALL_SECONDS + 0.05, size: between(roll, 0.07, 0.12), pull: 6, limit: 99, seed: roll(), move: 0, glow: 5 }, hue);
    for (const side of [-1, 1]) stage.sparks.throw({ at: under, way: [side * between(roll, 0.3, 0.8), between(roll, 0.8, 1.4), between(roll, -0.6, 0.6)], bornAt: bornAt + FALL_SECONDS, lasts: 0.45, size: 0.06, pull: 7, limit: 99, seed: roll(), move: 0, glow: 5 }, hue);
  }
}
