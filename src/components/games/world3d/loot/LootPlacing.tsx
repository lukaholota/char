"use client";

import { useCallback, useDeferredValue, useEffect, useId, useState } from "react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { LootOffer } from "@/rules/world3d/loot";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { Stepper, ToolPanel } from "../../MapToolbar";
import { searchLoot } from "../../world-client";
import type { WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import type { WorldOrder } from "../session/world-sync";
import { LootSpot } from "../staging/loot-spot";
import { listLootHeroes } from "./loot-heroes";
import { LootIcon } from "./LootIcon";
import { LootTermsFields, startLootTerms, type LootTermsDraft } from "./LootTermsFields";
import { useLootRead } from "./use-loot-read";

const TYPING_PAUSE_MS = 250;
type Props = { view: GameSessionView; holder?: { nodeId: string; name: string }; session: WorldSession; hud: WorldHudStore; onClose(): void };

/// Майстер кладе річ із каталогу: у скриню або на місце, якого торкнувся.
export function LootPlacing({ view, holder, session, hud, onClose }: Props) {
  const [offer, setOffer] = useState<LootOffer | null>(null);
  return (
    <ToolPanel title={holder ? `У «${holder.name}» з каталогу` : "Покласти лут"} onClose={onClose}>
      {offer ? <PlacingTerms key={`${offer.item.kind}:${offer.item.id}`} offer={offer} view={view} holder={holder} session={session} hud={hud} onBack={() => setOffer(null)} onClose={onClose} />
        : <OfferSearch session={session} onPick={setOffer} />}
    </ToolPanel>
  );
}

function OfferSearch({ session, onPick }: { session: WorldSession; onPick(offer: LootOffer): void }) {
  const { world } = session.context;
  const id = useId();
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text]);
  const load = useCallback((signal: AbortSignal) => searchLoot(world, query, signal), [world, query]);
  const { found, hasFailed, retry } = useLootRead(load);
  const offers = useDeferredValue(found);
  return (
    <>
      <label htmlFor={id} className="sr-only">Назва предмета</label>
      <Input id={id} type="search" value={text} placeholder="Назва предмета, зброї чи обладунку" className="h-11 text-base" onChange={(event) => setText(event.target.value)} />
      {hasFailed ? <div className="flex items-center gap-2 text-sm text-rose-200"><p role="alert" className="flex-1">Каталог не відповів</p><Button type="button" variant="outline" className="h-11" onClick={retry}>Повторити</Button></div> : null}
      {!offers && !hasFailed ? <p className="text-sm text-slate-400">Шукаємо…</p> : null}
      {offers && !offers.length ? <p className="text-sm text-slate-300">Нічого не знайдено.</p> : null}
      <ul aria-label="Знайдені предмети" className="max-h-72 space-y-1 overflow-y-auto overscroll-contain">
        {offers?.map((offer) => (
          <li key={`${offer.item.kind}:${offer.item.id}`}>
            <button type="button" onClick={() => onPick(offer)} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-left text-sm text-slate-100 hover:bg-white/10">
              <LootIcon shape={offer.shape} />
              <span className="min-w-0 flex-1">{offer.name}</span>
              {offer.shape === "bag" ? <span className="shrink-0 text-slate-400">торбина</span> : null}
              <span className="shrink-0 text-slate-400">{offer.ruleset === "RULES_2024" ? "2024" : "2014"}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function PlacingTerms({ offer, view, holder, session, hud, onBack, onClose }: Props & { offer: LootOffer; onBack(): void }) {
  const { actors, isBusy } = useStore(hud);
  const [terms, setTerms] = useState<LootTermsDraft>(() => startLootTerms(offer.look));
  const [charges, setCharges] = useState(offer.chargesMax);
  const spot = useLootSpot(session, holder !== undefined);
  const place = async () => {
    if (!holder && !spot) return;
    const order: WorldOrder = { kind: "loot-place", at: spot ? [...spot] : [0, 0, 0], nodeId: holder?.nodeId ?? null, item: offer.item, chargesLeft: charges, ...terms };
    if (await session.hands.send(order)) onClose();
  };
  return (
    <>
      <div className="flex items-center gap-2">
        <LootIcon shape={offer.shape} />
        <p className="min-w-0 flex-1 text-base text-slate-100">{offer.name}</p>
        <Button type="button" variant="outline" className="h-11" onClick={onBack}>Інший предмет</Button>
      </div>
      {charges === null || offer.chargesMax === null ? null : <Stepper label="Зарядів лишилося" value={`${charges} з ${offer.chargesMax}`} canDecrease={charges > 0} canIncrease={charges < offer.chargesMax} onStep={(step) => setCharges(charges + step)} />}
      {offer.shape === "bag" && !holder ? <p className="text-sm text-slate-300">На землі лежатиме торбиною: власної моделі немає.</p> : null}
      <LootTermsFields terms={terms} heroes={listLootHeroes(view, actors)} onChange={setTerms} />
      {holder ? null : <p className="text-sm text-slate-300">{spot ? "Ляже там, де кільце. Торкніться іншого місця, щоб пересунути." : "Торкніться місця, де лежатиме річ."}</p>}
      <Button type="button" className="h-11 w-full" disabled={isBusy || (!holder && !spot)} onClick={() => void place()}>Покласти</Button>
    </>
  );
}

/// Поки вибирають місце, дотики й стрілки у світі належать йому.
function useLootSpot(session: WorldSession, isFixed: boolean): Vec3Mm | null {
  const [spot, setSpot] = useState<Vec3Mm | null>(null);
  useEffect(() => {
    if (isFixed) return;
    const tool = new LootSpot(session.context, setSpot);
    session.takeTool(tool);
    return () => {
      session.takeTool(null);
      tool.dispose();
    };
  }, [session, isFixed]);
  return spot;
}
