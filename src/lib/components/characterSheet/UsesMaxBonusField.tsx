"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { CharacterFeatureItem } from "@/lib/actions/pers";
import { saveUsesMaxBonus } from "@/lib/actions/uses-max-bonus";
import { USES_MAX_BONUS_LIMIT, findUsesMaxBonusKey } from "@/rules/uses-maximum-bonus";

type Props = { persId: number; feature: CharacterFeatureItem; onSaved: () => void };

/// Максимум понад книжний: «Адепт метамагії», предмет чи рішення майстра.
export function UsesMaxBonusField({ persId, feature, onSaved }: Props) {
  const saved = feature.usesMaxManualBonus ?? 0;
  const [draft, setDraft] = useState(saved);
  const [isSaving, startSaving] = useTransition();
  const key = findUsesMaxBonusKey(feature);
  useEffect(() => setDraft(saved), [saved]);
  if (!key || typeof feature.usesPer !== "number") return null;

  const featBonus = feature.usesMaxFeatBonus ?? 0;
  const bookMaximum = feature.usesPer - featBonus - saved;
  const nextMaximum = Math.max(0, bookMaximum + featBonus + draft);
  const step = (delta: number) => setDraft((value) => Math.max(-USES_MAX_BONUS_LIMIT, Math.min(USES_MAX_BONUS_LIMIT, value + delta)));
  const save = () =>
    startSaving(async () => {
      const result = await saveUsesMaxBonus({ persId, key, bonus: draft });
      if (!result.success) return void toast.error(result.error);
      toast.success(`Максимум: ${nextMaximum}`);
      onSaved();
    });

  return (
    <section aria-labelledby="uses-max-bonus-label" className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id="uses-max-bonus-label" className="text-sm font-semibold text-slate-200">Максимум використань: {nextMaximum}</span>
        <div className="flex items-center gap-1">
          <Button type="button" variant="secondary" size="icon" className="h-11 w-11 sm:h-9 sm:w-9" aria-label="Зменшити бонус до максимуму" onClick={() => step(-1)} disabled={isSaving || draft <= -USES_MAX_BONUS_LIMIT}>
            <Minus className="h-4 w-4" />
          </Button>
          <output aria-live="polite" aria-label="Ваш бонус до максимуму" className="min-w-10 text-center text-base font-bold tabular-nums text-slate-50">
            {draft > 0 ? `+${draft}` : draft}
          </output>
          <Button type="button" variant="secondary" size="icon" className="h-11 w-11 sm:h-9 sm:w-9" aria-label="Збільшити бонус до максимуму" onClick={() => step(1)} disabled={isSaving || draft >= USES_MAX_BONUS_LIMIT}>
            <Plus className="h-4 w-4" />
          </Button>
          {draft !== saved ? (
            <Button type="button" className="ml-1 h-11 sm:h-9" onClick={save} disabled={isSaving}>
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Зберегти"}
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-xs text-slate-400">
        {bookMaximum} за правилами{featBonus > 0 ? ` + ${featBonus} від «Адепта метамагії»` : ""}. Свій бонус — для предмета, сюжету чи рішення майстра.
      </p>
    </section>
  );
}
