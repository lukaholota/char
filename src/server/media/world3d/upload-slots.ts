const WINDOW_MS = 10 * 60_000;
const UPLOADS_PER_WINDOW = 20;
const BYTES_AT_ONCE = 128 * 1024 * 1024;

const startsByUser = new Map<number, number[]>();
const busyUsers = new Set<number>();
let heldBytes = 0;
export type UploadSlot = { holdBytes(count: number): boolean; release(): void } | { refusal: "too_fast" | "busy" };

// shortcut: лічильники живуть у процесі, blue/green рахують окремо; у Postgres — якщо зʼявиться зловживання.
/// Повільне тіло займає лише місце своєї людини: спільною є памʼять, і рахуються тільки байти, що вже прийшли.
export function takeUploadSlot(userId: number, now = Date.now()): UploadSlot {
  const recent = (startsByUser.get(userId) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= UPLOADS_PER_WINDOW) return { refusal: "too_fast" };
  if (busyUsers.has(userId)) return { refusal: "busy" };
  startsByUser.set(userId, [...recent, now]);
  busyUsers.add(userId);
  let ownBytes = 0;
  return {
    holdBytes(count) {
      if (heldBytes + count > BYTES_AT_ONCE) return false;
      heldBytes += count;
      ownBytes += count;
      return true;
    },
    release() {
      heldBytes -= ownBytes;
      ownBytes = 0;
      busyUsers.delete(userId);
    },
  };
}
