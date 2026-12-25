type Slot = { running: Promise<unknown>; waiting: Promise<unknown> | null };

const READ_LIMIT_MS = 15_000;

/// Однакові читання, що збіглися в часі, йдуть у базу одним. До початого читання не приєднується ніхто: хто щойно записав, мусить побачити свій запис. Готове не зберігається, тож застаріти нічому.
/// Відповідь спільна для всіх, хто чекав: права глядача накладають після читання, і міняти її не можна.
// shortcut: спільне в межах одного процесу сервера; другий процес лише читатиме базу ще раз.
export function createSharedRead<Key extends readonly (string | number)[], Result>(read: (...key: Key) => Promise<Result>, limitMs = READ_LIMIT_MS): (...key: Key) => Promise<Result> {
  const slots = new Map<string, Slot>();
  return (...key) => {
    const name = key.join(":");
    /// Перше читання чекає кінця поточного кроку: один сигнал будить усі потоки кімнати підряд.
    const slot = slots.get(name) ?? { running: new Promise((resolve) => setImmediate(resolve)), waiting: null };
    slots.set(name, slot);
    const start = () => {
      slot.waiting = null;
      const result = finishInTime(read(...key), limitMs);
      slot.running = result.catch(() => undefined).then(() => { if (!slot.waiting) slots.delete(name); });
      return result;
    };
    return (slot.waiting ??= slot.running.then(start)) as Promise<Result>;
  };
}

async function finishInTime<Result>(result: Promise<Result>, limitMs: number): Promise<Result> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([result, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("shared read timed out")), limitMs)))]);
  } finally {
    clearTimeout(timer);
  }
}
