"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { changeAmmoCount } from "@/lib/actions/ammo-actions";
import { savePersHouseRulesAction } from "@/lib/actions/pers-house-rules-actions";
import type { PersWithRelations } from "@/lib/actions/pers";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { createOperationId } from "@/lib/offline/queue";
import { AMMO_LABELS, applyAmmoChange, findAmmoCount, findPersWeaponAmmoKind, type AmmoChangeMode, type AmmoKind } from "@/rules/ammunition";
import { parsePersHouseRules } from "@/rules/house-rules";

type AmmoCounts = Partial<Record<AmmoKind, number | null>>;

export type PersAmmo = ReturnType<typeof usePersAmmo>;

export function usePersAmmo(pers: PersWithRelations) {
  const counts = useAmmoCounts(pers);
  const autoSpend = useAmmoAutoSpend(pers);
  const { change, readCount } = counts;
  const isAutoSpentRef = useRef(autoSpend.isAutoSpent);
  isAutoSpentRef.current = autoSpend.isAutoSpent;

  const spendOnAttack = useCallback(
    (kind: AmmoKind) => {
      if (!isAutoSpentRef.current) return;
      const before = readCount(kind);
      if (before === null) return;
      announceAttackAmmo(kind, before);
      if (before > 0) change(kind, "step", -1);
    },
    [change, readCount],
  );

  return { ...counts, ...autoSpend, spendOnAttack };
}

function listPersAmmoKinds(pers: PersWithRelations): AmmoKind[] {
  return [...new Set(pers.weapons.flatMap((pw) => findPersWeaponAmmoKind(pw) ?? []))];
}

function readServerCounts(pers: PersWithRelations): AmmoCounts {
  return Object.fromEntries(listPersAmmoKinds(pers).map((kind) => [kind, findAmmoCount(pers.resourcePools ?? [], pers.customEquipment, kind)]));
}

function useAmmoCounts(pers: PersWithRelations) {
  const { persId } = pers;
  const { commitOperation } = useOfflineQueue();
  const serverCountsKey = JSON.stringify(readServerCounts(pers));
  const [counts, setCounts] = useState<AmmoCounts>(() => JSON.parse(serverCountsKey));
  const countsRef = useRef(counts);
  countsRef.current = counts;
  useEffect(() => setCounts(JSON.parse(serverCountsKey)), [serverCountsKey]);

  const readCount = useCallback((kind: AmmoKind) => countsRef.current[kind] ?? null, []);

  const change = useCallback(
    (ammoKind: AmmoKind, mode: AmmoChangeMode, amount: number) => {
      const previous = countsRef.current[ammoKind] ?? null;
      countsRef.current = { ...countsRef.current, [ammoKind]: applyAmmoChange(previous, mode, amount) };
      setCounts(countsRef.current);
      const restore = (error: string) => {
        setCounts((current) => ({ ...current, [ammoKind]: previous }));
        toast.error(error);
      };
      void commitOperation(
        { kind: "ammo", ammoKind, mode, amount, operationId: createOperationId(), persId, createdAt: new Date().toISOString() },
        (operationId) => changeAmmoCount({ persId, ammoKind, mode, amount }, operationId),
      ).then((outcome) => {
        if (!outcome.queued && !outcome.result.success) restore(outcome.result.error);
      });
    },
    [commitOperation, persId],
  );

  return { counts, readCount, change };
}

function useAmmoAutoSpend(pers: PersWithRelations) {
  const router = useRouter();
  const saved = parsePersHouseRules(pers.houseRules).isAmmoAutoSpent;
  const [isAutoSpent, setIsAutoSpent] = useState(saved);
  useEffect(() => setIsAutoSpent(saved), [saved]);

  const setAutoSpent = (next: boolean) => {
    setIsAutoSpent(next);
    void savePersHouseRulesAction(pers.persId, { ...parsePersHouseRules(pers.houseRules), isAmmoAutoSpent: next })
      .catch(() => ({ success: false as const, error: "Немає звʼязку з сервером — налаштування не збережено" }))
      .then((result) => {
        if (result.success) return router.refresh();
        setIsAutoSpent(!next);
        toast.error(result.error);
      });
  };

  return { isAutoSpent, setAutoSpent };
}

function announceAttackAmmo(kind: AmmoKind, before: number) {
  const label = AMMO_LABELS[kind];
  if (before === 0) toast.warning(`${label} скінчилися`, { id: `ammo-${kind}`, description: "Атаку кинуто без зняття. Якщо боєприпаси ще є — змініть кількість біля зброї." });
  else if (before === 1) toast(`${label}: більше не лишилося`, { id: `ammo-${kind}` });
}
