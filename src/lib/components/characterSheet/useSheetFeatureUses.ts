"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { spendFeatureUse, restoreFeatureUse } from "@/lib/actions/feature-uses";
import type { CharacterFeatureItem, CharacterFeaturesGroupedResult } from "@/lib/actions/pers";
import { useLatestMutation } from "@/hooks/useLatestMutation";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { createOperationId } from "@/lib/offline/queue";
import type { FeatureUseDirection } from "@/lib/offline/operations";

export function useSheetFeatureUses(persId: number, groupedFeatures: CharacterFeaturesGroupedResult | null, isReadOnly?: boolean, onResourcesChanged?: () => void) {
  const router = useRouter();
  const { commitOperation } = useOfflineQueue();
  const [usesOverrideByKey, setUsesOverrideByKey] = useState<Record<string, number | null>>({});
  const [usesOverrideByPoolKey, setUsesOverrideByPoolKey] = useState<Record<string, number | null>>({});
  const { startMutation, finishMutation } = useLatestMutation();

  useEffect(() => {
    setUsesOverrideByKey({});
    setUsesOverrideByPoolKey({});
  }, [groupedFeatures, persId]);

  const getUsesRemaining = (item: CharacterFeatureItem) => {
    if (item.usesPoolKey) {
      const pooled = usesOverrideByPoolKey[item.usesPoolKey];
      if (typeof pooled === "number") return pooled;
    }
    const overridden = usesOverrideByKey[item.key];
    if (typeof overridden === "number") return overridden;
    // If no override, use actual value from item.
    // If item value is null (not in DB yet), default to max uses (usesPer).
    return item.usesRemaining ?? item.usesPer ?? 0;
  };

  const getMutationKey = (item: CharacterFeatureItem) => item.usesPoolKey ? `pool:${item.usesPoolKey}` : `feature:${item.key}`;

  const bumpMutationVersion = (item: CharacterFeatureItem) => {
    const mutationKey = getMutationKey(item);
    return { mutationKey, version: startMutation(mutationKey) };
  };

  const applyOptimisticRemaining = (
    item: CharacterFeatureItem,
    updater: (current: number, max: number) => number
  ) => {
    const max = Math.max(0, Number(item.usesPer ?? 0));

    if (item.usesPoolKey) {
      setUsesOverrideByPoolKey((prev) => {
        const current = typeof prev[item.usesPoolKey as string] === "number"
          ? (prev[item.usesPoolKey as string] as number)
          : (item.usesRemaining ?? item.usesPer ?? 0);

        return {
          ...prev,
          [item.usesPoolKey as string]: Math.max(0, Math.min(max, updater(current, max))),
        };
      });
      return;
    }

    setUsesOverrideByKey((prev) => {
      const current = typeof prev[item.key] === "number"
        ? (prev[item.key] as number)
        : (item.usesRemaining ?? item.usesPer ?? 0);

      return {
        ...prev,
        [item.key]: Math.max(0, Math.min(max, updater(current, max))),
      };
    });
  };

  const applyServerRemaining = (item: CharacterFeatureItem, usesRemaining: number | null) => {
    if (item.usesPoolKey) {
      setUsesOverrideByPoolKey((prev) => ({ ...prev, [item.usesPoolKey as string]: usesRemaining }));
      return;
    }

    setUsesOverrideByKey((prev) => ({ ...prev, [item.key]: usesRemaining }));
  };

  const spendUses = (item: CharacterFeatureItem, amount?: number) => {
    if (isReadOnly || !item.featureId) return;
    const cur = getUsesRemaining(item);
    const cost = amount ?? Math.max(1, Number(item.usePrice ?? 1));
    if (typeof cur !== "number" || cur < cost) return;

    applyOptimisticRemaining(item, (current) => current - cost);
    const { mutationKey, version } = bumpMutationVersion(item);

    void commitFeatureUse(item, "spend", mutationKey, version, (operationId) =>
      spendFeatureUse({ persId, featureId: item.featureId!, operationId, amount }),
      amount,
    );
  };

  const restoreOneUse = (item: CharacterFeatureItem) => {
    if (isReadOnly || !item.featureId) return;
    const cur = getUsesRemaining(item);
    const cost = Math.max(1, Number(item.usePrice ?? 1));
    const max = item.usesPer ?? 0;
    if (typeof cur !== "number" || cur >= max) return;

    applyOptimisticRemaining(item, (current, currentMax) => Math.min(currentMax, current + cost));
    const { mutationKey, version } = bumpMutationVersion(item);

    void commitFeatureUse(item, "restore", mutationKey, version, (operationId) =>
      restoreFeatureUse({ persId, featureId: item.featureId!, operationId }),
    );
  };

  /// Витрата й відновлення йдуть через офлайн-чергу: без мережі оптимістичне значення лишається,
  /// а сервер відтворює операцію тим самим правилом, коли звʼязок повернеться.
  const commitFeatureUse = async (
    item: CharacterFeatureItem,
    direction: FeatureUseDirection,
    mutationKey: string,
    version: number,
    sendToServer: (operationId: string) => Promise<{ success: true; usesRemaining: number | null } | { success: false; error: string }>,
    amount?: number,
  ) => {
    const outcome = await commitOperation(
      { kind: "feature-use", featureId: item.featureId!, direction, amount, operationId: createOperationId(), persId, createdAt: new Date().toISOString() },
      sendToServer,
    );
    const isLatest = finishMutation(mutationKey, version);
    if (outcome.queued) return;

    const res = outcome.result;
    if (!isLatest) return;
    if (!res.success) {
      toast.error(res.error);
      router.refresh();
      return;
    }
    applyServerRemaining(item, res.usesRemaining);
    router.refresh();
    onResourcesChanged?.();
  };

  return { getUsesRemaining, applyOptimisticRemaining, spendUses, restoreOneUse };
}
