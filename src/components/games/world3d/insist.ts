import { isChunkLoadError } from "@/lib/offline/chunk-load-error";

const RETRY_AFTER_MS = [5_000, 20_000, 60_000];

type Watch = { isFinal?: (error: unknown) => boolean; /** Не вдалося й удруге. */ onStuck?: () => void; onCodeLost?: () => void };

/// Обірваний файл просимо ще тричі. Обірваний код — ні: збирач памʼятає відмову, доки сторінку не відкриють наново.
export async function insist<Result>(work: () => Promise<Result>, signal: AbortSignal, { isFinal, onStuck, onCodeLost }: Watch = {}): Promise<Result> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (signal.aborted) throw error;
      if (isChunkLoadError(error)) {
        onCodeLost?.();
        throw error;
      }
      if (isFinal?.(error) || attempt >= RETRY_AFTER_MS.length) throw error;
      if (attempt === 1) onStuck?.();
      await waitFor(RETRY_AFTER_MS[attempt], signal);
    }
  }
}

const waitFor = (milliseconds: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason as Error)), { once: true });
  });
