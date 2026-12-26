import { toast } from "sonner";
import { cancelLeapCast, isLeapOver, useLeapCastStore } from "@/lib/components/game/leap-cast";
import { listenPageLeave } from "@/lib/offline/page-leave";
import type { GameSessionView } from "@/server/db/game-sessions";
import type { WorldContext, WorldExtension } from "../session/world-extension";

export function showOwnCard({ hud, crew, wake }: Pick<WorldContext, "hud" | "crew" | "wake">, own: string) {
  crew.mark({ selectedKey: own });
  hud.setState({ selectedKey: own, plan: null, candidates: null, thing: null, placingKey: null, problem: null });
  wake();
}

/// Заклинання з листа відкриває картку свого героя з вибором місця; з кінцем ходу вибір зникає.
export function openLeapWatch(context: Pick<WorldContext, "hud" | "crew" | "readView" | "findOwnKey" | "wake">): WorldExtension {
  const { hud, readView, findOwnKey } = context;
  let isRestored = false;
  const off = useLeapCastStore.subscribe(({ cast }, before) => {
    if (!cast?.isPicking || before.cast?.isPicking) return;
    const own = findOwnKey();
    if (own) showOwnCard(context, own);
    else cancelLeapCast();
  });
  /// Поки сервер відповідає, герой міг уже перенестися: слот не повертаємо, а вибір місця лишається до кінця ходу.
  const stopListening = listenPageLeave(() => void (hud.getState().isBusy || cancelLeapCast()));
  const review = (view: GameSessionView) => {
    const { cast } = useLeapCastStore.getState();
    if (!cast) return;
    if (cast.roomId !== view.id) return cancelLeapCast();
    if (isLeapOver(cast, view)) {
      cancelLeapCast();
      toast.info(`Хід завершено: «${cast.name}» нікуди не переніс`);
      return;
    }
    const own = findOwnKey();
    if (!isRestored && own) showOwnCard(context, own);
    isRestored ||= own !== null;
  };
  /// Після перезавантаження фігура героя зʼявляється вже зі світом, а не з людьми кімнати.
  return { showPeople: review, showWorld: () => review(readView()), dispose: () => { off(); stopListening(); } };
}
