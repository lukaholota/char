import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { echoLamps } from "@/components/games/world3d/lamp-echo";
import { buildLightVolume } from "@/components/games/world3d/light-volume";
import { EMPTY_RUNTIME, type LightNode } from "@/rules/world3d/nodes";
import { finishSteps } from "@/rules/world3d/movement/steps";

const SIDE = 40;
/// Довга зала заввишки чотири клітинки, поділена суцільною стіною на 30-й. Лампа світить лише біля лівого краю.
const buildHall = () => {
  const grid = { nx: SIDE, ny: 4, nz: 6, min: new Vector3(), solid: new Uint8Array(SIDE * 4 * 6) };
  const lamps = new Float32Array(grid.solid.length * 3);
  grid.solid.forEach((_, cell) => {
    if (cell % SIDE === 30) grid.solid[cell] = 1;
    if (cell % SIDE < 8) lamps.set([0.8, 0.4, 0.2], cell * 3);
  });
  return { grid, lamps };
};
const readAlong = (lamps: Float32Array, x: number) => [...lamps.slice(x * 3, x * 3 + 3)];

describe("відлуння ламп у печері", () => {
  it("доходить туди, де промінь лампи вже скінчився, слабшає з відстанню й тримає її колір", () => {
    const { grid, lamps } = buildHall();
    finishSteps(echoLamps(grid, lamps));
    const [near, far] = [readAlong(lamps, 12), readAlong(lamps, 26)];
    expect(far[0]).toBeGreaterThan(0.01);
    expect(near[0]).toBeGreaterThan(far[0]);
    expect(far[0] / far[2]).toBeCloseTo(4, 1);
  });

  it("не йде крізь стіну, а без ламп темрява лишається темрявою", () => {
    const { grid, lamps } = buildHall();
    finishSteps(echoLamps(grid, lamps));
    expect(readAlong(lamps, 35)).toEqual([0, 0, 0]);
    const dark = new Float32Array(lamps.length);
    finishSteps(echoLamps(grid, dark));
    expect(dark.every((value) => value === 0)).toBe(true);
  });

  it("є лише під землею: у хаті й надворі світло лишається тим самим", () => {
    const lamp: LightNode = { id: "lamp", kind: "light", at: [-9000, 1500, 0], yaw: 0, style: "torch", color: 0xffb060, power: 40, reach: 4000 };
    const readGlow = (isUnderground: boolean) => buildLightVolume([lamp], EMPTY_RUNTIME, { min: new Vector3(-12, 0, -4), max: new Vector3(4, 4, 4) }, { isUnderground, daylight: 0 }).readGlow(-2, 1.5, 0);
    expect(readGlow(true)).toBeGreaterThan(0);
    expect(readGlow(false)).toBe(0);
  });
});
