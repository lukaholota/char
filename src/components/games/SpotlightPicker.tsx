"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { SpotlightStyle } from "@/rules/token-conditions";
import { SpotlightAura } from "./combat-turn";
import type { SpotlightControl } from "./use-token-conditions";

export const SPOTLIGHT_LABEL = "Підсвітка";

const SPOTLIGHT_OPTIONS: Array<{ style: SpotlightStyle; label: string }> = [
  { style: "glow", label: "Сяйво" },
  { style: "fire", label: "Полумʼя" },
  { style: "arcane", label: "Чари" },
  { style: "frost", label: "Іній" },
  { style: "rays", label: "Промені" },
  { style: "shadow", label: "Тінь" },
  { style: "storm", label: "Блискавка" },
];

/// Повторний дотик до вибраного вигляду гасить підсвітку.
export function SpotlightPicker({ spotlight }: { spotlight: SpotlightControl }) {
  return (
    <div role="group" aria-label={SPOTLIGHT_LABEL} className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-1.5">
      <span className="col-span-full text-sm text-slate-300">{SPOTLIGHT_LABEL}</span>
      {SPOTLIGHT_OPTIONS.map(({ style, label }) => {
        const isChosen = spotlight.style === style;
        return (
          <Button key={style} type="button" variant="outline" aria-pressed={isChosen} onClick={() => spotlight.onChoose(isChosen ? null : style)} className={cn("relative isolate h-11 overflow-hidden px-2.5", style === "glow" && "shadow-[inset_0_0_0.6rem] shadow-arcane-300/60", isChosen && "border-arcane-300 bg-arcane-300/20 text-arcane-100")}>
            <SpotlightAura style={style} isInside />
            <span className="relative">{label}</span>
          </Button>
        );
      })}
    </div>
  );
}
