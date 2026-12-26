"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { PersWithRelations } from "@/lib/actions/pers";
import { restorePactSlot, restoreSpellSlot, spendPactSlot, spendSpellSlot } from "@/lib/actions/spell-slots";
import { useLatestMutation } from "@/hooks/useLatestMutation";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import type { OfflineOperation } from "@/lib/offline/operations";
import { createOperationId } from "@/lib/offline/queue";
import { buildSpentReturn } from "../shared/build-spent-return";

type SlotOperationBody = { kind: "spend-spell-slot" | "restore-spell-slot"; slotLevel: number } | { kind: "spend-pact-slot" | "restore-pact-slot" };
type Refusal = { success: false; error: string };

const SPELL_SLOTS_MUTATION = "spell-slots";
const PACT_SLOTS_MUTATION = "pact-slots";

const toSlotCount = (raw: unknown) => {
  const value = Number(raw);
  return Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
};
const toSlotCounts = (raw: unknown) => Array.from({ length: 9 }, (_, index) => toSlotCount(Array.isArray(raw) ? raw[index] : 0));

/// Слот змінюється одразу, а відповідь сервера береться лише від останнього натискання серії —
/// як у ресурсів класу. Кнопки слотів не чекають на відповідь.
export function useSlotChanges(pers: PersWithRelations, maxSlots: readonly number[], pactMax: number) {
  const router = useRouter();
  const { commitOperation } = useOfflineQueue();
  const { startMutation, finishMutation, hasPendingMutation } = useLatestMutation();
  const [spellSlots, setSpellSlots] = useState(() => toSlotCounts(pers.currentSpellSlots));
  const [pactSlots, setPactSlots] = useState(() => toSlotCount(pers.currentPactSlots));

  useEffect(() => {
    if (!hasPendingMutation(SPELL_SLOTS_MUTATION)) setSpellSlots(toSlotCounts(pers.currentSpellSlots));
    if (!hasPendingMutation(PACT_SLOTS_MUTATION)) setPactSlots(toSlotCount(pers.currentPactSlots));
  }, [pers, hasPendingMutation]);

  const commit = async <TAccepted extends { success: true }>(mutationKey: string, body: SlotOperationBody, sendToServer: (operationId: string) => Promise<TAccepted | Refusal>, showResult: (accepted: TAccepted) => void): Promise<boolean> => {
    const version = startMutation(mutationKey);
    const operation: OfflineOperation = { ...body, operationId: createOperationId(), persId: pers.persId, createdAt: new Date().toISOString() };
    const outcome = await commitOperation(operation, sendToServer);
    const isLatest = finishMutation(mutationKey, version);
    if (outcome.queued) return true;
    if (isLatest) {
      if (outcome.result.success) showResult(outcome.result);
      router.refresh();
    }
    return outcome.result.success;
  };

  const commitSpellSlot = (kind: "spend-spell-slot" | "restore-spell-slot", level: number) => {
    const [change, sendToServer] = kind === "spend-spell-slot" ? [-1, spendSpellSlot] : [1, restoreSpellSlot];
    setSpellSlots((slots) => slots.map((value, index) => (index === level - 1 ? Math.max(0, Math.min(maxSlots[index], value + change)) : value)));
    return commit(SPELL_SLOTS_MUTATION, { kind, slotLevel: level }, (operationId) => sendToServer(pers.persId, level, operationId), (accepted) => setSpellSlots(toSlotCounts(accepted.currentSpellSlots)));
  };

  const commitPactSlot = (kind: "spend-pact-slot" | "restore-pact-slot") => {
    const [change, sendToServer] = kind === "spend-pact-slot" ? [-1, spendPactSlot] : [1, restorePactSlot];
    setPactSlots((value) => Math.max(0, Math.min(pactMax, value + change)));
    return commit(PACT_SLOTS_MUTATION, { kind }, (operationId) => sendToServer(pers.persId, operationId), (accepted) => setPactSlots(toSlotCount(accepted.currentPactSlots)));
  };

  return {
    spellSlots,
    pactSlots,
    /// Витрати віддають дію, що повертає слот, якщо приціл закрили без кидка.
    spendSpellSlotOfLevel: (level: number) => buildSpentReturn(commitSpellSlot("spend-spell-slot", level), () => commitSpellSlot("restore-spell-slot", level), "Слот заклинань"),
    restoreSpellSlotOfLevel: (level: number) => void commitSpellSlot("restore-spell-slot", level),
    spendPactSlotOnce: () => (pactSlots > 0 ? buildSpentReturn(commitPactSlot("spend-pact-slot"), () => commitPactSlot("restore-pact-slot"), "Слот заклинань") : undefined),
    restorePactSlotOnce: () => void (pactSlots < pactMax && commitPactSlot("restore-pact-slot")),
  };
}
