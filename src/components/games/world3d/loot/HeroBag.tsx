"use client";

import { useCallback, useState } from "react";
import { Backpack } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { describeLootName, type BagItem } from "@/rules/world3d/loot";
import type { GameSessionView } from "@/server/db/game-sessions";
import { Stepper, ToolPanel } from "../../MapToolbar";
import { readHeroBag } from "../../world-client";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { HeroChoice } from "./HeroChoice";
import { listLootHeroes } from "./loot-heroes";
import { useLootRead } from "./use-loot-read";

/// holder — скриня, у яку кладуть; без неї річ лягає під ноги або йде іншому героєві.
type Props = { view: GameSessionView; memberId: number; holder?: { nodeId: string; name: string }; session: WorldSession; hud: WorldHudStore };

export function BagControl(props: Props) {
  const [isOpen, setOpen] = useState(false);
  if (isOpen) return <BagPanel {...props} onClose={() => setOpen(false)} />;
  return <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setOpen(true)}><Backpack className="h-4 w-4" aria-hidden />{props.holder ? "Покласти своє" : "Речі"}</Button>;
}

function BagPanel({ view, memberId, holder, session, hud, onClose }: Props & { onClose(): void }) {
  const { world } = session.context;
  const load = useCallback((signal: AbortSignal) => readHeroBag(world, memberId, signal), [world, memberId]);
  const { found, hasFailed, retry } = useLootRead(load);
  const [openKey, setOpenKey] = useState<string | null>(null);
  return (
    <div className="basis-full">
      <ToolPanel title={holder ? `Покласти: ${holder.name}` : "Речі героя"} onClose={onClose}>
        {hasFailed ? <div className="flex items-center gap-2 text-sm text-rose-200"><p role="alert" className="flex-1">Не вдалося прочитати спорядження</p><Button type="button" variant="outline" className="h-11" onClick={retry}>Повторити</Button></div> : null}
        {!found && !hasFailed ? <p className="text-sm text-slate-400">Читаємо спорядження…</p> : null}
        {found && !found.length ? <p className="text-sm text-slate-300">У спорядженні порожньо.</p> : null}
        <ul className="max-h-72 space-y-1 overflow-y-auto overscroll-contain">
          {found?.map((goods) => {
            const key = `${goods.item.kind}:${goods.item.id}`;
            const isOpen = key === openKey;
            return (
              <li key={key} className="rounded-xl border border-white/10">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpenKey(isOpen ? null : key)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-slate-100 hover:bg-white/10">
                  <span className="min-w-0 flex-1">{describeLootName(goods.name, goods.quantity)}</span>
                  {goods.note ? <span className="shrink-0 text-slate-400">{goods.note}</span> : null}
                </button>
                {isOpen ? <BagActions goods={goods} view={view} memberId={memberId} holder={holder} session={session} hud={hud} onDone={() => { setOpenKey(null); retry(); }} /> : null}
              </li>
            );
          })}
        </ul>
      </ToolPanel>
    </div>
  );
}

function BagActions({ goods, view, memberId, holder, session, hud, onDone }: Props & { goods: BagItem; onDone(): void }) {
  const { actors, isBusy } = useStore(hud);
  const others = listLootHeroes(view, actors).filter((hero) => hero.isHere && hero.memberId !== memberId);
  const [asked, setAsked] = useState(1);
  const [toId, setToId] = useState<number | null>(null);
  const quantity = Math.min(asked, goods.quantity);
  const to = others.find((hero) => hero.memberId === toId) ?? others.at(0);
  const base = { actor: { kind: "hero" as const, memberId }, item: goods.item, quantity };
  const act = async (order: Parameters<typeof session.hands.send>[0]) => { if (await session.hands.send(order)) onDone(); };
  return (
    <div className="space-y-2 px-3 pb-3">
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
