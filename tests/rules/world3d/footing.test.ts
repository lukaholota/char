import { describe, expect, it } from "vitest";
import { addFall, findLostFlight } from "@/rules/world3d/combat/footing";
import type { WorldPath } from "@/rules/world3d/path";
import type { WorldSpace } from "@/rules/world3d/space";

const space = { listAllSurfaces: () => [{ y: 0, supportId: "ground", slope: 0 }, { y: 9000, supportId: "roof", slope: 0 }] } as unknown as WorldSpace;

describe("втрачений політ", () => {
  it("падає на найближчу опору під собою, а не на дах над головою", () => {
    expect(findLostFlight(space, [0, 6096, 0], "fly", 0)).toMatchObject({ at: [0, 0, 0], supportId: "ground", fallMm: 6096, dice: 2 });
  });

  it("не чіпає того, хто ще літає, хто стоїть і хто летів біля самої землі", () => {
    expect(findLostFlight(space, [0, 6096, 0], "fly", 1)).toBeNull();
    expect(findLostFlight(space, [0, 6096, 0], "walk", 0)).toBeNull();
    expect(findLostFlight(space, [0, 100, 0], "fly", 0)).toBeNull();
    expect(findLostFlight({ listAllSurfaces: () => [] } as unknown as WorldSpace, [0, 6096, 0], "fly", 0)).toBeNull();
  });

  it("падіння видно на шляху, але руху воно не коштує", () => {
    const path = { points: [[0, 0, 0], [0, 0, 1000]], climbs: [1], costMm: 1000, lengthMm: 1000, supportId: "ground" } as unknown as WorldPath;
    const fall = findLostFlight(space, [0, 6096, 0], "fly", 0);
    expect(addFall(path, [0, 6096, 0], fall)).toMatchObject({ points: [[0, 6096, 0], [0, 0, 0], [0, 0, 1000]], climbs: [2], costMm: 1000, lengthMm: 7096 });
    expect(addFall(path, [0, 0, 0], null)).toBe(path);
  });
});
