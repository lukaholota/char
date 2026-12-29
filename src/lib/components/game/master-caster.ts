import type { GameSessionView } from "@/server/db/game-sessions";
import { isWorldOpen } from "./open-room-roll";
import { findOwnSheetPersId } from "./own-sheet-hero";

type CasterView = Pick<GameSessionView, "members" | "myUserId" | "myRole">;

/// Майстер обирає місце закляттю лише у 3D-світі й лише за свого героя, чий лист відкрито; null — нема за кого. Гравцеві (undefined) герой не потрібен: він чаклує, як і завжди.
export function findMasterCaster(view: CasterView): number | null | undefined {
  if (view.myRole !== "GM") return undefined;
  return (isWorldOpen() && findOwnSheetPersId(view)) || null;
}

/// Картка іншого свого героя вибору не показує: закляття належить тому, чий лист його накинув.
export const isCastBy = (cast: { casterPersId?: number }, persId: number | null) => cast.casterPersId === undefined || cast.casterPersId === persId;
