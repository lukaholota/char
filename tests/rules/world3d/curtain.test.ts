import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { EMPTY_RUNTIME, type WallNode, type WallOpening, type WorldRuntime } from "@/rules/world3d/nodes";
import { BLOCKS_EFFECT, BLOCKS_MOVE, BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const buildSpace = (opening: Partial<WallOpening>, runtime: WorldRuntime = EMPTY_RUNTIME) => {
  const wall: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 300], material: "plaster", openings: [{ id: "window", kind: "window", at: 0, width: 1800, height: 2400, sill: 0, ...opening }] };
  return buildWorldSpace([wall], runtime);
};
const isClear = (space: ReturnType<typeof buildSpace>, blocks: number, height = 1500) => space.isRayClear([100, height, -1500], [100, height, 1500], blocks);
const DRAWN = { hasCurtain: true, isCurtained: true } as const;
const runCurtain = (state: "open" | "drawn"): WorldRuntime => ({ ...EMPTY_RUNTIME, curtains: { "wall:window": state } });

describe("штора на вікні", () => {
  it.each([["зачинене", {}], ["відчинене", { isOpen: true as const }]])("%s вікно: запнута закриває погляд від підвіконня до верху", (_, window) => {
    for (const height of [20, 1500, 2380]) {
      expect(isClear(buildSpace(window), BLOCKS_SIGHT, height)).toBe(true);
      expect(isClear(buildSpace({ ...window, ...DRAWN }), BLOCKS_SIGHT, height)).toBe(false);
    }
  });

  it("не заступає проходу й не спиняє ефекту крізь відчинене вікно", () => {
    const space = buildSpace({ isOpen: true, ...DRAWN });
    const middle: Vec3Mm = [100, 10, 0];
    expect(space.isBodyClear(middle, findActorBody("MEDIUM"))).toBe(true);
    expect(isClear(space, BLOCKS_EFFECT)).toBe(true);
  });

  it.each([["зачинене", {}], ["відчинене", { isOpen: true as const }], ["на засуві", { isBarred: true as const }]])("%s вікно: рух і ефект зі шторою такі самі, як без неї", (_, window) => {
    const listPassed = (opening: Partial<WallOpening>) => {
      const space = buildSpace(opening);
      return [20, 1500, 2380].flatMap((height) => [isClear(space, BLOCKS_MOVE, height), isClear(space, BLOCKS_EFFECT, height), space.isBodyClear([100, height, 0], findActorBody("SMALL"))]);
    };
    expect(listPassed({ ...window, ...DRAWN })).toEqual(listPassed(window));
  });

  it("стан гри переважає початковий, а без штори нічого не важить", () => {
    expect(isClear(buildSpace(DRAWN, runCurtain("open")), BLOCKS_SIGHT)).toBe(true);
    expect(isClear(buildSpace({ hasCurtain: true }, runCurtain("drawn")), BLOCKS_SIGHT)).toBe(false);
    expect(isClear(buildSpace({}, runCurtain("drawn")), BLOCKS_SIGHT)).toBe(true);
    expect(isClear(buildSpace({ kind: "door", isOpen: true, ...DRAWN }), BLOCKS_SIGHT)).toBe(true);
  });
});
