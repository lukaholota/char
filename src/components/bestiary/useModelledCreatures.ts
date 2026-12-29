"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchModelledCreatureKeys } from "@/lib/catalog-reads";
import type { CreatureIndexEntry } from "@/lib/bestiary-index";

export const MODEL_FILTER_PARAM = "model3d";

/// Сторінка бестіарію статична, тож право на 3D зʼясовується вже в браузері. Без права або без звʼязку фільтра немає, і адреса з ним списку не звужує.
export function useModelledCreatures({ isWanted, isCatalog }: { isWanted: boolean; isCatalog: boolean }) {
  const [keys, setKeys] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (!isCatalog) return;
    let isStale = false;
    fetchModelledCreatureKeys()
      .then((list) => {
        if (!isStale) setKeys(list && new Set(list));
      })
      .catch((error: unknown) => console.error("Не вдалося дізнатися, які істоти мають 3D-модель", error));
    return () => {
      isStale = true;
    };
  }, [isCatalog]);

  const matches = useCallback((entry: CreatureIndexEntry) => !isWanted || !keys || keys.has(entry.key), [isWanted, keys]);
  return { isOffered: keys !== null, isOn: isWanted && keys !== null, matches };
}
