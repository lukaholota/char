import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { buildPose } from "@/components/games/world3d/effects/body-poses";
import { BodyShapes } from "@/components/games/world3d/effects/body-shapes";

describe("wings put up by spells", () => {
  it("beats both wings as mirror images and bends them at the joints", async () => {
    const { facts } = await new BodyShapes("high").load("wings");
    const pose = buildPose("wings", facts, 1, () => 0, 0);
    const read = (age: number) => {
      pose.pose({ age, opens: 1, left: 3, seconds: 0.016, stand: { spot: new Vector3(), yaw: 0 } });
      return ["armL", "foreL", "handL", "handR"].map((name) => pose.rig.spots[pose.rig.find(name)].clone());
    };
    const [raised, lowered] = [read(0.6 + 2.4 * 1.25), read(0.6 + 2.4 * 1.75)];
    const [shoulder, elbow, wrist, mirrored] = raised;
    expect([mirrored.x, mirrored.y]).toEqual([expect.closeTo(-wrist.x), expect.closeTo(wrist.y)]);
    expect(wrist.y).toBeGreaterThan(lowered[2].y + 0.05);
    expect(elbow.clone().sub(shoulder).angleTo(wrist.clone().sub(elbow))).not.toBeCloseTo(lowered[1].clone().sub(lowered[0]).angleTo(lowered[2].clone().sub(lowered[1])), 2);
  });
});
