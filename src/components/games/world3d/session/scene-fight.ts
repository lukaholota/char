import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";

/// Хід невидимого сервер віддає як null, тож бій на цій сцені впізнаємо за столом, а не за ходом: інакше відмова виказала б прихованого.
export function isSceneFighting(): boolean {
  const { view } = useGameSessionLiveStore.getState();
  return Boolean(view?.combat && view.combat.sceneId === view.viewedSceneId);
}
