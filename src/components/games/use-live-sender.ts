"use client";

import { useCallback, useRef } from "react";

const SEND_EVERY_MS = 100;

/// Живий рух іде не частіше ніж раз на SEND_EVERY_MS; проміжні кадри губляться, останній доходить завжди.
export function useLiveSender(url: string) {
  const sender = useRef<{ sentAt: number; pending: string | null; timer: ReturnType<typeof setTimeout> | null }>({ sentAt: 0, pending: null, timer: null });
  return useCallback(
    (body: string) => {
      const state = sender.current;
      state.pending = body;
      if (state.timer) return;
      const flush = () => {
        state.timer = null;
        if (!state.pending) return;
        void fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: state.pending }).catch(() => undefined);
        state.pending = null;
        state.sentAt = Date.now();
      };
      const wait = state.sentAt + SEND_EVERY_MS - Date.now();
      if (wait <= 0) flush();
      else state.timer = setTimeout(flush, wait);
    },
    [url],
  );
}
