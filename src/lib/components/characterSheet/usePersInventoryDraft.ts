"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { updateCharacterAction } from "@/lib/actions/update-character";
import type { PersWithRelations } from "@/lib/actions/pers";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { createOperationId } from "@/lib/offline/queue";

export type CoinField = "cp" | "sp" | "ep" | "gp" | "pp";
export type InventoryField = "customEquipment" | CoinField;
type Inventory = Record<InventoryField, string>;

const AUTOSAVE_DELAY_MS = 2000;

export function usePersInventoryDraft(pers: PersWithRelations, isReadOnly?: boolean) {
  const serverKey = JSON.stringify(readInventory(pers));
  const [draft, setDraft] = useState<Inventory>(() => JSON.parse(serverKey));
  const savedRef = useRef<Inventory>(JSON.parse(serverKey));
  const pendingRef = useRef<Inventory | null>(null);

  useEffect(() => {
    const server: Inventory = JSON.parse(serverKey);
    if (pendingRef.current && !isSameInventory(pendingRef.current, server)) return;
    pendingRef.current = null;
    const saved = savedRef.current;
    savedRef.current = server;
    setDraft((current) => (isSameInventory(current, saved) ? server : current));
  }, [serverKey]);

  const saveDraft = useInventorySave(pers.persId, savedRef, pendingRef);

  useEffect(() => {
    if (isReadOnly || isSameInventory(draft, savedRef.current)) return;
    const handle = window.setTimeout(() => saveDraft(draft), AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(handle);
  }, [draft, isReadOnly, saveDraft]);

  const changeField = useCallback((field: InventoryField, value: string) => setDraft((current) => ({ ...current, [field]: value })), []);

  return { draft, changeField };
}

function useInventorySave(persId: number, savedRef: { current: Inventory }, pendingRef: { current: Inventory | null }) {
  const { commitOperation } = useOfflineQueue();
  return useCallback(
    (data: Inventory) => {
      const previous = savedRef.current;
      savedRef.current = data;
      pendingRef.current = data;
      void commitOperation(
        { kind: "details", patch: data, operationId: createOperationId(), persId, createdAt: new Date().toISOString() },
        () => updateCharacterAction({ persId, data }),
      ).then((outcome) => {
        if (outcome.queued || outcome.result.success) return;
        if (pendingRef.current === data) {
          pendingRef.current = null;
          savedRef.current = previous;
        }
        toast.error(outcome.result.error);
      });
    },
    [commitOperation, persId, savedRef, pendingRef],
  );
}

function readInventory(pers: PersWithRelations): Inventory {
  return {
    customEquipment: pers.customEquipment ?? "",
    cp: pers.cp ?? "0",
    sp: pers.sp ?? "0",
    ep: pers.ep ?? "0",
    gp: pers.gp ?? "0",
    pp: pers.pp ?? "0",
  };
}

function isSameInventory(left: Inventory, right: Inventory): boolean {
  return (Object.keys(left) as InventoryField[]).every((field) => left[field] === right[field]);
}
