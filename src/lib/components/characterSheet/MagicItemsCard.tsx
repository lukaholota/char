"use client";

import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PersWithRelations } from "@/lib/actions/pers";
import { findAttunementCapacityForPers } from "@/rules/attunement";
import { findPersHouseRules } from "@/lib/logic/pers-house-rules";
import AddMagicItemDialog from "./AddMagicItemDialog";
import { MagicItemRow } from "./MagicItemRow";
import { PersHouseRulesDialog } from "./PersHouseRulesDialog";
import { SheetMagicItemDetails } from "./SheetMagicItemDetails";
import { useMagicItemSelection } from "./useMagicItemSelection";

export function MagicItemsCard({ pers, isReadOnly }: { pers: PersWithRelations; isReadOnly?: boolean }) {
  const itemSelection = useMagicItemSelection(pers);
  const magicItems = itemSelection.links;
  const attunedCount = magicItems.filter((pmi) => pmi.isAttuned).length;
  const attunementCapacity = useMemo(() => findAttunementCapacityForPers(pers, findPersHouseRules(pers).attunementLimit), [pers]);

  return (
    <>
      <Card className="bg-slate-900/50 border-white/10 overflow-hidden">
        <CardHeader className="p-4 flex flex-row items-center justify-between border-b border-white/5 bg-white/5">
          <CardTitle className="text-base font-bold flex items-center gap-2 text-violet-300 uppercase tracking-wider">
            <Sparkles className="w-5 h-5" />
            Магічні предмети
            <AttunementBadge pers={pers} attunedCount={attunedCount} capacity={attunementCapacity} isReadOnly={isReadOnly} />
          </CardTitle>
          {!isReadOnly && <AddMagicItemDialog persId={pers.persId} persName={pers.name} ruleset={pers.ruleset} />}
        </CardHeader>
        <CardContent className="p-2 space-y-0">
          {magicItems.length > 0 ? (
            magicItems.map((pmi) => (
              <MagicItemRow
                key={pmi.persMagicItemId}
                pmi={pmi}
                isRemoving={itemSelection.removingIds.has(pmi.persMagicItemId)}
                onSelect={() => itemSelection.openDetails(pmi.persMagicItemId)}
              />
            ))
          ) : (
            <div className="text-center py-6 text-slate-500 text-sm">Магічні предмети не додані</div>
          )}
        </CardContent>
      </Card>
      {itemSelection.hasOpened && <SheetMagicItemDetails pers={pers} isReadOnly={isReadOnly} selected={itemSelection.selected} open={itemSelection.isOpen} onClose={itemSelection.closeDetails} onDeleted={itemSelection.markDeleted} />}
    </>
  );
}

function AttunementBadge({ pers, attunedCount, capacity, isReadOnly }: { pers: PersWithRelations; attunedCount: number; capacity: number; isReadOnly?: boolean }) {
  const className = `text-xs px-1.5 py-0.5 rounded border normal-case tracking-normal font-normal ${attunedCount >= capacity ? "bg-amber-500/20 text-amber-300 border-amber-500/30" : "bg-white/5 text-slate-400 border-white/10"}`;
  const label = `${attunedCount} / ${capacity}`;
  if (isReadOnly) return <span className={className} title="Налаштовано / Ліміт налаштування">{label}</span>;
  return <PersHouseRulesDialog pers={pers} trigger={<button type="button" className={`${className} min-h-8 hover:bg-white/10`} aria-label={`Налаштовано ${label}. Змінити ліміт налаштування`}>{label}</button>} />;
}
