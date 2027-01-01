import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BodyGirth } from "@/components/games/world3d/motion/body-girth";
import type { HeroRig } from "@/components/games/world3d/motion/hero-rig";

/// Рука звисає біля передньої частини стегна; back — як далеко виступає зад.
function clearHand(back: number) {
  const hand = new Vector3(0.3, 0.9, 0.12);
  const spots: Record<string, Vector3> = { upperarm_l: new Vector3(0.25, 1.5, 0), lowerarm_l: new Vector3(0.4, 1.2, 0), hand_l: hand, middle_01_l: hand.clone() };
  let goal = hand;
  const rig = {
    findSpot: (name: string) => spots[name] ?? new Vector3(0, name === "pelvis" ? 0.8 : 1.3, 0),
    findRest: (name: string) => new Vector3(0, name === "pelvis" ? 0.8 : 1.3, 0),
    findTurn: () => new Quaternion(),
    turnBranch: () => {},
    reach: (_upper: string, _lower: string, _end: string, to: Vector3) => { goal = to; },
  } as unknown as HeroRig;
  const outline = [0.3, 0.9, 0, 0, 0.9, 0.15, 0, 0.9, back];
  new BodyGirth(rig, { bones: [{ name: "pelvis", parent: -1 }], body: 3, boneIds: new Array<number>(12).fill(0) }, { joints: [], spots: outline }).clearArm("l", undefined, 0, 1);
  return goal;
}

describe("руки біля великих стегон", () => {
  it("великий зад виводить кисть із боку стегна назовні", () => {
    expect(clearHand(-0.4).x).toBeGreaterThan(0.32);
  });

  it("звичайна фігура лишає руку там, де вона була", () => {
    expect(clearHand(-0.12).x).toBe(0.3);
  });
});
