"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { useIsOnline } from "@/hooks/useIsOnline";
import { isOfflineActionError, showKeptOnDeviceNotice } from "@/lib/offline/action-guard";
import type { OfflineOperation } from "@/lib/offline/operations";
import { isPageLeaving } from "@/lib/offline/page-leave";
import {
  flushOfflineQueue,
  queueOfflineOperation,
  readOfflineQueue,
  readOfflineSyncStatus,
  subscribeToOfflineQueue,
  subscribeToOfflineSyncStatus,
  trackSending,
  type OfflineSyncStatus,
} from "@/lib/offline/queue";

const NO_OPERATIONS: OfflineOperation[] = [];
const IDLE_STATUS: OfflineSyncStatus = { state: "idle", attempt: 0, error: null };

export type OfflineCommitOutcome<TResult> = { queued: true } | { queued: false; result: TResult };

export function useOfflineQueue() {
  const queuedOperations = useSyncExternalStore(
    subscribeToOfflineQueue,
    readOfflineQueue,
    () => NO_OPERATIONS,
  );
  const syncStatus = useSyncExternalStore(subscribeToOfflineSyncStatus, readOfflineSyncStatus, () => IDLE_STATUS);
  const isOnline = useIsOnline();

  const flush = useCallback(() => {
    flushOfflineQueue().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (isOnline) flush();
  }, [isOnline, flush]);

  useEffect(() => {
    const flushWhenVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine && readOfflineQueue().length > 0) flush();
    };
    document.addEventListener("visibilitychange", flushWhenVisible);
    window.addEventListener("focus", flushWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", flushWhenVisible);
      window.removeEventListener("focus", flushWhenVisible);
    };
  }, [flush]);

  const commitOperation = useCallback(
    async <TResult>(
      operation: OfflineOperation,
      sendToServer: (operationId: string) => Promise<TResult>,
    ): Promise<OfflineCommitOutcome<TResult>> => {
      if (isPageLeaving()) {
        queueOfflineOperation(operation);
        return { queued: true };
      }
      const mustPreserveQueueOrder = readOfflineQueue().length > 0;
      if (!navigator.onLine || mustPreserveQueueOrder) {
        queueOfflineOperation(operation);
        flush();
        return { queued: true };
      }

      return trackSending(operation, async () => {
        try {
          const result = await sendToServer(operation.operationId);
          /// Рятунки від смерті йдуть без ідентифікатора: пізній повтор стер би лікування, що сталося між ними.
          if (result == null && operation.kind !== "death-saves") throw new Error("Сервер відповів порожньо");
          return { queued: false, result };
        } catch (error) {
          queueOfflineOperation(operation);
          if (isOfflineActionError(error)) {
            showKeptOnDeviceNotice();
            flush();
          }
          return { queued: true };
        }
      });
    },
    [flush],
  );

  return {
    isOnline,
    pendingCount: queuedOperations.length,
    syncStatus,
    commitOperation,
    flush,
  };
}
