import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CreatureMotion } from "@/components/games/world3d/creatures/creature-motion";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { CreatureRig } from "@/components/games/world3d/creatures/creature-rig";

const FRAME = 1 / 60;

function readImp(): CreatureFacts {
  const pack = gunzipSync(readFileSync("public/world3d/creatures/imp.bin"));
  return JSON.parse(pack.subarray(4, 4 + pack.readUInt32LE(0)).toString("utf8"));
}

function wakeImp() {
  const rig = new CreatureRig(readImp());
  const motion = new CreatureMotion(rig, 1, () => 0, 0.3);
  const bearing = { spot: new Vector3(), yaw: 0, lookAt: null as Vector3 | null, isAlert: false };
  const find = (name: string) => rig.spots[rig.find(name)];
  const live = (seconds: number, speed = 0, watch?: () => void) => {
    for (let time = 0; time < seconds; time += FRAME) {
      bearing.spot.z += speed * FRAME;
      motion.update(bearing, FRAME);
      watch?.();
    }
  };
  const measureBeat = () => {
    const heights: number[] = [];
    live(2, 0, () => heights.push(find("wing3.L").y - find("chest").y));
    return Math.max(...heights) - Math.min(...heights);
  };
  return { motion, live, find, measureBeat };
}

describe("політ біса", () => {
  it("махає крилами й на місці", () => {
    const imp = wakeImp();
    imp.live(1);
    expect(imp.measureBeat()).toBeGreaterThan(0.05);
  });

  it("летить, а не крокує: ступня лишається під тілом", () => {
    const imp = wakeImp();
    imp.live(2);
    const hanging = imp.find("foot.L").z;
    const strides: number[] = [];
    imp.live(2, 1.5, () => strides.push(imp.find("foot.L").z - hanging));
    expect(Math.max(...strides.map(Math.abs))).toBeLessThan(0.15);
  });

  it("убитий перестає махати й падає", () => {
    const imp = wakeImp();
    imp.live(1);
    const height = imp.find("head").y;
    imp.motion.play("fall");
    imp.live(3);
    expect(imp.find("head").y).toBeLessThan(height - 0.2);
    expect(imp.measureBeat()).toBeLessThan(0.02);
  });
});
