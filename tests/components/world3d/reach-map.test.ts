import { expect, it, vi } from "vitest";
import { ReachMap } from "@/components/games/world3d/spell-field";
import type { WorldSpace } from "@/rules/world3d/space";
import type { SpellVolume } from "@/rules/world3d/volumes";

const ball: SpellVolume = { shape: "sphere", origin: [0, 1000, 0], sizeFeet: 20 };
const buildSpace = () => ({ findRayHit: vi.fn(() => null), findWaterTop: () => null }) as unknown as WorldSpace;

it("ту саму зону в тій самій сцені вдруге не міряє, а зміну сцени чи зони помічає", () => {
  const map = new ReachMap(4, 2);
  const space = buildSpace();
  map.measure(space, ball);
  map.measure(space, { ...ball });
  expect(space.findRayHit).toHaveBeenCalledTimes(8);
  map.measure(space, ball, [1000, 1000, 0]);
  expect(space.findRayHit).toHaveBeenCalledTimes(16);
  const rebuilt = buildSpace();
  map.measure(rebuilt, ball, [1000, 1000, 0]);
  expect(rebuilt.findRayHit).toHaveBeenCalledTimes(8);
  map.dispose();
});
