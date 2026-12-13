import { useEffect, useState } from "react";
import { getPersSpellKeys } from "@/lib/actions/pers";

/// null — ще вантажиться. Без відповіді сервера каталог працює далі, лише без галочок.
export function useKnownSpellKeys(persId: number | null) {
  const [spellKeys, setSpellKeys] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    if (persId === null) return;
    let isCancelled = false;
    getPersSpellKeys(persId)
      .catch(() => [])
      .then((keys) => {
        if (!isCancelled) setSpellKeys(new Set(keys));
      });
    return () => {
      isCancelled = true;
    };
  }, [persId]);

  return [spellKeys, setSpellKeys] as const;
}
