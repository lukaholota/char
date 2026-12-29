import { describe, expect, it } from "vitest";
import { findFrontYaw } from "@/rules/world3d/edit/front";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";

const buildEntrance = (id: string, at: Vec3Mm): WorldNode => ({ id, kind: "zone", at, yaw: 0, size: [6000, 3000, 6000], use: "entrance", name: "Вхід" });

describe("річ лицем до входу", () => {
  it.each<[string, Vec3Mm, number]>([["півночі", [0, 0, -9000], 0], ["півдня", [0, 0, 9000], 180], ["заходу", [-9000, 0, 500], 90], ["сходу", [9000, 0, -500], 270]])("вхід із %s", (_, at, yaw) => {
    expect(findFrontYaw([buildEntrance("in", at)], [0, 0, 0])).toBe(yaw);
  });

  it("з двох входів береться ближчий", () => {
    expect(findFrontYaw([buildEntrance("far", [0, 0, -20_000]), buildEntrance("near", [0, 0, 9000])], [0, 0, 0])).toBe(180);
  });

  it("без входу дивиться на середину між будівлями, а сама чи з однією будівлею відповіді не має", () => {
    const buildHouse = (id: string, at: Vec3Mm) => ({ ...buildEntrance(id, at), use: "interior" }) as WorldNode;
    const houses = [buildHouse("a", [9000, 0, -6000]), buildHouse("b", [9000, 0, 6000])];
    expect(findFrontYaw(houses, [0, 0, 0])).toBe(270);
    expect(findFrontYaw([...houses, buildEntrance("in", [0, 0, 9000])], [0, 0, 0])).toBe(180);
    expect(findFrontYaw(houses.slice(0, 1), [0, 0, 0])).toBeNull();
    expect(findFrontYaw([], [0, 0, 0])).toBeNull();
  });

  it("будинок із двох крил рахується один раз: сам площі не дає, а поруч з іншим не перетягує її до себе", () => {
    const buildWing = (id: string, at: Vec3Mm, group?: string) => ({ ...buildEntrance(id, at), use: "interior", group }) as WorldNode;
    const wings = [buildWing("w1", [9000, 0, -9000], "home"), buildWing("w2", [9000, 0, -4000], "home")];
    expect(findFrontYaw(wings, [0, 0, 0])).toBeNull();
    const square = [...wings, buildWing("b", [-9000, 0, 6500])];
    expect(findFrontYaw(square, [0, 0, -9000])).toBe(180);
    expect(findFrontYaw(square, [0, 0, 9000])).toBe(0);
    expect(findFrontYaw(square, [-1500, 0, 0])).toBe(270);
  });
});
