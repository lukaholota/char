import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { EffectStage, type EffectShow } from "@/components/games/world3d/effects/effect-stage";
import { stageStep } from "@/components/games/world3d/effects/stage-steps";
import type { WashStep } from "@/rules/world3d/spells/effect-steps";
import type { SpellVolume } from "@/rules/world3d/volumes";

const GROUND = 0.2;
const BRIDGE = 3.4;
const STAIR = 0.75;

/// Двір, над його частиною — міст, поруч — сходинка.
const space = { listSurfaces: (x: number, z: number) => [{ y: GROUND * 1000 }, ...(x > 5000 ? [{ y: BRIDGE * 1000 }] : []), ...(z > 5000 ? [{ y: STAIR * 1000 }] : [])] };

function findWashSpot(look: WashStep["look"], point: Vector3, volume: SpellVolume | null = null): Vector3 {
  const show = vi.fn((_: { at: Vector3 }) => undefined);
  const stage = { base: { stage: { space } }, findFloor: EffectStage.prototype.findFloor, findReach: () => null, washes: { show }, flash: { openReach: null } } as unknown as EffectStage;
  const colors = { core: new Color(), body: new Color(), edge: new Color(), dark: new Color() };
  const cast = { startAt: 0, schedule: { impact: 200, flightAt: 100 }, center: point, origin: point, from: point, volume, marks: [{ target: null, point, impactAt: 0.2 }], colors, isCalm: false, roll: () => 0 } as unknown as EffectShow;
  stageStep(stage, cast, { kind: "wash", from: "impact", at: 0, lasts: 2000, look, place: volume ? "center" : "targets", meters: volume ? null : 0.9 });
  expect(show).toHaveBeenCalledTimes(1);
  return show.mock.calls[0][0].at;
}

describe("пляма світла під ціллю", () => {
  it.each([
    { pose: "стоїть", point: new Vector3(1, GROUND + 0.95, 1), floor: GROUND },
    { pose: "велетень", point: new Vector3(1, GROUND + 2.6, 1), floor: GROUND },
    { pose: "лежить", point: new Vector3(1, GROUND + 0.15, 1), floor: GROUND },
    { pose: "у повітрі над двором", point: new Vector3(1, GROUND + 6, 1), floor: GROUND },
    { pose: "на сходинці", point: new Vector3(1, STAIR + 0.95, 6), floor: STAIR },
    { pose: "на мосту", point: new Vector3(6, BRIDGE + 0.95, 1), floor: BRIDGE },
    { pose: "під мостом", point: new Vector3(6, GROUND + 0.95, 1), floor: GROUND },
  ])("$pose: лежить на поверхні під тілом, а не на висоті пояса", ({ point, floor }) => {
    const spot = findWashSpot("pool", point);
    expect(spot.y).toBeCloseTo(floor, 5);
    expect([spot.x, spot.z]).toEqual([point.x, point.z]);
  });

  it("світло на всю зону лишається в центрі зони", () => {
    const point = new Vector3(1, GROUND + 3, 1);
    expect(findWashSpot("pool", point, { shape: "sphere", sizeFeet: 20, origin: [1000, 3200, 1000] }).y).toBeCloseTo(point.y, 5);
  });
});
