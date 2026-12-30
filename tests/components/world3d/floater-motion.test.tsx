import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { CreatureRig } from "@/components/games/world3d/creatures/creature-rig";
import { FloaterMotion } from "@/components/games/world3d/creatures/floater-motion";

const FRAME = 1 / 60;

function readBeholder(): CreatureFacts {
  const pack = gunzipSync(readFileSync("public/world3d/creatures/beholder.bin"));
  return JSON.parse(pack.subarray(4, 4 + pack.readUInt32LE(0)).toString("utf8"));
}

function wakeBeholder() {
  const rig = new CreatureRig(readBeholder());
  const motion = new FloaterMotion(rig, 1, 0.3);
  const bearing = { spot: new Vector3(), yaw: 0, lookAt: null as Vector3 | null, isAlert: false };
  const live = (seconds: number) => {
    for (let time = 0; time < seconds; time += FRAME) motion.update(bearing, FRAME);
  };
  return { rig, motion, bearing, live };
}

const core = ({ rig }: ReturnType<typeof wakeBeholder>) => rig.spots[rig.find("core")];

/// Наскільки зіниці стебел у середньому відвернуті від цілі.
function measureMiss({ rig }: ReturnType<typeof wakeBeholder>, target: Vector3) {
  const misses = rig.facts.stalks!.map((names) => {
    const tip = rig.find(names[3]);
    const rest = rig.rest[tip].clone().sub(rig.rest[rig.find("core")]).setY(0).normalize().add(new Vector3(0, 0.05, 1.1)).normalize();
    return rest.applyQuaternion(rig.turns[tip]).angleTo(target.clone().sub(rig.spots[tip]));
  });
  return misses.reduce((sum, miss) => sum + miss, 0) / misses.length;
}

describe("тіло бехолдера", () => {
  it("висить і погойдується на місці, не злітаючи й не осідаючи", () => {
    const beholder = wakeBeholder();
    const heights: number[] = [];
    for (let frame = 0; frame < 600; frame += 1) {
      beholder.live(FRAME);
      heights.push(beholder.rig.shift.y);
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(0.04);
    expect(Math.max(...heights.map(Math.abs))).toBeLessThan(0.08);
  });

  it("зводить очі стебел на ціль, коли насторожі", () => {
    const target = new Vector3(2, 0.2, 1);
    const calm = wakeBeholder();
    calm.live(3);
    const alert = wakeBeholder();
    Object.assign(alert.bearing, { lookAt: target, isAlert: true });
    alert.live(3);
    expect(measureMiss(alert, target)).toBeLessThan(measureMiss(calm, target) - 0.3);
  });

  it("убитий падає кулею на землю, а піднятий знову висить", () => {
    const beholder = wakeBeholder();
    beholder.live(1);
    const hanging = core(beholder).y;
    beholder.motion.play("fall");
    beholder.live(3);
    expect(core(beholder).y).toBeLessThan(0.55);
    expect(core(beholder).y).toBeGreaterThan(0.4);
    expect(beholder.motion.floor).toBe(0);
    beholder.motion.play("rise");
    beholder.live(3);
    expect(core(beholder).y).toBeGreaterThan(hanging - 0.1);
    expect(beholder.motion.floor).toBeUndefined();
  });

  it("жодна дія не розтягує стебел і щупалець", () => {
    const beholder = wakeBeholder();
    const { rig, motion, live } = beholder;
    for (const act of ["slash", "cast", "hurt", "fall", "rise"] as const) {
      motion.play(act);
      live(0.4);
      for (const chain of [...rig.facts.stalks!, ...rig.facts.arms!]) {
        const bones = chain.map(rig.find);
        bones.slice(1).forEach((bone, at) => expect(rig.spots[bone].distanceTo(rig.spots[bones[at]])).toBeCloseTo(rig.rest[bone].distanceTo(rig.rest[bones[at]]), 3));
      }
      live(1.6);
    }
  });
});
