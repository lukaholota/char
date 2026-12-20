"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Ability } from "@/lib/prisma-enums";
import { attributesUkrFull } from "@/lib/refs/translation";

export const AUTO_ABILITY = "AUTO" as const;
export type AbilityChoice = Ability | typeof AUTO_ABILITY;

export function AbilityField({ label, autoLabel, value, onChange }: { label: string; autoLabel: string; value: AbilityChoice; onChange: (value: AbilityChoice) => void }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={(next) => onChange(next as AbilityChoice)}>
        <SelectTrigger className="bg-white/5 border-white/10" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={AUTO_ABILITY}>{autoLabel}</SelectItem>
          {Object.values(Ability).map((ability) => (
            <SelectItem key={ability} value={ability}>
              {attributesUkrFull[ability as keyof typeof attributesUkrFull] || ability}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
