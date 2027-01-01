import { Vector3 } from "three";
import type { CastPart, EffectPalette, EffectStep } from "@/rules/world3d/spells/effect-steps";
import { findFrontMs, repeatShots, scheduleEffect } from "@/rules/world3d/spells/effect-timing";
import { findDirection } from "@/rules/world3d/volumes";
import { chooseSteps, findPresentation } from "@/rules/world3d/spells/find-presentation";
import { isZoneStep } from "@/rules/world3d/spells/zone-looks";
import { isVolumeFromCaster } from "@/rules/world3d/spells/spatial-profile";
import { createDice } from "../mesh-writer";
import { findFieldReach } from "../spell-field";
import { listCueSounds } from "./cue-sounds";
import type { EffectCue, EffectPlayer, EffectTarget, SustainedAura } from "./effect-cue";
import { EffectStage, findVolumeCenter, readColors, type EffectBase, type EffectShow } from "./effect-stage";
import { stageStep } from "./stage-steps";
import { StandingZones, type StagedCast } from "./standing-zones";
import { SustainedAuras } from "./sustained-auras";

/// Долоня попереду грудей у фігури без рук: портрета чи істоти.
const HAND_REACH = 0.48;
const PALM_FORWARD = 0.15;
const PALM_LIMIT = 1.6;
/// Ближче за це ціль — ти сам або хтось просто над тобою.
const CLOSE_GOAL = 0.5;
/// Куди лягає влучання: тулуб, нижче за груди, з яких чаклують.
export const HIT_SHARE = 0.62;
/// shortcut: переміщення героя ще не знає, що воно чарівне, тож появу позначає перша зупинка за цей час; прибрати, коли крок прийде з точкою призначення.
const ARRIVAL_SECONDS = 10;
const ARRIVAL_METERS = 1.2;
const GUARD_REACH = 0.42;
/// Повз плече: вісь тіла, половина тулуба й трохи повітря.
const MISS_SIDE = 0.5;
const MISS_BEYOND = 2.4;
const CLOSE_MISS = 0.9;
/// Довше за це — уже кидок чи постріл.
const HAND_WEAPON_METERS = 4.2;
const HANDOVER_SECONDS = 1;

export function openEffects(base: EffectBase): EffectPlayer {
  const stage = new EffectStage(base);
  const auras = new SustainedAuras(base, stage.depth, stage.noise);
  const zones = new StandingZones(stage);
  const keepDepth = () => stage.keepDepth(auras.isShown || zones.isShown);
  let raised: { key: string; spell: string | null; until: number; run: StagedCast } | null = null;
  /// Власний показ аури догорає сам, а чинна стає йому на зміну; за короткий останок вона встигає піднятися.
  const findDelay = ({ key, spell }: SustainedAura) => (raised && stage.clock.isBusy && raised.key === key && raised.spell === spell ? Math.max(0, raised.until - stage.clock.now.value - HANDOVER_SECONDS) : 0);
  base.stage.scene.add(...auras.meshes);
  return {
    isReady: () => stage.isWarm,
    prepare: (cue) => {
      if (cue.volume) stage.measureAhead(cue.volume);
      return { windup: findCuePresentation(cue).windupMs / 1000, impact: findImpactSeconds(cue), sounds: listCueSounds(cue) };
    },
    play: (cue) => {
      const caster = cue.from ? stage.findActor(cue.from) : null;
      const isStanding = caster !== null && auras.has(caster.key, cue.spell);
      const isZoned = zones.has(cue);
      const run = playEffect(stage, cue, (step) => (isStanding && isAuraStep(step)) || (isZoned && isZoneStep(cue, step, stage.base.quality === "light")));
      zones.meetCast(cue, run);
      if (caster && !isStanding) raised = { key: caster.key, spell: cue.spell, until: stage.clock.now.value + run.end, run };
      return {
        ...run,
        impact: run.impact + findWaveSeconds(concealCaster(cue) ?? cue),
        cancel: () => {
          run.cancel();
          zones.forgetCast(run);
          if (raised?.run === run) raised = null;
          base.wake();
        },
      };
    },
    sustain: (wanted) => {
      auras.sustain(wanted, findDelay);
      keepDepth();
    },
    standZones: (wanted) => {
      zones.stand(wanted);
      keepDepth();
    },
    update: (seconds) => {
      const isLastingMoving = [auras, zones].map((layer) => layer.update(seconds)).some(Boolean);
      keepDepth();
      return stage.update(seconds) || isLastingMoving;
    },
    clear: () => {
      auras.clear();
      zones.clear();
      stage.clear();
      stage.keepDepth(false);
    },
    dispose: () => {
      zones.clear();
      auras.meshes.forEach((mesh) => mesh.removeFromParent());
      auras.dispose();
      stage.dispose();
    },
  };
}

