import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { WorldStage } from "@/components/games/world3d/world-stage";

type Stage = { aimSun: () => void; adaptExposure: (seconds: number) => void };

/// Тінь сонця й витримка кадру для сцени, де будівлі цілі або зрізані, а камера згори або в очах героя.
function readLight({ isWhole, isInEyes }: { isWhole: boolean; isInEyes: boolean }) {
  const rig = new CameraRig();
  if (isInEyes) rig.watchFrom(new Vector3(0, 1.7, 0));
  rig.update(1);
  let reach = 0;
  const post = { exposure: 0, grade: [0, 0, 0, 0] };
  const shared = { uDaylight: { value: 0.6 }, uDeep: { value: 0 }, uHeroFill: { value: 0 }, uFogClear: { value: 0 } };
  const stage: Stage = Object.assign(Object.create(WorldStage.prototype), {
    rig, post, shared, cutaway: { isWhole }, isUnderground: false, isExposureSet: false, deepFill: 0,
    atmosphere: { sky: { at: 20, isNight: false, horizon: [0.7, 0.8, 0.9], zenith: [0.3, 0.5, 0.9], ambient: 0.8, veil: 0 }, aimSun: (_: Vector3, meters: number) => { reach = meters; } },
    volume: { readSky: () => 0.3, readGlow: () => 0.4 },
  });
  stage.aimSun();
  stage.adaptExposure(0.03);
  return { reach, exposure: post.exposure, grade: post.grade.join(" "), deep: shared.uDeep.value, heroFill: shared.uHeroFill.value };
}

describe("світло за поглядом", () => {
  it("редактор показує всі поверхи з тактичної камери: тінь і витримка тактичні", () => {
    expect(readLight({ isWhole: true, isInEyes: false })).toEqual(readLight({ isWhole: false, isInEyes: false }));
    expect(readLight({ isWhole: true, isInEyes: false }).reach).toBeCloseTo(24 * 1.15);
  });

  it("очима героя інше все: тінь, витримка, барви, заповнення темряви й постаті", () => {
    const [eyes, above] = [true, false].map((isInEyes) => readLight({ isWhole: true, isInEyes }));
    for (const name of ["reach", "exposure", "grade", "deep", "heroFill"] as const) expect(eyes[name], name).not.toEqual(above[name]);
  });
});
