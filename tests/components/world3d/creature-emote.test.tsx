import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Texture, Vector3 } from "three";
import { expect, it } from "vitest";
import { CreatureFigure } from "@/components/games/world3d/creatures/creature-figure";
import type { CreatureFacts } from "@/components/games/world3d/creatures/creature-pack";
import { Herd } from "@/components/games/world3d/creatures/herd";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DYES } from "@/rules/world3d/creatures/creature-dyes";
import { EMOTES } from "@/rules/world3d/emotes";

const FRAME = 1 / 60;
const FAMILIES = ["wolf", "spider", "snake", "ooze", "ogre", "myconid"];

function wakeCreature(model: string) {
  const facts = openHeroPack<CreatureFacts>(new Uint8Array(gunzipSync(readFileSync(`public/world3d/creatures/${model}.bin`))).buffer);
  const herd = new Herd({ facts, shapes: {}, loadNear: null }, {} as SharedUniforms, new Texture());
  const figure = new CreatureFigure(herd, { scale: 1, dyes: Object.values(DYES)[0] }, () => 0, 0.3, "light", () => {});
  const spot = new Vector3();
  const live = (seconds: number, speed = 0) => {
    for (let time = 0; time < seconds; time += FRAME) {
      spot.z += speed * FRAME;
      figure.update({ spot, yaw: 0, speed, lookAt: null, camera: new Vector3(0, 2, 5), cameraPitch: 0 }, new Vector3(), FRAME);
    }
  };
  return { figure, live, isActing: () => figure.motion.acts.isActing };
}

it.each(FAMILIES)("хід перериває кожну емоцію, а на місці вона триває: %s", (model) => {
  const { figure, live, isActing } = wakeCreature(model);
  for (const { act } of EMOTES) {
    figure.play(act);
    live(0.3);
    expect(isActing(), act).toBe(true);
    live(0.2, 1);
    expect(isActing(), act).toBe(false);
    live(0.5);
  }
});

it.each(FAMILIES)("удар і падіння на ходу тривають, навіть одразу після емоції: %s", (model) => {
  const { figure, live, isActing } = wakeCreature(model);
  figure.play("dance");
  live(0.1);
  figure.play("slash");
  live(0.2, 1);
  expect(isActing()).toBe(true);
  figure.play("dance");
  figure.setDown(true, false);
  live(3, 1);
  expect(isActing()).toBe(true);
});

it("перервана емоція згасає плавно, а не зникає за кадр", () => {
  const { figure, live } = wakeCreature("wolf");
  figure.play("rage");
  live(0.6);
  const peak = Math.abs(figure.motion.acts.read("head"));
  live(FRAME, 1);
  const next = Math.abs(figure.motion.acts.read("head"));
  live(0.2, 1);
  expect(peak).toBeGreaterThan(5);
  expect(next).toBeGreaterThan(peak * 0.6);
  expect(figure.motion.acts.read("head")).toBeCloseTo(0);
});
