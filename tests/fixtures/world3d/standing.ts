import { expect } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

/// Точки, задані числами, псуються мовчки, щойно світ переліплять: тест і далі зелений, бо в скелі теж «не видно».
export function expectStandable(space: WorldSpace, points: readonly Vec3Mm[], size = "MEDIUM") {
  const stuck = points.filter((at) => {
    const floor = space.findSurfaceNear(at, 250)?.y;
    return floor === undefined || !space.isBodyClear([at[0], floor, at[2]], findActorBody(size));
  });
  expect(stuck, `точки, де ${size} не стати`).toEqual([]);
}
