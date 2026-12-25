import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findWorldPath, type WorldMoveMode } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { ABOVE_BRIDGE, BRIDGE_WIDTH_MM, buildBridgeHall, FLOORS, GALLERY_SIDE, standAt } from "../../fixtures/world3d/bridge-hall";

const space = buildWorldSpace(buildBridgeHall().nodes);
const HALL: Vec3Mm = [-6000, 0, -4000];
const go = (from: Vec3Mm, goal: Vec3Mm, mode: WorldMoveMode) => {
  const result = findWorldPath(space, { from, goal, body: findActorBody("MEDIUM"), mode });
  if (!result.ok) throw new Error(result.reason);
  return result.path;
};

describe("місток, зала й погріб на одній вертикалі", () => {
  it("над тими самими X і Z рівно три підлоги", () => {
    const [x, , z] = standAt(0);
    const inside = space.listSurfaces(x, z).filter(({ y }) => y <= FLOORS[0].y).sort((left, right) => right.y - left.y);
    expect(inside.map(({ y, supportId }) => [y, supportId])).toEqual(FLOORS.map(({ y, supportId }) => [y, supportId]));
  });

  it.each(FLOORS)("пішки доходять саме туди, куди показали: $name", ({ y, supportId }) => {
    const path = go(HALL, standAt(y), "walk");
    expect(path.supportId).toBe(supportId);
    expect(path.points.at(-1)).toEqual(standAt(y));
  });

  it("літун зависає точно над містком без опори, а крізь місток знизу не пролітає", () => {
    const above = go(GALLERY_SIDE, ABOVE_BRIDGE, "fly");
    expect([above.points.at(-1), above.supportId]).toEqual([ABOVE_BRIDGE, null]);
    const around = go(standAt(0), ABOVE_BRIDGE, "fly").points.slice(1, -1);
    expect(around.length).toBeGreaterThan(0);
    for (const [x] of around) expect(Math.abs(x - ABOVE_BRIDGE[0])).toBeGreaterThanOrEqual(BRIDGE_WIDTH_MM / 2 + findActorBody("MEDIUM").radius);
  });
});
