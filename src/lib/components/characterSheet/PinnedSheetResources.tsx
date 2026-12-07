"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CharacterFeaturesGroupedResult, PersWithRelations } from "@/lib/actions/pers";
import { CustomFeatureUses } from "./custom/CustomFeaturesSection";
import { findSheetFeatureResourceKey, useSheetPins } from "./sheet-resource-pins";
import type { useSheetFeatureUses } from "./useSheetFeatureUses";

type Props = {
  pers: PersWithRelations;
  groupedFeatures: CharacterFeaturesGroupedResult | null;
  featureUses: ReturnType<typeof useSheetFeatureUses>;
  onPersUpdate: (pers: PersWithRelations) => void;
  isReadOnly?: boolean;
};

export function PinnedSheetResources({ pers, groupedFeatures, featureUses, onPersUpdate, isReadOnly }: Props) {
  const pins = useSheetPins((state) => state.byPers[pers.persId]);
  if (!pins?.length) return null;
  const entries = groupedFeatures ? [...groupedFeatures.actions, ...groupedFeatures.bonusActions, ...groupedFeatures.reactions, ...groupedFeatures.passive] : [];
  const bars = pins.map((key) => {
    const item = entries.find((entry) => entry.featureId && typeof entry.usesPer === "number" && findSheetFeatureResourceKey(entry) === key);
    if (item && item.usesPer !== null && item.usesPer !== undefined) {
      const count = featureUses.getUsesRemaining(item);
      const cost = Math.max(1, item.usePrice ?? 1);
      return (
        <li key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-lg border border-white/10 px-2">
          <span className="min-w-0 text-sm">{item.name}</span>
          <div className="ml-auto flex items-center">
            {isReadOnly ? null : <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Витратити: ${item.name}`} disabled={count < cost} onClick={() => featureUses.spendUses(item)}><Minus aria-hidden className="size-4" /></Button>}
            <output className="text-sm tabular-nums">{count}/{item.usesPer}</output>
            {isReadOnly ? null : <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Повернути: ${item.name}`} disabled={count >= item.usesPer} onClick={() => featureUses.restoreOneUse(item)}><Plus aria-hidden className="size-4" /></Button>}
          </div>
        </li>
      );
    }
    const custom = pers.persCustomFeatures?.find((entry) => `custom:${entry.id}` === key);
    if (!custom || custom.usesMax === null || custom.usesRemaining === null) return null;
    return (
      <li key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 rounded-lg border border-white/10 px-2">
        <span className="min-w-0 text-sm">{custom.name}</span>
        <CustomFeatureUses pers={pers} feature={custom} usesMax={custom.usesMax} usesRemaining={custom.usesRemaining} isReadOnly={isReadOnly} onPersUpdate={onPersUpdate} isCompact />
      </li>
    );
  }).filter(Boolean);
  return bars.length ? <ul aria-label="Закріплені ресурси" className="grid gap-1.5 sm:grid-cols-2">{bars}</ul> : null;
}
