import { Color, Vector3 } from "three";
import { readBlow } from "@/rules/world3d/combat/impacts";
import type { ReactStep } from "@/rules/world3d/spells/effect-steps";
import type { CrewActor } from "../actors/actor-crew";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";
import { VanishFigure } from "./vanish-figure";

/// Гра вже штовхає тіло в мить удару; здриг від чар іде слідом, інакше один з'їв би другий.
const AFTER_BLOW = 0.06;
const FLINCH = { stop: 0.07, kick: 0.16, bendsFrom: 0.5 };
const SHAKE = { every: 0.19, stop: 0.05, kick: 0.055 };
const SHOVE = { stop: 0.16, kick: 0.6 };
/// Спершу голова відсахується, тоді руки прикривають лице.
const COVERS_AFTER = 0.45;
/// Частка життя, але не довше за повільне розсипання: коротке зникнення не з'їдає саму відсутність.
const VANISH = { share: 0.3, longest: 0.45 };
/// Стільки постатей ховають одразу: рівно стільки ж тіл показ може поставити на їхні місця.
const HIDDEN_AT_ONCE = 6;
const BLACK = new Color(0, 0, 0);
const BRAWL = { acts: ["punch", "slash", "bash"], every: 0.62, stop: 0.08, kick: 0.24 } as const;

export function startleBody(stage: EffectStage, show: EffectShow, step: ReactStep) {
  if (step.motion === "brawl") return setAtEachOther(stage, show, step);
  const spots = listSpots(show, step);
  for (const { at, when } of step.motion === "vanish" ? spots.slice(0, HIDDEN_AT_ONCE) : spots) {
    const actor = stage.findActor(at);
    if (!actor) continue;
    if (step.motion === "vanish") hideBody(stage, show, step, actor, when);
    else if (step.motion === "bend") stage.wait(when, () => stage.base.crew.act(actor.key, "despair", null));
    else if (step.motion === "freeze") stage.wait(when, () => strike(stage, actor, step.lasts / 1000, 0, new Vector3()));
    else if (step.motion === "lift" || step.motion === "sink") {
      if (!show.isCalm) stage.wait(when, () => shiftBody(stage, actor, step));
    } else if (step.motion === "shove" || step.motion === "cover" || step.motion === "swipe") {
      if (!show.isCalm) stage.wait(when + AFTER_BLOW, () => playReaction(stage, show, actor, step));
    } else if (step.motion === "glance") {
      if (!show.isCalm) stage.wait(when, () => stage.base.crew.glance(actor.key, step.strength, step.course, step.lasts / 1000));
    } else if (!show.isCalm && step.motion === "flinch") stage.wait(when + AFTER_BLOW, () => flinch(stage, show, actor, step.strength));
    else if (!show.isCalm) for (let wait = 0; wait < step.lasts / 1000; wait += SHAKE.every) stage.wait(when + wait, () => strike(stage, actor, SHAKE.stop, SHAKE.kick * step.strength, findWay(show, actor).applyAxisAngle(new Vector3(0, 1, 0), Math.round(wait / SHAKE.every) % 2 ? 1.2 : -1.9)));
  }
}

function playReaction(stage: EffectStage, show: EffectShow, actor: CrewActor, { motion, strength }: ReactStep) {
  const { crew } = stage.base;
  if (motion === "swipe") return void crew.act(actor.key, "cut", show.marks[0]?.point ?? null);
  if (motion === "shove") {
    crew.act(actor.key, "hurt", show.origin);
    return strike(stage, actor, SHOVE.stop, SHOVE.kick * strength, findWay(show, actor));
  }
  crew.act(actor.key, "hurtHead", show.origin);
  stage.wait(stage.clock.now.value + COVERS_AFTER, () => crew.act(actor.key, "block", show.origin));
}

/// Кожен бʼє найближчого з інших уражених; самому битися нема з ким.
function setAtEachOther(stage: EffectStage, show: EffectShow, step: ReactStep) {
  const struck = listSpots(show, step).flatMap(({ at, when }) => {
    const actor = stage.findActor(at);
    return actor ? [{ actor, when }] : [];
  });
  struck.forEach(({ actor, when }, index) => {
    const [rival] = struck.filter((other) => other.actor !== actor).sort((a, b) => a.actor.spot.distanceToSquared(actor.spot) - b.actor.spot.distanceToSquared(actor.spot));
    if (!rival || show.isCalm) return;
    for (let swing = 0; swing * BRAWL.every < step.lasts / 1000; swing += 1) {
      stage.wait(when + swing * BRAWL.every + (index % 2) * BRAWL.every * 0.5, () => {
        stage.base.crew.act(actor.key, BRAWL.acts[(swing + index) % BRAWL.acts.length], rival.actor.spot);
        strike(stage, actor, BRAWL.stop, BRAWL.kick * step.strength, rival.actor.spot.clone().sub(actor.spot).setY(0).normalize());
      });
    }
  });
}

/// Зміни лежать у самій постаті, тож повернення живе в stop: його кличуть і кінець показу, і скасування, і прибирання сцени.
function hideBody(stage: EffectStage, show: EffectShow, step: ReactStep, { figure, spot }: CrewActor, when: number) {
  const lasts = step.lasts / 1000;
  const turn = show.isCalm ? 0.001 : Math.min(VANISH.longest, lasts * VANISH.share);
  let body: VanishFigure | null = null;
  stage.follow({
    until: when + lasts,
    step: (now) => {
      const age = now - when;
      if (age < 0) return;
      body ??= new VanishFigure(figure.root, { floor: spot.y, height: figure.height, edge: show.palette.edge, isFromTop: step.course === "down", uniforms: stage.skinUniforms });
      body.hide(Math.min(1, age / turn, (lasts - age) / turn));
    },
    stop: () => body?.dispose(),
  });
}

export function flinch(stage: EffectStage, show: EffectShow, actor: CrewActor, strength: number) {
  if (strength >= FLINCH.bendsFrom) stage.base.crew.act(actor.key, "hurt", show.origin);
  strike(stage, actor, FLINCH.stop, FLINCH.kick * strength, findWay(show, actor));
}

function shiftBody({ base }: EffectStage, { key }: CrewActor, { motion, strength, lasts }: ReactStep) {
  base.crew.raise(key, motion === "sink" ? -strength : strength, lasts / 1000);
  base.wake();
}

/// Спалах від удару гри лишається: чари додають рух, а не кольоровий відблиск.
function strike({ base }: EffectStage, actor: CrewActor, stopSeconds: number, kickMeters: number, way: Vector3) {
  base.crew.strike(actor.key, { stopSeconds, kickMeters, way, tint: findFadingTint(actor) });
  base.wake();
}

/// Новий поштовх починає відлік спалаху спочатку, тож далі передаємо лише те, що від нього лишилося.
function findFadingTint({ blow }: CrewActor) {
  return blow ? blow.tint.clone().multiplyScalar(readBlow(blow.at, blow.stopSeconds).flashShare) : BLACK;
}

function findWay({ origin }: EffectShow, { spot }: CrewActor) {
  const way = new Vector3(spot.x - origin.x, 0, spot.z - origin.z);
  return way.lengthSq() ? way.normalize() : new Vector3(0, 0, 1);
}
