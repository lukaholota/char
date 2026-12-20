"use client";

import { Pin } from "lucide-react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Button } from "@/components/ui/button";
import type { CharacterFeatureItem } from "@/lib/actions/pers";
import { FeatureDisplayType } from "@/lib/prisma-enums";

type SheetPins = { byPers: Record<number, string[]>; toggle: (persId: number, key: string) => void };

export const useSheetPins = create<SheetPins>()(persist((set) => ({
  byPers: {},
  toggle: (persId, key) => set(({ byPers }) => {
    const keys = byPers[persId] ?? [];
    return { byPers: { ...byPers, [persId]: keys.includes(key) ? keys.filter((item) => item !== key) : [...keys, key] } };
  }),
}), { name: "sheet-resource-pins" }));

export function findSheetFeatureResourceKey(item: CharacterFeatureItem) {
  return item.usesPoolKey ? `pool:${item.usesPoolKey}` : `feature:${item.key}`;
}

/// Спільний запас показує саму здібність-ресурс («Джерело магії»), а не першу здібність, що його витрачає.
export function findPinnedFeatureItem(items: CharacterFeatureItem[], key: string): CharacterFeatureItem | undefined {
  const matches = items.filter((item) => item.featureId && typeof item.usesPer === "number" && findSheetFeatureResourceKey(item) === key);
  return matches.find((item) => item.displayTypes?.includes(FeatureDisplayType.CLASS_RESOURCE)) ?? matches.find((item) => (item.usePrice ?? 1) <= 1) ?? matches[0];
}

export function PinSheetResource({ persId, resourceKey }: { persId: number; resourceKey: string }) {
  const isPinned = useSheetPins((state) => state.byPers[persId]?.includes(resourceKey) ?? false);
  return (
    <Button variant="ghost" type="button" aria-label="На головній вкладці" aria-pressed={isPinned} title={isPinned ? "Прибрати з головної вкладки" : undefined} className="min-h-11 justify-self-start gap-2 px-2 text-sm text-slate-300 aria-pressed:text-arcane-200" onClick={() => useSheetPins.getState().toggle(persId, resourceKey)}>
      <Pin aria-hidden className={isPinned ? "size-4 fill-current" : "size-4"} />
      {isPinned ? "Закріплено на головній вкладці" : "Закріпити на головній вкладці"}
    </Button>
  );
}
