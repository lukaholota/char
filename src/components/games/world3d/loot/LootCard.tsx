"use client";

import { useState, type ReactNode } from "react";
import { PackagePlus, Pencil, Trash2 } from "lucide-react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { describeLootName, listLootOf, LOOT_CONSEQUENCE, LOOT_LOOKS, type LootThing, type LootView } from "@/rules/world3d/loot";
import type { GameSessionView } from "@/server/db/game-sessions";
import { Stepper } from "../../MapToolbar";
import { HELPLESS } from "../session/can-lead";
import { isSceneFighting } from "../session/scene-fight";
import type { ThingReach, WorldHudStore } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import { BagControl } from "./HeroBag";
import { HeroChoice } from "./HeroChoice";
import { listLootHeroes, type LootHero } from "./loot-heroes";
import { LootIcon } from "./LootIcon";
import { LootPlacing } from "./LootPlacing";
import { LootTermsFields, readLootTerms } from "./LootTermsFields";

type Props = { view: GameSessionView; thing: LootThing; reach: ThingReach; session: WorldSession; hud: WorldHudStore };

/// Річ на землі або вміст скрині: що це, хто забере і що з цього вийде.
export function LootCard({ view, thing, reach, session, hud }: Props) {
  const { loot, actors, selectedKey } = useStore(hud);
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [isPlacing, setPlacing] = useState(false);
  const isMaster = view.myRole === "GM";
  const isHolder = thing.key === thing.nodeId && !thing.key.startsWith("loot:");
  const items = listLootOf(thing, loot.items);
  const heroes = listLootHeroes(view, actors);
  const takers = heroes.filter(({ canCommand }) => canCommand);
  const taker = takers.find(({ memberId }) => memberId === chosenId) ?? takers.find(({ memberId }) => selectedKey === `hero:${memberId}`) ?? takers.at(0) ?? null;
  const canReach = isMaster || reach === "near";
  if (isPlacing) return <Frame name={thing.name}><LootPlacing view={view} holder={{ nodeId: thing.nodeId, name: thing.name }} session={session} hud={hud} onClose={() => setPlacing(false)} /></Frame>;
  return (
    <Frame name={thing.name}>
      <p className="text-base text-slate-100">{thing.name}</p>
      {!canReach && isHolder && reach !== "helpless" ? <p className="text-sm text-slate-300">Підійдіть, щоб зазирнути всередину.</p> : null}
      {canReach && isHolder && !items.length ? <p className="text-sm text-slate-300">Порожньо</p> : null}
      {taker && (items.length ? canReach || !isHolder : isHolder && canReach && takers.length > 1) ? <HeroChoice label={items.length ? "Хто забирає" : "Хто кладе"} heroes={takers} value={taker.memberId} onChange={setChosenId} /> : null}
      {isHolder && items.length ? <p className="text-sm text-slate-400">Усередині: {items.length}</p> : null}
      <ul aria-label={isHolder ? "Усередині" : "Речі"} className="space-y-2">
        {items.map((item) => <LootRow key={item.id} item={item} isNamed={isHolder} taker={canReach ? taker : null} heroes={heroes} session={session} hud={hud} />)}
      </ul>
      {items.length && canReach && taker ? (
        <div className="space-y-1 text-sm text-slate-400">
          <p>{LOOT_CONSEQUENCE} Щоб узяти, потрібна вільна рука.</p>
          {isSceneFighting() ? <p className="text-gold-200">У бою: одна безкоштовна взаємодія з предметом за хід, далі — дія.</p> : null}
        </div>
      ) : null}
      {canReach && isMaster && !takers.length ? <p className="text-sm text-slate-400">Щоб віддати річ, введіть героя у світ.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        {canReach ? null : reach !== "far" ? <p className="text-sm text-slate-300">{reach === "waiting" ? "Зараз не ваш хід" : HELPLESS}</p> : <Button type="button" className="h-11" onClick={() => session.hands.approach(thing)}>Підійти</Button>}
        {isMaster && isHolder && !view.isArchived ? <Button type="button" variant="outline" className="h-11 gap-2" onClick={() => setPlacing(true)}><PackagePlus className="h-4 w-4" aria-hidden />Покласти з каталогу</Button> : null}
        {isHolder && canReach && taker ? <BagControl key={taker.memberId} view={view} memberId={taker.memberId} holder={{ nodeId: thing.nodeId, name: thing.name }} session={session} hud={hud} /> : null}
      </div>
    </Frame>
  );
}

const Frame = ({ name, children }: { name: string; children: ReactNode }) => (
  <section aria-label={name} className="min-h-0 space-y-2 overflow-y-auto overscroll-contain rounded-2xl bg-slate-950/90 p-3 shadow-xl shadow-black/50 ring-1 ring-white/10">{children}</section>
);

function LootRow({ item, isNamed, taker, heroes, session, hud }: { item: LootView; isNamed: boolean; taker: LootHero | null; heroes: readonly LootHero[]; session: WorldSession; hud: WorldHudStore }) {
  const isBusy = useStore(hud, (state) => state.isBusy);
  const [asked, setAsked] = useState(item.quantity);
  const [isEditing, setEditing] = useState(false);
  const count = Math.min(asked, item.quantity);
  const isShut = !item.canTake || (item.gm === null && taker === null);
  return (
    <li className="space-y-2 rounded-xl border border-white/10 p-2">
      <div className="text-sm">
        {isNamed ? <p className="flex items-center gap-2 text-base text-slate-100"><LootIcon shape={item.shape} />{describeLootName(item.name, item.quantity)}</p> : null}
        <p className="text-slate-400">{describeNotes(item).join(" · ")}</p>
        {item.page ? <a href={item.page} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-arcane-100 underline underline-offset-4">Опис у каталозі</a> : null}
        {item.canTake ? null : <p className="text-gold-200">Майстер лишив це для інших</p>}
        {item.asksGm && item.canTake ? <p className="text-gold-200">Потрібна згода майстра</p> : null}
      </div>
      {taker && !isShut && item.quantity > 1 ? <Stepper label="Скільки взяти" value={`${count} із ${item.quantity}`} canDecrease={count > 1} canIncrease={count < item.quantity} onStep={(step) => setAsked(count + step)} /> : null}
      <div className="flex flex-wrap gap-2">
        {taker && !isShut ? <Button type="button" className="h-11 flex-1" disabled={isBusy} aria-label={`${item.asksGm ? "Попросити" : "Взяти"}: ${item.name}`} onClick={() => void session.hands.send({ kind: "loot-take", actor: { kind: "hero", memberId: taker.memberId }, lootId: item.id, quantity: count })}>{item.asksGm ? "Попросити" : "Взяти"}</Button> : null}
        {item.gm ? <Button type="button" variant="outline" className="h-11 gap-2" aria-expanded={isEditing} aria-label={`Умови: ${item.name}`} onClick={() => setEditing(!isEditing)}><Pencil className="h-4 w-4" aria-hidden />Умови</Button> : null}
        {item.gm ? <Button type="button" variant="outline" className="h-11 w-11 p-0" disabled={isBusy} aria-label={`Прибрати: ${item.name}`} title="Прибрати" onClick={() => void session.hands.send({ kind: "loot-remove", lootId: item.id })}><Trash2 className="h-4 w-4" aria-hidden /></Button> : null}
      </div>
      {isEditing && item.gm ? <LootTermsEditor item={item} gm={item.gm} heroes={heroes} session={session} isBusy={isBusy} onClose={() => setEditing(false)} /> : null}
    </li>
  );
}

function LootTermsEditor({ item, gm, heroes, session, isBusy, onClose }: { item: LootView; gm: NonNullable<LootView["gm"]>; heroes: readonly LootHero[]; session: WorldSession; isBusy: boolean; onClose(): void }) {
  const [terms, setTerms] = useState(() => readLootTerms(item, gm));
  /// Кількість шлемо, лише коли її змінили: поки картка відкрита, стос міг поменшати.
  const save = async () => {
    const { quantity, ...rest } = terms;
    if (await session.hands.send({ kind: "loot-change", lootId: item.id, change: quantity === readLootTerms(item, gm).quantity ? rest : terms })) onClose();
  };
  return (
    <>
      <LootTermsFields terms={terms} heroes={heroes} onChange={setTerms} />
      <Button type="button" className="h-11 w-full" disabled={isBusy} onClick={() => void save()}>Зберегти умови</Button>
    </>
  );
}

const describeNotes = ({ look, shape, nodeId, charges, isUnidentified, gm }: LootView) => [
  LOOT_LOOKS[look],
  shape === "bag" && look !== "bundle" && nodeId === null ? "лежить торбиною" : null,
  charges ? `зарядів ${charges.current} з ${charges.max}` : null,
  isUnidentified ? "не впізнано" : null,
  gm?.isHidden ? "приховано від гравців" : null,
  gm?.needsApproval ? "лише з вашої згоди" : null,
].filter((note): note is string => note !== null);
