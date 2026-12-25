import { InstancedMesh, Scene } from "three";
import { expect, it } from "vitest";
import { openLootMarks } from "@/components/games/world3d/staging/loot-marks";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { LOOT_SHOWN_LIMIT, type LootView } from "@/rules/world3d/loot";
import type { WorldSnapshot } from "@/rules/world3d/protocol";

it.each([LOOT_SHOWN_LIMIT, LOOT_SHOWN_LIMIT + 1])("%i речей на землі не виходять за місце у відеопамʼяті", (count) => {
  const scene = new Scene();
  const marks = openLootMarks({ stage: { scene, cutaway: { isPointHidden: () => false } }, wake: () => {} } as unknown as WorldContext);
  const items = Array.from({ length: count }, (_, id) => ({ id, at: [id * 100, 0, 0], look: "weapon", nodeId: null }) as unknown as LootView);
  marks.showWorld?.({ loot: { items, requests: [] } } as unknown as WorldSnapshot);
  marks.update?.(0);
  const sets = scene.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
  expect(sets.map((set) => [set.count, set.instanceMatrix.count])).toEqual([[LOOT_SHOWN_LIMIT, LOOT_SHOWN_LIMIT], [LOOT_SHOWN_LIMIT, LOOT_SHOWN_LIMIT]]);
  marks.dispose?.();
});
