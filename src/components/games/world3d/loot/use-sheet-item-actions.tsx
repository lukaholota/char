import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useItemHandoffStore } from "@/lib/components/game/item-handoff";
import type { HandoffItem } from "@/lib/logic/sheet-item-handoff";
import type { GameSessionView } from "@/server/db/game-sessions";
import { useStore } from "zustand";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { ItemMoves } from "./ItemMoves";
import { listLootHeroes } from "./loot-heroes";

type Room = { view: GameSessionView; session: WorldSession; hud: WorldHudStore };

/// Поки світ відкритий, спорядження в аркуші героя можна покласти на землю чи передати.
export function useSheetItemActions(view: GameSessionView, session: WorldSession | null, hud: WorldHudStore) {
  useEffect(() => {
    if (!session) return;
    useItemHandoffStore.setState({ findActions: ({ persId, onDone, ...goods }) => <SheetItemActions key={`${goods.item.kind}:${goods.item.id}`} view={view} session={session} hud={hud} persId={persId} goods={goods} onDone={onDone} /> });
    return () => useItemHandoffStore.setState({ findActions: null });
  }, [view, session, hud]);
}

function SheetItemActions({ view, session, hud, persId, goods, onDone }: Room & { persId: number; goods: HandoffItem; onDone: () => void }) {
  const router = useRouter();
  const actors = useStore(hud, (state) => state.actors);
  const heroId = view.members.find((member) => member.persId === persId)?.heroId;
  const owner = listLootHeroes(view, actors).find(({ memberId }) => memberId === heroId);
  if (!owner?.canCommand) return null;
  const finish = () => { onDone(); router.refresh(); };
  return (
    <section aria-label="У 3D-сцені" className="space-y-2 rounded-lg border border-white/10 bg-white/5 p-3">
      <ItemMoves goods={goods} view={view} memberId={owner.memberId} session={session} hud={hud} onDone={finish} />
    </section>
  );
}
