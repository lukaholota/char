import { findStart, repeatShots, scheduleEffect } from "@/rules/world3d/spells/effect-timing";
import type { SoundCue } from "../sound/sound-cue";
import type { EffectCue } from "./effect-cue";
import { findVolumeCenter } from "./effect-stage";
import { concealCaster, findCuePresentation, HIT_SHARE } from "./open-effects";

/// Звуки одного показу з відліком від effects.play: кожна ціль звучить у свою мить, промах — без звуку влучання.
export function listCueSounds(event: EffectCue): SoundCue[] {
  const cue = concealCaster(event);
  if (!cue) return [];
  const presentation = findCuePresentation(cue);
  const isMagic = cue.spell !== null;
  const origin = cue.from ?? cue.to;
  const center = cue.volume ? findVolumeCenter(cue.volume) : cue.to;
  const strikes = cue.targets.length && !cue.volume ? repeatShots(presentation, cue.dice, cue.targets).map(({ feet, height, outcome }) => ({ at: feet.clone().setY(feet.y + height * HIT_SHARE), outcome })) : [{ at: center, outcome: null }];
  const { impacts, impact } = scheduleEffect(presentation, strikes.map(({ at }) => origin.distanceTo(at)));
  const isMissed = cue.targets.length > 0 && cue.targets.every(({ outcome }) => outcome === "miss");
  return presentation.sounds.flatMap(({ name, from, at, gain, place, when }): SoundCue[] => {
    if (place === "targets") {
      return strikes.flatMap((strike, index) => (when && (when === "miss") !== (strike.outcome === "miss") ? [] : [{ name, gain, isMagic, at: strike.at, delay: (findStart(from, presentation.windupMs, impacts[index]) + at) / 1000 }]));
    }
    if (when && (when === "miss") !== isMissed) return [];
    return [{ name, gain, isMagic, at: place === "source" ? origin : center, delay: (findStart(from, presentation.windupMs, impact) + at) / 1000 }];
  });
}
