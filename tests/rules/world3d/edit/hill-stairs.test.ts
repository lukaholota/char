import { describe, expect, it } from "vitest";
import { layHillStairs } from "@/rules/world3d/edit/hill-stairs";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { findPaintCode, type StairsNode, type TerrainNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";

/// Схил крутіший, ніж ходять ногами: висота росте так само швидко, як відстань на схід.
const slope = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 16, cell: 1000, findHeight: (x) => Math.max(0, Math.min(8000, x)), findPaint: () => "grass" });
const plan = (points: Vec3Mm[]) => ({ points, width: 1200, material: "fieldstone" as const, hasRail: false });
let count = 0;
const makeId = (kind: string) => `${kind}-${++count}`;

function lay(points: Vec3Mm[], nodes: WorldNode[] = slope) {
  const laid = layHillStairs(nodes, plan(points), makeId);
  if ("trouble" in laid) throw new Error(laid.trouble.short);
  const put = laid.edits.put ?? [];
  return { flights: put.filter((node): node is StairsNode => node.kind === "stairs"), tiles: put.filter((node): node is TerrainNode => node.kind === "terrain") };
}

describe("сходи по схилу", () => {
  /// Навскоси: по дузі вгору й убік, щоб вистачило довжини.
  const zigzag: Vec3Mm[] = [[-2000, 0, -6000], [3000, 0, 4000], [9000, 8000, -4000]];
  const slopeAlong = (flight: StairsNode) => flight.size[1] / flight.size[2];

  it("лягають маршами від підніжжя догори, і кожен можна пройти ногами", () => {
    const { flights } = lay(zigzag);
    expect(flights.length).toBeGreaterThan(5);
    for (const flight of flights) expect(slopeAlong(flight)).toBeLessThan(0.85);
    expect(flights.reduce((total, flight) => total + flight.size[1], 0)).toBeGreaterThanOrEqual(8000);
    expect(new Set(flights.map((flight) => flight.group))).toEqual(new Set(["Сходи по схилу 1"]));
  });

  it("під маршами земля сідає на хід і стає щебенем", () => {
    const { flights, tiles } = lay(zigzag);
    const ground = slope.map((tile) => tiles.find(({ id }) => id === tile.id) ?? tile);
    for (const flight of flights) {
      const [x, y, z] = placeLocal(flight.at, flight.yaw, [0, flight.size[1] / 2, flight.size[2] / 2]);
      const height = findGroundHeight(ground, x, z)!;
      expect(height).toBeLessThanOrEqual(y);
      expect(y - height).toBeLessThan(500);
    }
    expect(tiles.some((tile) => tile.paint.includes(findPaintCode("gravel")))).toBe(true);
  });

  it("навпростець по кручі не кладе, а пояснює чому", () => {
    expect(layHillStairs(slope, plan([[0, 0, 0], [8000, 8000, 0]]), makeId)).toMatchObject({ trouble: { short: "Занадто круто" } });
    expect(layHillStairs(slope, plan([[-9000, 0, 0], [-5000, 0, 0]]), makeId)).toMatchObject({ trouble: { short: "Тут рівно, сходи не потрібні" } });
    expect(layHillStairs(slope, plan([[0, 0, 0], [40_000, 0, 0]]), makeId)).toMatchObject({ trouble: { short: "Сходи виходять за край землі" } });
  });
});