export const findCuePresentation = (cue: EffectCue) => findPresentation({
  ruleset: cue.ruleset, spell: cue.spell, choice: cue.choice, damageType: cue.damageType, hasVolume: cue.volume !== null, hasFlight: cue.from !== null && (cue.isShot || cue.from.distanceTo(cue.to) > (cue.spell ? 1.2 : HAND_WEAPON_METERS)),
  isHidden: cue.from === null,
  isOwnCast: cue.spell !== null && cue.from !== null && !cue.volume && cue.from.distanceTo(cue.to) < CLOSE_GOAL && cue.targets.every(({ outcome }) => outcome === null),
  isHealing: cue.targets.length > 0 && cue.targets.every(({ outcome }) => outcome === "healed"),
});

/// Нападника не видно: зона, що росте з його рук, вказала б на нього вершиною. null — без цілей показувати нічого.
export function concealCaster(cue: EffectCue): EffectCue | null {
  if (cue.from) return cue;
  if (cue.volume && !isVolumeFromCaster(cue.ruleset, cue.spell, cue.volume.shape)) return cue;
  const [first] = cue.targets;
  return first ? { ...cue, volume: null, to: first.feet.clone().setY(first.feet.y + first.height * HIT_SHARE) } : null;
}

/// Простягнута долоня опускається після замаху: пізніший крок має зʼявитися там, де вона вже є.
const isLaterInHand = (step: EffectStep) => step.from === "impact" && step.at > 0 && "place" in step && step.place === "hand";

/// Аура, що вже стоїть, не потребує другої такої самої поверх себе.
const isAuraStep = (step: EffectStep) => step.kind === "spirits" || (step.kind === "wash" && step.look === "light" && step.meters === null);

