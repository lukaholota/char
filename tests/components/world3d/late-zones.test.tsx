// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { openZones } from "@/components/games/world3d/effects/open-zones";
import { LateEffects } from "@/components/games/world3d/session/late-effects";
import type { WorldBase, WorldContext } from "@/components/games/world3d/session/world-extension";

const { openEffects, player } = vi.hoisted(() => ({ openEffects: vi.fn(), player: { isReady: () => true, standZones: vi.fn(), dispose: vi.fn() } }));
vi.mock("@/components/games/world3d/effects/open-effects", () => ({ openEffects }));
afterEach(() => { vi.resetAllMocks(); });

it("зона, яка вже стояла при вході, зʼявляється сама першим кадром після приїзду ефектів, без нової звірки", async () => {
  openEffects.mockReturnValue(player);
  const wake = vi.fn();
  const effects = new LateEffects({ stage: { scene: { children: [] }, settlePart: vi.fn().mockResolvedValue(undefined) }, wake } as unknown as WorldBase);
  const zones = openZones({ effects, crew: { find: () => null } } as unknown as WorldContext);
  const standing = { id: 4, spell: "cloudkill", anchorKey: null, volume: { shape: "sphere", origin: [0, 0, 0], sizeFeet: 20 } };
  zones.showWorld!({ zones: [standing], actors: [] } as never, {} as never);
  zones.update!(0.1);
  expect(player.standZones).not.toHaveBeenCalled();
  await effects.load();
  expect(wake).toHaveBeenCalledOnce();
  zones.update!(0.1);
  expect(player.standZones).toHaveBeenCalledWith([standing]);
});
