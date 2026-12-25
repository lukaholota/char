"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { isLootLook, LOOT_LOOKS, LOOT_QUANTITY_LIMIT, type LootLook, type LootView } from "@/rules/world3d/loot";
import { Stepper, SwitchRow } from "../../MapToolbar";
import type { LootHero } from "./loot-heroes";

export type LootTermsDraft = { quantity: number; look: LootLook; disguise: string; isHidden: boolean; isUnidentified: boolean; needsApproval: boolean; allowed: number[] };

export const startLootTerms = (look: LootLook): LootTermsDraft => ({ quantity: 1, look, disguise: "", isHidden: false, isUnidentified: false, needsApproval: false, allowed: [] });
export const readLootTerms = ({ quantity, look, isUnidentified }: LootView, { disguise, isHidden, needsApproval, allowed }: NonNullable<LootView["gm"]>): LootTermsDraft => ({ quantity, look, disguise, isHidden, isUnidentified, needsApproval, allowed });

/// Спільні умови для нової здобичі й тієї, що вже лежить.
export function LootTermsFields({ terms, heroes, onChange }: { terms: LootTermsDraft; heroes: readonly LootHero[]; onChange(terms: LootTermsDraft): void }) {
  const id = useId();
  const change = (part: Partial<LootTermsDraft>) => onChange({ ...terms, ...part });
  const { quantity, look, disguise, allowed } = terms;
  const toggle = (memberId: number) => change({ allowed: allowed.includes(memberId) ? allowed.filter((other) => other !== memberId) : [...allowed, memberId] });
  return (
    <div className="space-y-2">
      <Stepper label="Кількість" value={String(quantity)} canDecrease={quantity > 1} canIncrease={quantity < LOOT_QUANTITY_LIMIT} onStep={(step) => change({ quantity: quantity + step })} />
      <label className="flex items-center gap-2 text-sm text-slate-300">
        <span className="min-w-0 flex-1">Вигляд у світі</span>
        <select value={look} onChange={(event) => isLootLook(event.target.value) && change({ look: event.target.value })} className="h-11 min-w-0 rounded-xl border border-white/15 bg-slate-950 px-2 text-base text-slate-100">
          {Object.entries(LOOT_LOOKS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <SwitchRow label="Приховано від гравців" isChecked={terms.isHidden} onChange={(isHidden) => change({ isHidden })} />
      <SwitchRow label="Невпізнаний предмет" isChecked={terms.isUnidentified} onChange={(isUnidentified) => change({ isUnidentified })} />
      {terms.isUnidentified ? (
        <div className="space-y-1">
          <label htmlFor={`${id}-disguise`} className="text-sm text-slate-300">Що бачать гравці замість назви</label>
          <Input id={`${id}-disguise`} value={disguise} maxLength={80} placeholder="Каблучка з темним каменем" className="h-11 text-base" onChange={(event) => change({ disguise: event.target.value })} />
          <p className="text-sm text-slate-400">Щоб забрати його, гравець проситиме вашої згоди. У листі зʼявиться справжня назва.</p>
        </div>
      ) : <SwitchRow label="Забрати — лише з моєї згоди" isChecked={terms.needsApproval} onChange={(needsApproval) => change({ needsApproval })} />}
      {heroes.length ? (
        <div role="group" aria-label="Кому можна взяти" className="space-y-1">
          <p className="text-sm text-slate-300">Кому можна взяти: {allowed.length ? "лише вибраним" : "усім"}</p>
          <div className="flex flex-wrap gap-1">
            {heroes.map(({ memberId, name }) => (
              <button key={memberId} type="button" aria-pressed={allowed.includes(memberId)} onClick={() => toggle(memberId)} className={cn("min-h-11 rounded-xl border px-3 text-sm", allowed.includes(memberId) ? "border-gold-300/40 bg-gold-300/10 text-gold-200" : "border-white/10 text-slate-300 hover:bg-white/10")}>{name}</button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
