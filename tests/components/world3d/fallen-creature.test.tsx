import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CreatureMotion } from "@/components/games/world3d/creatures/creature-motion";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { CreatureRig } from "@/components/games/world3d/creatures/creature-rig";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";

const GROUND = 0.4;

function standCreature(model: string, slope = 0) {
  const pack = openHeroPack<CreatureFacts>(new Uint8Array(gunzipSync(readFileSync(`public/world3d/creatures/${model}.bin`))).buffer);
  const rig = new CreatureRig(pack);
  const motion = new CreatureMotion(rig, 1, (_x, _y, z) => GROUND + z * slope, 0.3);
  const run = (seconds: number, z = 0) => {
    for (let time = 0; time < seconds; time += 1 / 60) motion.update({ spot: new Vector3(0, GROUND + z * slope, z), yaw: 0, lookAt: null, isAlert: false }, 1 / 60);
  };
  run(1);
  return { rig, motion, run };
}

describe("істота, що впала", () => {
  it.each(["wolf", "bear", "griffon", "drake", "ogre", "myconid"])("лягає на підлогу разом із хвостом і головою: %s", (model) => {
    const { rig, motion, run } = standCreature(model);
    expect(motion.floor).toBeUndefined();
    motion.play("fall");
    run(4);
    expect(motion.floor).toBeCloseTo(GROUND, 1);
    const heightOf = (name: string) => rig.spots[rig.find(name)].y;
    if (model !== "bear") rig.facts.tail.slice(1).forEach((name) => expect(heightOf(name)).toBeLessThan(0.12));
    expect(heightOf("head")).toBeLessThan(rig.rest[rig.find("head")].y * 0.35);
    motion.play("rise");
    run(4);
    expect(motion.floor).toBeUndefined();
  });

  it("на схилі підлоги немає: там тіло лежить похило", () => {
    const { motion, run } = standCreature("wolf", 0.4);
    motion.play("fall");
    run(2);
    expect(motion.floor).toBeUndefined();
  });
});

describe("істота, яку переставили", () => {
  it.each(["wolf", "ogre"])("стоїть на новій опорі з першого ж кадру: %s", (model) => {
    const { rig, motion, run } = standCreature(model, 0.3);
    const settled = rig.spots.map((spot) => spot.y);
    run(1, 1);
    motion.forget();
    run(1 / 60);
    rig.legs.forEach((leg) => expect(rig.spots[leg.paw].y).toBeCloseTo(settled[leg.paw], 1));
    expect(rig.spots[rig.find("chest")].y).toBeCloseTo(settled[rig.find("chest")], 1);
  });
});

describe("істота, збита з ніг", () => {
  /// Найнижча точка тулуба над землею в позі спокою, у метрах моделі.
  const BELLY = { wolf: 0.59, bear: 0.48, griffon: 0.65, drake: 0.37, spider: 0.3 };
  const lowestJoint = (rig: CreatureRig) => Math.min(...rig.legs.flatMap(({ upper, lower, distal, paw }) => [upper, lower, distal, paw].map((bone) => rig.spots[bone].y)));

  it.each(Object.entries(BELLY))("припадає черевом до землі, а суглоби ніг лишаються над нею: %s", (model, belly) => {
    const { rig, motion, run } = standCreature(model);
    const chest = rig.find("chest");
    const standing = rig.spots[chest].y;
    motion.setProne(true, false);
    run(2);
    const dropped = standing - rig.spots[chest].y;
    expect(dropped).toBeGreaterThan(belly * 0.7);
    expect(dropped).toBeLessThan(belly * 1.06);
    expect(lowestJoint(rig)).toBeGreaterThan(0);
    if (model !== "spider") {
      const [first, last] = [rig.facts.tail[0], rig.facts.tail.at(-1)!].map(rig.find);
      expect(rig.spots[last].y).toBeGreaterThan(0);
      expect(rig.spots[last].z).toBeLessThan(rig.spots[first].z);
    }
    motion.setProne(false, false);
    run(2);
    expect(rig.spots[chest].y).toBeCloseTo(standing, 1);
  });

  it("огр стає на коліна й кулак, а підводячи зброю, відривається від землі лише рукою", () => {
    const { rig, motion, run } = standCreature("ogre");
    const [hip, knee] = [rig.legs[0].upper, rig.legs[0].lower];
    const [fist, club] = rig.facts.arms!.map((arm) => rig.find(arm[2]));
    motion.setProne(true, true);
    run(1);
    expect(rig.spots[knee].y).toBeLessThan(0.35);
    expect(rig.spots[knee].y).toBeGreaterThan(0);
    expect(rig.spots[fist].y).toBeLessThan(0.25);
    const kneeling = rig.spots[hip].y;
    motion.play("chop");
    run(0.4);
    expect(rig.spots[club].y).toBeGreaterThan(0.6);
    expect(rig.spots[hip].y).toBeCloseTo(kneeling, 0);
    run(0.5);
    const tip = rig.spots[club].y + new Vector3(0, 0, 1).applyQuaternion(rig.turns[club]).y * 1.15;
    expect(Math.min(tip, rig.spots[club].y)).toBeGreaterThan(0.2);
  });

  it.each(["wolf", "bear", "griffon", "drake", "spider", "ogre", "myconid"])("удар, шлях і непритомність не заганяють ноги під землю: %s", (model) => {
    const { rig, motion, run } = standCreature(model);
    motion.setProne(true, true);
    let [lowest, way] = [Infinity, 0];
    const track = (frames: number, speed = 0) => {
      for (let frame = 0; frame < frames; frame += 1) {
        way += speed / 60;
        run(1 / 60, way);
        lowest = Math.min(lowest, lowestJoint(rig));
      }
    };
    track(120, 0.6);
    motion.play("slash");
    track(90);
    expect(lowest).toBeGreaterThan(0);
    motion.play("fall");
    run(4, way);
    expect(rig.spots[rig.find("chest")].y).toBeGreaterThan(0.05);
  });
});
