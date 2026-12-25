import { toast } from "sonner";
import { buildLevelFile, buildRoomAssetUrl, type AssetVersion } from "@/rules/world3d/assets/asset-address";
import { offerReopeningOnce } from "@/lib/offline/offer-reopening";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import { buildAssetKey, ModelStore } from "./model-loader";
import { PlacedModels } from "./placed-models";

/// Завантажені моделі в кімнаті: предмети сцени малює сам, а учасникам на полі дає ту саму комору.
export function openPlacedModels({ stage, crew, world, wake }: WorldContext): WorldExtension {
  let isTold = false;
  /// Істота, яку гравець уже не бачить, не видає себе й цим повідомленням.
  const tellStuck = (asset: AssetVersion) => {
    const shown = [...stage.nodes.map((node) => (node.kind === "asset" ? node : null)), ...crew.list().map(({ view }) => view.model)];
    if (isTold || !shown.some((model) => model && buildAssetKey(model) === buildAssetKey(asset))) return;
    isTold = true;
    toast.warning("Частина моделей не завантажилась. Замість них — портрети й коробки, грати можна далі.");
  };
  const store = new ModelStore(stage.shared, (asset, level) => buildRoomAssetUrl(world.sessionId, world.sceneId, asset, buildLevelFile(level)), { onStuck: tellStuck, onCodeLost: offerReopeningOnce });
  const placed = new PlacedModels(stage, store, wake);
  crew.giveModels(store);
  return {
    update: () => {
      placed.update();
      return false;
    },
    dispose: () => {
      placed.dispose();
      store.dispose();
    },
  };
}
