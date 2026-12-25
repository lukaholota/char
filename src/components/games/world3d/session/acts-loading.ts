import { loadHeroAssets } from "../actors/hero-figure";
import type { WorldBase, WorldExtension } from "./world-extension";

const RETRY_MS = 15_000;

/// Удари й жести довантажуються після першого показаного кадру; доти герой відповідає стійкою.
export function openActsLoading({ quality, hud }: Pick<WorldBase, "quality" | "hud">): WorldExtension {
  const leaving = new AbortController();
  let hasShownFrame = false;
  let restUntil = 0;

  const loadActs = async () => {
    try {
      await (await loadHeroAssets(quality)).loadActs(leaving.signal);
    } catch (error) {
      if (leaving.signal.aborted) return;
      restUntil = performance.now() + RETRY_MS;
      console.error("Рухи дій не завантажилися", error);
    }
  };

  return {
    /// Виклик іде перед малюванням, тож кадр фази ready видно лише на наступному.
    update() {
      if (hasShownFrame) {
        if (performance.now() < restUntil) return false;
        restUntil = Infinity;
        void loadActs();
        return false;
      }
      hasShownFrame = hud.getState().phase === "ready";
      return hasShownFrame;
    },
    dispose: () => leaving.abort(),
  };
}
