import { describe, expect, it } from "vitest";
import { breakBehind } from "@/components/games/world3d/water-surface";
import { finishSteps } from "@/rules/world3d/movement/steps";
import type { WaterNode } from "@/rules/world3d/nodes";

const RIVER = { id: "river", kind: "water", style: "river", at: [4000, 0, -2000], yaw: 90, size: [6000, 100, 12_000] } as unknown as WaterNode;
const STEP = 0.3;
const [columns, rows] = [21, 41];
const x = Float32Array.from({ length: columns * rows }, (_, at) => ((at % columns) - 10) * STEP);
const z = Float32Array.from({ length: columns * rows }, (_, at) => (Math.floor(at / columns) - 20) * STEP);
const bank = x.map((across) => 3 - Math.abs(across));

/// Камінь посеред річки або зі зсувом до берега; піна в точках власних осей річки.
function readFoam(reach: number, across = 0) {
  const stone = { x: RIVER.at[0] / 1000, z: RIVER.at[2] / 1000 - across, reach };
  const wake = finishSteps(breakBehind(RIVER, { columns, x, z }, bank, [stone]));
  return (atX: number, atZ: number) => wake[(Math.round(atZ / STEP) + 20) * columns + Math.round(atX / STEP) + 10];
}

describe("піна за каменем", () => {
  it("лежить за течією, рідшає й не доходить до країв річки", () => {
    const foam = readFoam(0.6);
    expect(foam(0, 0.9)).toBeGreaterThan(0.4);
    expect(foam(0, 1.8)).toBeLessThan(foam(0, 0.9));
    expect(foam(0, 3)).toBe(0);
    expect(foam(0, -1.5)).toBe(0);
    expect(foam(2.4, 0.9)).toBe(0);
  });

  it("дрібний камінь води не ламає", () => {
    const foam = readFoam(0.15);
    expect(foam(0, 0.3)).toBe(0);
  });

  it("у тихій воді біля берега слабша, ніж посередині", () => {
    const calm = readFoam(0.6, 2.4)(2.4, 0.9);
    expect(calm).toBeGreaterThan(0);
    expect(calm).toBeLessThan(readFoam(0.6)(0, 0.9) * 0.8);
  });
});
