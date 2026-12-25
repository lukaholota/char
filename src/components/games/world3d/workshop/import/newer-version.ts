import { useEffect, useState } from "react";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import type { CampaignAsset } from "@/server/db/world-asset-access";
import { readCampaignModels } from "../../assets/library-client";

const MODELS_CHANGED = "world-models-changed";
/// Полиця моделей і картка фігури відкриті в різних місцях кімнати, тож новина йде через вікно.
export const announceModelChange = () => window.dispatchEvent(new Event(MODELS_CHANGED));

/// Поставлене лишається на своїй версії, доки майстер сам його не оновить. null — новішої немає або сервер не відповів.
export function useNewerVersion(sessionId: number, placed: AssetVersion | null): CampaignAsset | null {
  const [models, setModels] = useState<readonly CampaignAsset[]>([]);
  const assetId = placed?.assetId ?? null;
  useEffect(() => {
    if (assetId === null) return;
    let isCurrent = true;
    const read = () => void readCampaignModels(sessionId).then((next) => isCurrent && setModels(next), () => undefined);
    read();
    window.addEventListener(MODELS_CHANGED, read);
    return () => {
      isCurrent = false;
      window.removeEventListener(MODELS_CHANGED, read);
    };
  }, [sessionId, assetId]);
  return models.find((model) => model.assetId === assetId && model.version > (placed?.version ?? 0)) ?? null;
}
