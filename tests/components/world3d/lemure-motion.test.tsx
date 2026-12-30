import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { CreatureRig } from "@/components/games/world3d/creatures/creature-rig";
import { LemureMotion } from "@/components/games/world3d/creatures/lemure-motion";

const FRAME = 1 / 60;

function readLemure(): CreatureFacts {
  const pack = gunzipSync(readFileSync("public/world3d/creatures/lemure.bin"));
  return JSON.parse(pack.subarray(4, 4 + pack.readUInt32LE(0)).toString("utf8"));
}

function wakeLemure() {
  const rig = new CreatureRig(readLemure());
  const motion = new LemureMotion(rig, 1, () => 0, 0.3);
  const bearing = { spot: new Vector3(), yaw: 0, lookAt: null as Vector3 | null, isAlert: false };
  const live = (seconds: number) => {
    for (let time = 0; time < seconds; time += FRAME) motion.update(bearing, FRAME);
  };
  const find = (name: string) => rig.spots[rig.find(name)];
  return { rig, motion, live, find };
}

describe("тіло лемура", () => {
  it("руки гребуть і на місці", () => {
    const lemure = wakeLemure();
    const reaches: number[] = [];
    for (let frame = 0; frame < 600; frame += 1) {
      lemure.live(FRAME);
      reaches.push(lemure.find("hand.L").distanceTo(lemure.find("core")));
    }
    expect(Math.max(...reaches) - Math.min(...reaches)).toBeGreaterThan(0.02);
  });

  it("убитий осідає головою до калюжі, а піднятий знову стоїть", () => {
    const lemure = wakeLemure();
    lemure.live(1);
    const standing = lemure.find("head").y;
    lemure.motion.play("fall");
    lemure.live(3);
    expect(lemure.find("head").y).toBeLessThan(standing - 0.25);
    expect(lemure.find("hand.L").y).toBeGreaterThan(-0.05);
    lemure.motion.play("rise");
    lemure.live(3);
    expect(lemure.find("head").y).toBeGreaterThan(standing - 0.1);
  });

  it("жодна дія не розтягує рук", () => {
    const lemure = wakeLemure();
    const { rig, motion, live } = lemure;
    for (const act of ["slash", "cast", "hurt", "fall", "rise"] as const) {
      motion.play(act);
      live(0.4);
      for (const chain of rig.facts.arms!) {
        const bones = chain.map(rig.find);
        bones.slice(1).forEach((bone, at) => expect(rig.spots[bone].distanceTo(rig.spots[bones[at]])).toBeCloseTo(rig.rest[bone].distanceTo(rig.rest[bones[at]]), 2));
      }
      live(1.6);
    }
  });
});
