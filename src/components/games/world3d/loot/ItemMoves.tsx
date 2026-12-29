"use client";

import { useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import type { HandoffItem } from "@/lib/logic/sheet-item-handoff";
import type { GameSessionView } from "@/server/db/game-sessions";
import { Stepper } from "../../MapToolbar";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { HeroChoice } from "./HeroChoice";
import { listLootHeroes } from "./loot-heroes";

/// holder — скриня, у яку кладуть; без неї річ лягає під ноги або йде іншому героєві.
type Props = { goods: HandoffItem; view: GameSessionView; memberId: number; holder?: { nodeId: string; name: string }; session: WorldSession; hud: WorldHudStore; onDone(): void };

export function ItemMoves({ goods, view, memberId, holder, session, hud, onDone }: Props) {
  const { actors, isBusy } = useStore(hud);
  const others = listLootHeroes(view, actors).filter((hero) => hero.isHere && hero.memberId !== memberId);
  const [asked, setAsked] = useState(1);
  const [toId, setToId] = useState<number | null>(null);
  const quantity = Math.min(asked, goods.quantity);
  const to = others.find((hero) => hero.memberId === toId) ?? others.at(0);
  const base = { actor: { kind: "hero" as const, memberId }, item: goods.item, quantity };
  const act = async (order: Parameters<typeof session.hands.send>[0]) => { if (await session.hands.send(order)) onDone(); };
  return (
    <div className="space-y-2">
      {goods.quantity > 1 ? <Stepper label="Кількість" value={`${quantity} із ${goods.quantity}`} canDecrease={quantity > 1} canIncrease={quantity < goods.quantity} onStep={(step) => setAsked(quantity + step)} /> : null}
      {goods.note ? <p className="text-sm text-gold-200">Зараз {goods.note}: у нового власника цього не буде.</p> : null}
      <Button type="button" variant="outline" className="h-11 w-full" disabled={isBusy} onClick={() => void act({ kind: "loot-drop", ...base, nodeId: holder?.nodeId ?? null })}>{holder ? "Покласти сюди" : "Покласти на землю"}</Button>
      {!holder && to ? (
        <>
          <HeroChoice label="Отримає" heroes={others} value={to.memberId} onChange={setToId} />
          <Button type="button" className="h-11 w-full" disabled={isBusy} onClick={() => void act({ kind: "loot-give", ...base, toMemberId: to.memberId })}>Передати</Button>
        </>
      ) : null}
    </div>
  );
}
