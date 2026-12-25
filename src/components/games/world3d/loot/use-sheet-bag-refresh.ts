import { useEffect, useRef } from "react";
import { useStore } from "zustand";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import type { WorldHudState, WorldHudStore } from "../session/world-hud-store";

/// Подія змінює і речі, і прохання, і приходить двічі: з відповіддю та зі знімком. Перечитати лист досить раз.
const SETTLE_MS = 300;

/// Лист поряд зі світом малює сервер, тож сам він не дізнається, що річ узяли, віддали чи поклали.
export function useSheetBagRefresh(hud: WorldHudStore) {
  const router = useModeRouter();
  const goodsKey = useStore(hud, readGoodsKey);
  const shownKey = useRef<string | null>(null);
  useEffect(() => {
    if (goodsKey === null || goodsKey === shownKey.current) return;
    if (shownKey.current === null) {
      shownKey.current = goodsKey;
      return;
    }
    const timer = setTimeout(() => {
      shownKey.current = goodsKey;
      router.refresh();
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [goodsKey, router]);
}

const readGoodsKey = ({ phase, bagMoves, loot }: WorldHudState): string | null =>
  phase === "ready" ? JSON.stringify([bagMoves, loot.items.map(({ id, quantity }) => [id, quantity]), loot.requests.map(({ id }) => id)]) : null;
