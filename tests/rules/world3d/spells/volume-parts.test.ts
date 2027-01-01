import { describe, expect, it } from "vitest";
import type { EffectStep } from "@/rules/world3d/spells/effect-steps";
import { fume, shine, whirl } from "@/rules/world3d/spells/presentation-parts";
import { findZoneLook } from "@/rules/world3d/spells/zone-looks";

const findStep = <Kind extends EffectStep["kind"]>(steps: readonly EffectStep[], kind: Kind) => steps.find((step): step is Extract<EffectStep, { kind: Kind }> => step.kind === kind)!;

describe("volumes in one line", () => {
  it.each(["dust", "sand", "snow", "leaves", "fire", "ash"] as const)("a %s funnel carries its debris along the same axis", (matter) => {
    const steps = whirl(matter, "center", 2, 5, 4000, 300);
    const [cloud, swarm] = [findStep(steps, "cloud"), findStep(steps, "swarm")];
    expect(cloud).toMatchObject({ look: "funnel", at: 300, lasts: 4000, tall: 5, meters: 2 });
    expect(swarm).toMatchObject({ course: "funnel", at: cloud.at, lasts: cloud.lasts, height: cloud.tall, meters: cloud.meters, lean: cloud.lean, opensMs: cloud.opensMs });
  });

  it("only burning wind glows on its own", () => {
    expect(findStep(whirl("fire", "center", 2, 5, 4000), "cloud").glow).toBe(1);
    expect(findStep(whirl("sand", "center", 2, 5, 4000), "cloud").glow).toBe(0);
  });

  it("a light shaft comes with its pool and the light on those inside", () => {
    expect(shine("center", 2, 8, 3000, { at: 200 }).map(({ kind, at }) => [kind, at])).toEqual([["cloud", 200], ["wash", 200], ["flash", 200]]);
  });

  it("gas fills the whole zone when asked, and the standing zone keeps the same gas", () => {
    expect(fume("center", null, 2, 5000)).toMatchObject({ look: "gas", meters: null, tall: 2 });
    expect(findZoneLook("RULES_2014", "control-winds").steps).toContainEqual(expect.objectContaining({ kind: "cloud", look: "gas" }));
  });
});
