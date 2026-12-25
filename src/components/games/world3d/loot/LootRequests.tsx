"use client";

import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { describeLootName, LOOT_CONSEQUENCE, type LootRequestView } from "@/rules/world3d/loot";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { useSheetBagRefresh } from "./use-sheet-bag-refresh";

/// Чужа рука нічого не перекладає без згоди: майстер відповідає на прохання, гравець — на подарунок.
export function LootRequests({ session, hud }: { session: WorldSession; hud: WorldHudStore }) {
  const { loot, isBusy } = useStore(hud);
  useSheetBagRefresh(hud);
  if (!loot.requests.length) return null;
  const answer = (requestId: number, isAccepted: boolean) => void session.hands.send({ kind: "loot-answer", requestId, isAccepted });
  return (
    <ul aria-label="Прохання про речі" className="max-h-48 shrink-0 space-y-1 overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90 p-2 ring-1 ring-gold-300/30">
      {loot.requests.map((request) => (
        <li key={request.id} className="flex flex-wrap items-center gap-2 px-1 text-sm">
          <p className="min-w-0 flex-1 basis-40 text-slate-100">{describeRequest(request)}</p>
          {request.canAccept ? <Button type="button" className="h-11" disabled={isBusy} onClick={() => answer(request.id, true)}>{request.kind === "give" ? "Прийняти" : "Дозволити"}</Button> : null}
          <Button type="button" variant="outline" className="h-11" disabled={isBusy} onClick={() => answer(request.id, false)}>{request.canAccept ? "Відмовити" : "Скасувати"}</Button>
          {request.canAccept && request.kind === "give" ? <p className="basis-full text-slate-400">{LOOT_CONSEQUENCE}</p> : null}
        </li>
      ))}
    </ul>
  );
}

export function describeRequest({ kind, name, quantity, fromName, toName, canAccept }: LootRequestView): string {
  const goods = describeLootName(name, quantity);
  if (kind === "give") return canAccept ? `${fromName ?? "Герой"} передає: ${goods}. Отримає ${toName}` : `${goods} → ${toName}: чекаємо згоди`;
  return canAccept ? `${toName} хоче взяти: ${goods}` : `${goods}: чекаємо згоди майстра`;
}
