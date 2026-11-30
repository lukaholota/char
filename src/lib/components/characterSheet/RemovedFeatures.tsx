"use client";

import { useTransition } from "react";
import { EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { removeFeatureFromSheet, returnFeatureToSheet } from "@/lib/actions/feature-descriptions";
import type { FeatureDescriptionTarget } from "@/lib/logic/feature-descriptions";
import { capturePostHogEvent } from "@/lib/monitoring/posthog-client";
import type { RemovedSheetFeature } from "@/rules/sheet-feature-overrides";

export function RemoveFromSheetButton({ persId, target, name, isDisabled, onRemoved, onReturned }: {
  persId: number;
  target: FeatureDescriptionTarget;
  name: string;
  isDisabled: boolean;
  onRemoved: () => void;
  onReturned: () => void;
}) {
  const [isRemoving, startRemoving] = useTransition();

  const remove = async () => {
    const isConfirmed = await askToConfirm({
      title: `Прибрати «${name}» з листа?`,
      description: "Здібність зникне лише з цього листа й не повернеться після підвищення рівня. Бонуси, які вона вже додає до чисел, лишаться. Повернути можна внизу вкладки здібностей.",
      confirmLabel: "Прибрати",
      isDestructive: true,
    });
    if (!isConfirmed) return;
    startRemoving(async () => {
      const result = await removeFeatureFromSheet({ persId, target, name });
      if (!result.success) return void toast.error(result.error);
      capturePostHogEvent("feature_removed_from_sheet", { kind: target.kind });
      toast(`«${name}» прибрано з листа`, { action: { label: "Повернути", onClick: () => void returnFeature(persId, target, onReturned) } });
      onRemoved();
    });
  };

  return (
    <Button type="button" variant="ghost" className="h-11 gap-2 text-rose-300 hover:text-rose-200 sm:mr-auto sm:h-9" onClick={remove} disabled={isDisabled || isRemoving}>
      {isRemoving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
      Прибрати з листа
    </Button>
  );
}

export function RemovedFeaturesList({ persId, features, onReturned }: { persId: number; features: readonly RemovedSheetFeature[]; onReturned: () => void }) {
  const [isReturning, startReturning] = useTransition();
  if (!features.length) return null;
  return (
    <section aria-labelledby="removed-features-title" className="rounded-lg border border-white/10 p-3">
      <h3 id="removed-features-title" className="text-sm text-slate-400">Прибрані з листа</h3>
      <ul className="mt-1 divide-y divide-white/5">
        {features.map((feature) => (
          <li key={`${feature.target.kind}:${feature.target.refId}`} className="flex items-center justify-between gap-2">
            <span className="min-w-0 break-words text-sm text-slate-300">{feature.name}</span>
            <Button type="button" variant="ghost" className="h-11 shrink-0 sm:h-9" aria-label={`Повернути на лист: ${feature.name}`} disabled={isReturning} onClick={() => startReturning(() => returnFeature(persId, feature.target as FeatureDescriptionTarget, onReturned))}>
              Повернути
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

async function returnFeature(persId: number, target: FeatureDescriptionTarget, onReturned: () => void) {
  const result = await returnFeatureToSheet({ persId, target });
  if (!result.success) return void toast.error(result.error);
  capturePostHogEvent("feature_returned_to_sheet", { kind: target.kind });
  onReturned();
}
