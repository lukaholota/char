import { Scene } from "three";
import { expect, it, vi } from "vitest";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldDocument, type WorldUnderlay } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { openSight } from "@/components/games/world3d/sight/open-sight";
import { createSharedUniforms } from "@/components/games/world3d/world-material";

/// Сцена без жодного таємного вузла: гравцева проєкція відрізняється хіба що картинкою мапи.
function openWorld(shownTo?: WorldUnderlay["shownTo"]) {
  const underlay = shownTo && { size: [20_000, 10_000], center: [0, 0], y: 0, shownTo };
  const document = { settings: { ...DEFAULT_WORLD_SETTINGS, ...(underlay ? { underlay } : {}) }, nodes: [] } as WorldDocument;
  const navigator = { mode: "eyes" };
  const stage = { shared: createSharedUniforms(), scene: new Scene(), cutaway: { veil: null }, space: {}, show: vi.fn(() => void (stage.space = {})) };
  const crew = { hiddenKey: "hero:1", find: () => null, list: () => [] };
  const view = { myRole: "GM", myUserId: 1, members: [{ heroId: 1, userId: 10 }], creatures: [] };
  const sight = openSight({ stage, navigator, crew, quality: "high", readView: () => view } as unknown as WorldContext);
  sight.showWorld?.({ runtime: EMPTY_RUNTIME, geometryKey: "g", zones: [] } as unknown as WorldSnapshot, document);
  const look = (mode: "eyes" | "free") => {
    stage.show.mockClear();
    navigator.mode = mode;
    sight.update?.(0.1);
    sight.update?.(0.1);
    return stage.show.mock.calls as unknown as [WorldDocument][];
  };
  return { document, look };
}

it.each(["gm", "none"] as const)("картинки «%s» майстер очима героя не бачить, а вийшовши — бачить знову", (shownTo) => {
  const { document, look } = openWorld(shownTo);
  const inEyes = look("eyes");
  expect(inEyes).toHaveLength(1);
  expect(inEyes[0][0].settings).not.toHaveProperty("underlay");
  const back = look("free");
  expect(back).toHaveLength(1);
  expect(back[0][0]).toBe(document);
});

it.each(["all", undefined] as const)("картинка «%s» та сама для всіх, і сцени наново не малюємо", (shownTo) => {
  expect(openWorld(shownTo).look("eyes")).toHaveLength(0);
});
