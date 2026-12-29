"use client";

import { useState } from "react";
import { toast } from "sonner";
import { askServer } from "@/lib/offline/ask-server";

/// Обірваний запит теж має повернути кнопки: інакше форма лишається на «Зберігаємо…» до перезавантаження.
export function useBusyAction(onDone: () => void) {
  const [isBusy, setIsBusy] = useState(false);
  const run = async (work: () => Promise<{ ok: boolean; error?: string }>, onSuccess = onDone) => {
    setIsBusy(true);
    const result = await askServer(work());
    setIsBusy(false);
    if (!result) return;
    if (result.ok) onSuccess();
    else toast.error(result.error);
  };
  return { isBusy, run };
}
