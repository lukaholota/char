import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useGameSessionLiveStore } from "./game-session-live-store";

type SeatedView = Pick<GameSessionView, "members" | "myUserId">;

/// Свій герой, чий лист відкрито. Лист чужого героя (майстер дивиться гравця) не рахується.
export function findOwnSheetPersId(view: SeatedView | null, sheetPersId = useSheetPersStore.getState().pers?.persId): number | undefined {
  if (!view || sheetPersId === undefined) return undefined;
  return view.members.some(({ userId, persId }) => userId === view.myUserId && persId === sheetPersId) ? sheetPersId : undefined;
}

export function useOwnSheetPersId(): number | undefined {
  const sheetPersId = useSheetPersStore((state) => state.pers?.persId);
  return useGameSessionLiveStore((state) => findOwnSheetPersId(state.view, sheetPersId));
}
