import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { findCrustLean } from "@/components/games/world3d/lean-crust";
import { toRadians } from "@/rules/world3d/units";
import { openWholePack } from "./open-packs";

const crust = openWholePack("public/world3d/structures", "cave").get("saltGrowth")!;

/// На скільки метрів низ сухого краю висить над землею в найгіршому місці.
function findGap(node: { at: [number, number, number]; yaw: number; scale: number }, findHeight: (x: number, z: number) => number, lean: number): number {
  const place = new Matrix4().makeRotationY(toRadians(node.yaw)).setPosition(node.at[0] / 1000, node.at[1] / 1000, node.at[2] / 1000).multiply(new Matrix4().makeRotationX(lean)).multiply(new Matrix4().makeScale(node.scale, node.scale, node.scale));
  const spots = crust.levels[0]!.getAttribute("position");
  return Math.max(...[-0.7, -0.35, 0, 0.35, 0.7].map((side) => {
    const under = Array.from({ length: spots.count }, (_, index) => new Vector3().fromBufferAttribute(spots, index)).filter(({ x, z }) => Math.abs(x - side) < 0.18 && z < -0.3);
    return Math.min(...under.map((spot) => { const { x, y, z } = spot.applyMatrix4(place); return y - findHeight(x, z); }));
  }));
}

describe("соляна кірка", () => {
  it.each([[0, 1], [65, 0.89], [200, 1.4]])("на рівній підлозі не висить у повітрі (поворот %d, розмір %d)", (yaw, scale) => {
    const node = { at: [3000, 0, -2000] as [number, number, number], yaw, scale };
    const floor = () => 0;
    expect(findGap(node, floor, 0)).toBeGreaterThan(0.05);
    expect(findGap(node, floor, findCrustLean(node, { findHeight: floor }))).toBeLessThan(0.01);
  });
  it("на березі, під який її зроблено, лишається незмінною", () => {
    const shore = (_x: number, z: number) => -0.34 * z;
    expect(findCrustLean({ at: [0, 0, 0], yaw: 0, scale: 1 }, { findHeight: shore })).toBeCloseTo(0, 6);
    expect(findCrustLean({ at: [0, 0, 0], yaw: 0, scale: 1 }, { findHeight: (_x, z) => -0.9 * z })).toBe(0);
  });
  it("нахиляється за своїм поворотом, а не за сторонами світу", () => {
    const shore = (x: number) => -0.34 * x;
    expect(findCrustLean({ at: [0, 0, 0], yaw: 90, scale: 1 }, { findHeight: shore })).toBeCloseTo(0, 6);
    expect(findCrustLean({ at: [0, 0, 0], yaw: 0, scale: 1 }, { findHeight: shore })).toBeLessThan(-0.3);
  });
  it("без землі під собою стоїть, як поставлено", () => {
    expect(findCrustLean({ at: [0, 0, 0], yaw: 0, scale: 1 }, { findHeight: () => null })).toBe(0);
  });
});