function playEffect(stage: EffectStage, event: EffectCue, isShownAlready: (step: EffectStep) => boolean): StagedCast {
  const known = concealCaster(event);
  if (!known) return { impact: 0, end: 0, targetImpacts: {}, cancel: () => undefined, lasting: null, reach: null };
  const presentation = findCuePresentation(known);
  const cue = { ...known, targets: repeatShots(presentation, known.dice, known.targets) };
  const origin = cue.from ?? cue.to;
  const center = cue.volume ? findVolumeCenter(cue.volume) : cue.to;
  const towards = findTowards(stage, origin, cue.volume ? center.clone().add(new Vector3(...findDirection(cue.volume.yaw, cue.volume.pitch)).multiplyScalar(cue.volume.shape === "cone" || cue.volume.shape === "line" ? 1 : 0)) : cue.to);
  const findPalm = () => (cue.from ? findHand(stage, origin, towards, cue.to, presentation.castFrom) : origin);
  const from = findPalm();
  const dice = createDice(cue.seed || 1);
  const isThrown = presentation.steps.some(({ kind }) => kind === "flight");
  const points = cue.targets.length && !cue.volume ? cue.targets.map((target) => (cue.from ? findStrikePoint(target, from, isThrown, dice.roll) : findMarkPoint(target, dice.roll))) : [center];
  const schedule = scheduleEffect(presentation, points.map((point) => from.distanceTo(point)));
  const startAt = stage.clock.now.value;
  const show: EffectShow = {
    cue, schedule, startAt, from, findPalm, findNearby: () => stage.listNearby(origin), origin: origin.clone(), towards, center: center.clone(), volume: cue.volume, reach: cue.volume ? stage.measureReach(cue.volume, startAt + schedule.end / 1000) : null,
    marks: cue.volume ? listVolumeMarks(cue, startAt + schedule.impact / 1000) : points.map((point, index) => ({ target: cue.targets[index] ?? null, point, impactAt: startAt + schedule.impacts[index] / 1000 })),
    palette: presentation.palette, colors: readColors(presentation.palette), roll: dice.roll, isCalm: stage.base.isCalm,
  };
  stage.clock.keepUntil(startAt + schedule.end / 1000 + 0.05);
  const chosen = chooseSteps(presentation, stage.base.quality === "light", stage.base.isCalm).filter((step) => !isShownAlready(step));
  const isArrivalOpen = presentation.recipe === "step" && cue.from !== null && cue.from.distanceTo(cue.to) < CLOSE_GOAL;
  const isAtArrival = (step: EffectStep) => isArrivalOpen && "place" in step && step.place === "center";
  const steps = chosen.filter((step) => !isAtArrival(step));
  /// Поки триває замах, рука ще йде вгору: закляття зривається з того місця, де долоня буде в мить дотику.
  const isHandRising = cue.from !== null && Boolean(stage.findActor(origin)?.figure.findForwardHand?.());
  /// Те, що надалі стоятиме зоною, має власного господаря: зона забирає його до себе цілим.
  const lasting = cue.volume ? stage.openOwner() : null;
  const putStep = (shown: EffectShow, step: EffectStep) => (lasting !== null && isZoneStep(cue, step, stage.base.quality === "light") ? stage.stageFor(lasting, () => stageStep(stage, shown, step)) : stageStep(stage, shown, step));
  const owner = stage.stageShow(() => {
    if (isArrivalOpen) awaitArrival(stage, show, chosen.filter(isAtArrival));
    steps.filter(({ from: moment }) => !isHandRising || moment === "start").forEach((step) => putStep(show, step));
    if (isHandRising) stage.wait(startAt + schedule.flightAt / 1000, () => {
      const released = { ...show, from: findPalm() };
      steps.filter(({ from: moment }) => moment !== "start").forEach((step) => {
        if (presentation.castFrom !== "palm" || !isLaterInHand(step)) return putStep(released, step);
        stage.wait(startAt + (schedule.impact + step.at) / 1000, () => putStep({ ...show, from: findPalm() }, step));
      });
    });
  });
  stage.flush();
  stage.base.wake();
  return {
    impact: schedule.impact / 1000, end: schedule.end / 1000, targetImpacts: listTargetImpacts(show), lasting, reach: show.reach,
    cancel: () => [owner, ...(lasting === null || stage.isHeld(lasting) ? [] : [lasting])].forEach((one) => stage.cancel(one)),
  };
}

/// Кілька снарядів у ту саму ціль: рахуємо перший дотик.
const listTargetImpacts = ({ marks, startAt }: EffectShow) =>
  marks.reduceRight<Record<string, number>>((found, { target, impactAt }) => (target ? { ...found, [target.key]: impactAt - startAt } : found), {});

/// Зникнення видно одразу, а поява — там, де герой справді зупинився.
function awaitArrival(stage: EffectStage, show: EffectShow, steps: readonly EffectStep[]) {
  const actor = stage.findActor(show.origin);
  if (!actor) return;
  const [left, last] = [actor.spot.clone(), actor.spot.clone()];
  const until = show.startAt + ARRIVAL_SECONDS;
  let hasArrived = false;
  stage.clock.keepUntil(until);
  stage.follow({ until, step: (now) => {
    const isMoving = last.distanceToSquared(actor.spot) > 0.0004;
    last.copy(actor.spot);
    if (hasArrived || isMoving || left.distanceTo(last) < ARRIVAL_METERS) return;
    hasArrived = true;
    const center = last.clone().setY(last.y + show.origin.y - left.y);
    const arrived = { ...show, startAt: now - show.schedule.impact / 1000, origin: center, center, from: center };
    stage.wait(now, () => steps.forEach((step) => stageStep(stage, arrived, step)));
    stage.clock.keepUntil(now + (show.schedule.end - show.schedule.impact) / 1000);
  } });
}

