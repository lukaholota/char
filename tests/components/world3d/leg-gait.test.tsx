import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { LegGait } from "@/components/games/world3d/creatures/leg-gait";

const LEG = 1.2;
const FRAME = 1 / 60;
const HOMES = {
  2: [new Vector3(0.35, 0, 0), new Vector3(-0.35, 0, 0)],
  4: [new Vector3(0.2, 0, 0.5), new Vector3(-0.2, 0, 0.5), new Vector3(0.2, 0, -0.5), new Vector3(-0.2, 0, -0.5)],
};

/// Іде рівно вперед від стояння й міряє, як далеко опорна лапа відстає від свого місця та чи зсувається вона по землі.
function walk(legs: 2 | 4, speed: number, seconds: number) {
  const gait = new LegGait(HOMES[legs], LEG, () => 0);
  const stand = { spot: new Vector3(), yaw: 0 };
  gait.step(stand, FRAME);
  let [farthest, slip] = [0, 0];
  for (let time = 0; time < seconds; time += FRAME) {
    const before = gait.feet.map((foot) => ({ at: foot.at.clone(), isPlanted: foot.swing < 0 }));
    stand.spot.z += speed * FRAME;
    gait.step(stand, FRAME);
    gait.feet.forEach((foot, at) => {
      if (foot.swing >= 0) return;
      farthest = Math.max(farthest, Math.abs(foot.at.z - stand.spot.z - foot.home.z) / LEG);
      if (before[at].isPlanted) slip = Math.max(slip, foot.at.distanceTo(before[at].at));
    });
  }
  return { gait, stand, farthest, slip };
}

describe("хода істоти", () => {
  it.each([[2, 1.4], [2, 2.6], [2, 4.2], [4, 1.2], [4, 3], [4, 6]] as const)("%i ноги, %f м/с: лапа стоїть на місці й не лишається позаду навіть на першому кроці", (legs, speed) => {
    const { farthest, slip } = walk(legs, speed, 5);
    expect(slip).toBe(0);
    expect(farthest).toBeLessThan(0.62);
  });

  it("після зупинки лапи повертаються під тіло", () => {
    const { gait, stand } = walk(4, 3, 2);
    for (let time = 0; time < 2; time += FRAME) gait.step(stand, FRAME);
    for (const foot of gait.feet) {
      expect(foot.swing).toBeLessThan(0);
      expect(Math.abs(foot.at.z - stand.spot.z - foot.home.z)).toBeLessThan(LEG * 0.08);
    }
  });
});
