"use client";

import { useState } from "react";
import { toast } from "sonner";
import { isOfflineActionError } from "@/lib/offline/action-guard";

/// Обірваний запит теж має повернути кнопки: інакше форма лишається на «Зберігаємо…» до перезавантаження.
export function useBusyAction(onDone: () => void) {
  const [isBusy, setIsBusy] = useState(false);
  const run = async (work: () => Promise<{ ok: boolean; error?: string }>, onSuccess = onDone) => {
    setIsBusy(true);
    try {
      const result = await work();
      if (result.ok) onSuccess();
      else toast.error(result.error);
    } catch (error) {
      if (!isOfflineActionError(error)) toast.error("Не вдалося. Оновіть сторінку і спробуйте ще раз");
    } finally {
      setIsBusy(false);
    }
  };
  return { isBusy, run };
}
