import type { SkinStep } from "@/rules/world3d/spells/effect-steps";
import type { EffectShow, EffectStage } from "./effect-stage";
import { listSpots } from "./stage-spots";
import { VeilFigure } from "./veil-figure";

const FADE_SHARE = 0.18;

export function changeSkin(stage: EffectStage, show: EffectShow, step: SkinStep) {
  const lasts = step.lasts / 1000;
  const opens = show.isCalm ? 0.01 : step.opensMs / 1000;
  for (const { at, when } of listSpots(show, step)) {
    const actor = stage.findActor(at);
    if (!actor) continue;
    const seed = show.roll();
    let skin: VeilFigure | null = null;
    stage.follow({
      until: when + lasts,
      step: (now) => {
        const age = now - when;
        if (age < 0) return;
        skin ??= new VeilFigure(actor.figure.root, actor.spot.y, actor.figure.height, step.palette ?? show.palette, undefined, { step, seed, isCalm: show.isCalm, uniforms: stage.skinUniforms });
        skin.wear(Math.min(1, age / opens), Math.min(1, (1 - age / lasts) / FADE_SHARE));
      },
      stop: () => skin?.dispose(),
    });
  }
}
