import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { burnTongues } from "@/components/games/world3d/effects/stage-flames";
import type { TonguesStep } from "@/rules/world3d/spells/effect-steps";

const BURN: TonguesStep = { kind: "tongues", place: "source", burns: "bright", amount: 12, size: 0.3, spread: 0.2, from: "start", at: 0, lasts: 2000 };

const burn = (step: TonguesStep, isCalm = false) => {
  const stage = { findActor: () => ({ spot: new Vector3(1, 0, 2), figure: { height: 1.8 } }), flames: { light: vi.fn(), wrap: vi.fn() }, sparks: { throw: vi.fn() } };
  const color = new Color("#ffffff");
  const show = { origin: new Vector3(1, 0, 2), startAt: 0, schedule: { impact: 0 }, roll: () => 0.5, colors: { core: color, body: color, dark: color }, isCalm };
  burnTongues(stage as unknown as EffectStage, show as unknown as EffectShow, step);
  return { bodies: stage.flames.wrap.mock.calls.length, tongues: stage.flames.light.mock.calls.length, embers: stage.sparks.throw.mock.calls.length };
};

describe("вогонь на тілі", () => {
  it("ясний огортає тіло одним обʼємом із жаринками, а в спокійному режимі жаринок нема", () => {
    expect(burn(BURN)).toEqual({ bodies: 1, tongues: 0, embers: 12 });
    expect(burn(BURN, true)).toEqual({ bodies: 1, tongues: 0, embers: 0 });
  });

  it("чорний лишається окремими язиками", () => {
    expect(burn({ ...BURN, burns: "black" })).toEqual({ bodies: 0, tongues: 12, embers: 0 });
  });
});
