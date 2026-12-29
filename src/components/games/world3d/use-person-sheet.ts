import { useMediaQuery } from "@/hooks/useMediaQuery";
import { listSheetPersIds } from "@/rules/game-room-heroes";
import type { GameSessionView } from "@/server/db/game-sessions";
import { foldSidePanel, useRoomTabStore } from "../room-tabs";
import { useRoomHeroSheetOpener } from "../use-room-hero-sheet";
import type { WorldHudStore } from "./session/world-hud-store";

/// isWide — картка живе в бічній колонці поруч зі світом; на вузькому екрані вона накриває гру, тож відкривається лише кнопкою.
export type PersonSheet = { isWide: boolean; canOpen: (key: string) => boolean; open: (key: string) => void; openPicked: (key: string) => void };
type Input = { view: GameSessionView; hud: WorldHudStore; isFullscreen: boolean; isBeside: boolean; onBeside: (isBeside: boolean) => void };

/// Права ті самі, що й на пласкій мапі: аркуш героя має його власник і майстер, картку істоти — кожен, хто її бачить.
export function usePersonSheet({ view, hud, isFullscreen, isBeside, onBeside }: Input): PersonSheet {
  const isWide = useMediaQuery("lg");
  const openHeroSheet = useRoomHeroSheetOpener(view);
  const findCreature = (key: string) => view.creatures.find(({ id }) => key === `creature:${id}`);
  const findSheetPersId = (key: string) => {
    const persId = view.members.find(({ heroId }) => key === `hero:${heroId}`)?.persId ?? null;
    return persId !== null && listSheetPersIds(view).includes(persId) ? persId : null;
  };
  const show = (key: string) => {
    const persId = findSheetPersId(key);
    hud.setState({ openCardId: findCreature(key)?.id ?? null });
    if (persId !== null) void openHeroSheet(persId);
  };
  return {
    isWide,
    canOpen: (key) => Boolean(findCreature(key)) || findSheetPersId(key) !== null,
    open: (key) => {
      if (isWide) {
        foldSidePanel(false);
        if (isFullscreen) onBeside(true);
      }
      show(key);
    },
    /// Сама собою картка лише змінює те, що вже видно збоку. Згорнутої колонки чи світу на весь екран не чіпає, а гравцеві не підміняє його аркуш чужою істотою.
    openPicked: (key) => {
      if (!isWide || useRoomTabStore.getState().isSideFolded || (isFullscreen && !isBeside)) return;
      if (view.myRole === "GM" || findSheetPersId(key) !== null || findCreature(key)?.creatureKey) show(key);
    },
  };
}