/// Куди простягнута рука: до цілі, а для чарів на себе — куди дивиться герой.
function findTowards(stage: EffectStage, origin: Vector3, goal: Vector3): Vector3 {
  const way = goal.clone().sub(origin);
  if (Math.hypot(way.x, way.z) > CLOSE_GOAL) return way.normalize();
  const yaw = stage.findActor(origin)?.yaw ?? 0;
  return new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
}

/// Справжня долоня, якщо простягнута до цілі. Упритул рука не дотягується за ціль: інакше стріла летіла б назад.
function findHand(stage: EffectStage, origin: Vector3, towards: Vector3, goal: Vector3, part?: CastPart): Vector3 {
  const gap = Math.hypot(goal.x - origin.x, goal.z - origin.z);
  const reach = gap > CLOSE_GOAL ? gap / 2 : Infinity;
  const palm = stage.findActor(origin)?.figure.findForwardHand?.(part);
  const forward = palm ? palm.clone().sub(origin).dot(towards) : 0;
  if (palm && forward > PALM_FORWARD && forward < Math.min(reach, PALM_LIMIT)) return palm;
  return origin.clone().addScaledVector(towards, Math.min(HAND_REACH, reach));
}

/// Удар невидимого: влучання на грудях, промах — у землю поряд, з випадкового боку, щоб не вказати на нападника.
function findMarkPoint({ feet, height, outcome }: EffectTarget, roll: () => number): Vector3 {
  if (outcome !== "miss") return feet.clone().setY(feet.y + height * HIT_SHARE);
  const turn = roll() * Math.PI * 2;
  return new Vector3(feet.x + Math.cos(turn) * MISS_SIDE, feet.y + 0.12, feet.z + Math.sin(turn) * MISS_SIDE);
}

/// Кинуте чи випущене летить повз тіло й далі; удар зблизька зупиняє підставлена зброя.
function findStrikePoint({ feet, height, outcome }: EffectTarget, from: Vector3, isThrown: boolean, roll: () => number): Vector3 {
  const chest = feet.clone().setY(feet.y + height * HIT_SHARE);
  if (outcome !== "miss") return chest;
  const way = chest.clone().sub(from);
  const gap = Math.max(way.length(), CLOSE_MISS);
  way.normalize();
  if (!isThrown) return chest.addScaledVector(way, -GUARD_REACH);
  const offset = MISS_SIDE * (gap + MISS_BEYOND) / gap;
  const side = new Vector3(-way.z, 0, way.x).multiplyScalar(roll() > 0.5 ? offset : -offset);
  return chest.add(side).addScaledVector(way, MISS_BEYOND).setY(chest.y + 0.25);
}

/// Політ міряємо від грудей, а не від долоні, і без перельоту промаху, бо замаху ще не було: різниця — соті частки секунди.
export function findImpactSeconds(event: EffectCue): number {
  const cue = concealCaster(event);
  if (!cue) return 0;
  const presentation = findCuePresentation(cue);
  const origin = cue.from ?? cue.to;
  const spots = cue.targets.length && !cue.volume ? repeatShots(presentation, cue.dice, cue.targets).map(({ feet, height }) => feet.clone().setY(feet.y + height * HIT_SHARE)) : [cue.volume ? findVolumeCenter(cue.volume) : cue.to];
  return scheduleEffect(presentation, spots.map((spot) => origin.distanceTo(spot))).impact / 1000 + findWaveSeconds(cue);
}

/// Наслідок показуємо, коли хвиля дійшла до найдальшої цілі: раніше число зʼявилося б над тим, кого ще не зачепило.
const findWaveSeconds = (cue: EffectCue) => Math.max(0, ...cue.targets.map((target) => findWaveDelay(cue, target)));
const findWaveDelay = (cue: EffectCue, { feet }: EffectTarget) => (cue.volume ? findFrontMs(findCuePresentation(cue).steps, feet.distanceTo(new Vector3(...cue.volume.origin).divideScalar(1000)) / findFieldReach(cue.volume)) / 1000 : 0);
const listVolumeMarks = (cue: EffectCue, impactAt: number) => cue.targets.map((target) => ({ target, point: target.feet.clone().setY(target.feet.y + target.height * 0.55), impactAt: impactAt + findWaveDelay(cue, target) }));
