import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CreatureArms } from "@/components/games/world3d/creatures/creature-arms";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { CreatureRig } from "@/components/games/world3d/creatures/creature-rig";

const ARMS = ["L", "R"].map((side) => ["upperarm", "forearm", "hand"].map((name) => `${name}.${side}`));
const BONES = [
  { name: "hips", parent: -1, at: [0, 1, 0] },
  ...ARMS.flatMap(([upper, fore, hand], at) => {
    const side = at ? -1 : 1;
    return [{ name: upper, parent: 0, at: [side * 0.32, 1.33, 0] }, { name: fore, parent: at * 3 + 1, at: [side * 0.43, 1.02, -0.02] }, { name: hand, parent: at * 3 + 2, at: [side * 0.5, 0.69, 0.07] }];
  }),
];
const FLOOR = 0.2;

function lieDown(limp: number) {
  const rig = new CreatureRig({ family: "biped", bones: BONES, legs: [] } as unknown as CreatureFacts);
  const arms = new CreatureArms(rig, ARMS);
  rig.clear();
  rig.turnRoot(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -1.53));
  rig.shift.set(0, FLOOR - 0.78, 0);
  arms.write((channel) => (channel === "limp" ? limp : 0), { alert: 0, moving: 0, phase: 0, breath: 0 });
  rig.solve();
  arms.lay(limp, FLOOR);
  return rig;
}

describe("руки двоногої істоти", () => {
  it.each(ARMS)("лежачи спирається на підлогу ліктем і кистю, а не тоне: %s", (upper, fore, hand) => {
    const rig = lieDown(1);
    const [shoulder, elbow, wrist] = [upper, fore, hand].map((name) => rig.spots[rig.find(name)]);
    for (const spot of [elbow, wrist]) {
      expect(spot.y).toBeGreaterThan(FLOOR + 0.03);
      expect(spot.y).toBeLessThan(FLOOR + 0.15);
    }
    const rest = [upper, fore, hand].map((name) => rig.rest[rig.find(name)]);
    expect(shoulder.distanceTo(elbow)).toBeCloseTo(rest[0].distanceTo(rest[1]), 5);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(rest[1].distanceTo(rest[2]), 5);
    const palm = rig.turns[rig.find(hand)];
    // Ліва кисть розкрита долонею вгору, права лягає кулаком на бік.
    if (hand === "hand.L") expect(new Vector3(1, 0, 0).applyQuaternion(palm).y).toBeLessThan(-0.9);
    else expect(new Vector3(0, 0, 1).applyQuaternion(palm).y).toBeCloseTo(0.11, 2);
  });

  it("стоячи не чіпає пози", () => {
    const standing = lieDown(0);
    const before = standing.spots.map((spot) => spot.clone());
    standing.solve();
    standing.spots.forEach((spot, bone) => expect(spot.distanceTo(before[bone])).toBeLessThan(1e-9));
  });
});
