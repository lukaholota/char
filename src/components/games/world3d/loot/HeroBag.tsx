"use client";

import { useCallback, useState } from "react";
import { Backpack } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeLootName } from "@/rules/world3d/loot";
import type { GameSessionView } from "@/server/db/game-sessions";
import { ToolPanel } from "../../MapToolbar";
import { readHeroBag } from "../../world-client";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { ItemMoves } from "./ItemMoves";
import { LootIcon } from "./LootIcon";
import { useLootRead } from "./use-loot-read";

type Props = { view: GameSessionView; memberId: number; holder: { nodeId: string; name: string }; session: WorldSession; hud: WorldHudStore };

export function BagControl(props: Props) {
  const [isOpen, setOpen] = useState(false);
  if (isOpen) return <BagPanel {...props} onClose={() => setOpen(false)} />;
  return <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setOpen(true)}><Backpack className="h-4 w-4" aria-hidden />Покласти своє</Button>;
}

function BagPanel({ view, memberId, holder, session, hud, onClose }: Props & { onClose(): void }) {
  const { world } = session.context;
  const load = useCallback((signal: AbortSignal) => readHeroBag(world, memberId, signal), [world, memberId]);
  const { found, hasFailed, retry } = useLootRead(load);
  const [openKey, setOpenKey] = useState<string | null>(null);
  return (
    <div className="basis-full">
      <ToolPanel title={`Покласти: ${holder.name}`} onClose={onClose}>
        {hasFailed ? <div className="flex items-center gap-2 text-sm text-rose-200"><p role="alert" className="flex-1">Не вдалося прочитати спорядження</p><Button type="button" variant="outline" className="h-11" onClick={retry}>Повторити</Button></div> : null}
        {!found && !hasFailed ? <p className="text-sm text-slate-400">Читаємо спорядження…</p> : null}
        {found && !found.length ? <p className="text-sm text-slate-300">У спорядженні порожньо.</p> : null}
        <ul className="space-y-1">
          {found?.map((goods) => {
            const key = `${goods.item.kind}:${goods.item.id}`;
            const isOpen = key === openKey;
            return (
              <li key={key} className="rounded-xl border border-white/10">
                <button type="button" aria-expanded={isOpen} onClick={() => setOpenKey(isOpen ? null : key)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-slate-100 hover:bg-white/10">
                  <LootIcon shape={goods.shape} />
                  <span className="min-w-0 flex-1">{describeLootName(goods.name, goods.quantity)}</span>
                  {goods.note ? <span className="shrink-0 text-slate-400">{goods.note}</span> : null}
                </button>
                {isOpen ? <div className="px-3 pb-3"><ItemMoves goods={goods} view={view} memberId={memberId} holder={holder} session={session} hud={hud} onDone={() => { setOpenKey(null); retry(); }} /></div> : null}
              </li>
            );
          })}
        </ul>
      </ToolPanel>
    </div>
  );
}
