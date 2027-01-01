import { type Color, Vector3 } from "three";
import type { FireworksStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";

const STREAKS = { high: 30, light: 18 };
const RISE_SECONDS = 0.45;
const SPREAD_SECONDS = 1.2;
const TAIL_SECONDS = 0.5;
const FALL_METERS = 1.6;
/// Світло на сцену стоїть на місці й одного кольору: кольорові лише самі залпи, інакше блимає весь кадр.
const LIGHT = { strength: 1.1, meters: 13, seconds: 1.3, rise: 0.22 };
const GOLDEN_TURN = Math.PI * (3 - Math.sqrt(5));

export function launchFireworks(stage: EffectStage, show: EffectShow, step: FireworksStep) {
  const floor = stage.findFloor(show.center);
  const firstAt = show.startAt + (show.schedule.impact + step.at) / 1000;
  const tints = [show.colors.body, show.colors.edge, show.colors.core];
  const glowAt = floor.clone().setY(floor.y + step.height);
  for (let shell = 0; shell < step.shells; shell += 1) {
    const turn = shell * GOLDEN_TURN + show.roll();
    const far = step.meters * (shell ? 0.45 + 0.55 * show.roll() : 0);
    const heart = floor.clone().add(new Vector3(Math.sin(turn) * far, step.height * (0.8 + show.roll() * 0.4), Math.cos(turn) * far));
    const burstsAt = firstAt + (shell * step.gapMs) / 1000 + RISE_SECONDS;
    launchRocket(stage, show, floor, heart, burstsAt);
    openShell(stage, show, heart, step.size * (0.8 + show.roll() * 0.35), burstsAt, tints[shell % tints.length]);
    stage.flash.add({ at: glowAt, color: show.colors.core.clone(), strength: LIGHT.strength, meters: LIGHT.meters, bornAt: burstsAt, lasts: LIGHT.seconds, rise: LIGHT.rise, reach: stage.flash.openReach });
  }
}

function launchRocket({ ribbons }: EffectStage, { roll, colors }: EffectShow, floor: Vector3, heart: Vector3, burstsAt: number) {
  const points = [floor, floor.clone().lerp(heart, 0.4), floor.clone().lerp(heart, 0.75), heart] as const;
  ribbons.draw({ mode: "trail", points, bornAt: burstsAt - RISE_SECONDS, travel: RISE_SECONDS, lasts: 0.2, seed: roll(), width: 0.035, jag: 0, dark: 0, glow: 2 }, colors.core, colors.body);
}

/// Іскри розходяться кулею і в кінці шляху падають, тягнучи за собою слід.
function openShell(stage: EffectStage, { roll, colors }: EffectShow, heart: Vector3, radius: number, burstsAt: number, tint: Color) {
  const streaks = STREAKS[stage.base.quality === "light" ? "light" : "high"];
  for (let index = 0; index < streaks; index += 1) {
    const up = 1 - (2 * (index + 0.5)) / streaks;
    const [turn, flat] = [index * GOLDEN_TURN, Math.sqrt(1 - up * up)];
    const way = new Vector3(Math.cos(turn) * flat, up, Math.sin(turn) * flat).multiplyScalar(radius * (0.85 + roll() * 0.3));
    const reach = (share: number, fall: number) => heart.clone().addScaledVector(way, share).setComponent(1, heart.y + way.y * share - fall);
    stage.ribbons.draw({ mode: "trail", points: [heart, reach(0.65, 0), reach(1, FALL_METERS * 0.15), reach(1.1, FALL_METERS)], bornAt: burstsAt, travel: SPREAD_SECONDS, lasts: TAIL_SECONDS * (0.7 + roll() * 0.6), seed: roll(), width: 0.04, jag: 0, dark: 0, glow: 3.2 }, colors.core, tint);
  }
}
