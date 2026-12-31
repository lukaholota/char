import { describe, expect, test } from "vitest";
import { listCrackCourses, listReachingCracks, listStrikeSpots } from "@/rules/world3d/spells/ground-courses";

const roll = () => 0.5;
const findEnds = ({ x, z, yaw }: { x: number; z: number; yaw: number }, meters: number) =>
  [-0.5, 0.5].map((share) => Math.hypot(x + Math.sin(yaw) * meters * share, z + Math.cos(yaw) * meters * share));

describe("ground courses", () => {
  test("converging cracks grow toward the center, outward ones away from it", () => {
    for (const crack of listCrackCourses("converge", 5, 8, roll)) {
      const [start, end] = findEnds(crack, 8);
      expect(end).toBeLessThan(1.2);
      expect(start).toBeGreaterThan(8);
    }
    for (const crack of listCrackCourses("outward", 5, 8, roll)) {
      const [start, end] = findEnds(crack, 8);
      expect(start).toBeLessThan(1.2);
      expect(end).toBeGreaterThan(8);
    }
  });

  test("reaching cracks run from the center to under the spot", () => {
    for (const crack of listReachingCracks(3, 4, 3, roll)) {
      const [start, end] = findEnds(crack, crack.meters);
      expect(start).toBeLessThan(0.01);
      expect(Math.abs(end - 5)).toBeLessThan(0.1);
    }
  });

  test("falling rocks land apart and within the spread", () => {
    const spots = listStrikeSpots(4, 3, roll);
    expect(spots).toHaveLength(4);
    spots.forEach((spot, index) => {
      expect(Math.hypot(spot.x, spot.z)).toBeLessThanOrEqual(3.0001);
      spots.slice(index + 1).forEach((other) => expect(Math.hypot(spot.x - other.x, spot.z - other.z)).toBeGreaterThan(1.5));
    });
  });
});
