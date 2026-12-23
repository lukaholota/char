"use client";

import { toast } from "sonner";
import { create } from "zustand";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";

type Failure = { ok: false; error: string };
type Override = { value: unknown; settledAt: number | null; sentAt: number };

const NETWORK_ERROR = "Не вдалося зберегти. Перевірте звʼязок і спробуйте ще раз.";

/// Спільне для всієї кімнати: позначки під токеном, діалог і повноекранна мапа показують те саме,
/// а запит не губиться, коли діалог закрили до відповіді.
const useOverrides = create<Record<string, Override>>(() => ({}));
const versions = new Map<string, number>();

/// Стан кімнати, який сервер почав читати до збереження, приходить і після відповіді: без запасу токен блимав би на старому місці.
const SETTLED_GRACE_MS = 3000;

export function dropOptimistic(key: string) {
  useOverrides.setState((overrides) => {
    const { [key]: _dropped, ...rest } = overrides;
    return rest;
  }, true);
}

/// Після відповіді показане тримається весь запас, а далі — до першого вигляду кімнати, що прийшов після запиту.
let lastViewAt = 0;

function dropSettledOverrides() {
  const now = Date.now();
  const isKept = (override: Override) => override.settledAt === null || now - override.settledAt < SETTLED_GRACE_MS || lastViewAt < override.sentAt;
  const overrides = useOverrides.getState();
  if (Object.values(overrides).every(isKept)) return;
  useOverrides.setState(Object.fromEntries(Object.entries(overrides).filter(([, override]) => isKept(override))), true);
}

useGameSessionLiveStore.subscribe((state, previous) => {
  if (state.view === previous.view) return;
  lastViewAt = Date.now();
  dropSettledOverrides();
});

export function readOptimistic<T>(key: string, server: T): T {
  const override = useOverrides.getState()[key];
  return override ? (override.value as T) : server;
}

export function useOptimistic<T>(key: string, server: T): T {
  const override = useOverrides((overrides) => overrides[key]);
  return override ? (override.value as T) : server;
}

/// Для списків токенів: одна підписка на всі ключі.
export function useOptimisticReader() {
  const overrides = useOverrides();
  const read = <T>(key: string, server: T): T => (overrides[key] ? (overrides[key].value as T) : server);
  return Object.assign(read, { has: (key: string) => key in overrides });
}

/// Показати без запиту — наприклад, токен під стрілками, поки клавішу не відпустили.
export function showOptimistic(key: string, value: unknown): number {
  const version = (versions.get(key) ?? 0) + 1;
  versions.set(key, version);
  useOverrides.setState({ [key]: { value, settledAt: null, sentAt: Date.now() } });
  return version;
}

/// Кожен тап видно одразу; показане змінює лише відповідь на останній тап цього ключа.
/// Помилку показуємо завжди, але відкочуємо лише тоді, коли новіших тапів немає.
export function sendOptimistic<R extends { ok: true } | Failure>(key: string, value: unknown, send: () => Promise<R>): Promise<R | Failure> {
  return sendOptimisticMany({ [key]: value }, send);
}

/// Група з рамки: усі ключі видно одразу, а відповідь одного запиту підтверджує чи відкочує кожен окремо.
export async function sendOptimisticMany<R extends { ok: true } | Failure>(values: Record<string, unknown>, send: () => Promise<R>): Promise<R | Failure> {
  const sentAt = Date.now();
  const shown = Object.entries(values).map(([key, value]) => ({ key, value, version: showOptimistic(key, value) }));
  const result: R | Failure = await send().catch((): Failure => ({ ok: false, error: NETWORK_ERROR }));
  if (!result.ok) toast.error((result as Failure).error);
  const latest = shown.filter(({ key, version }) => versions.get(key) === version);
  if (result.ok) {
    useOverrides.setState(Object.fromEntries(latest.map(({ key, value }) => [key, { value, settledAt: Date.now(), sentAt }])));
    setTimeout(dropSettledOverrides, SETTLED_GRACE_MS);
  }
  else latest.forEach(({ key }) => dropOptimistic(key));
  return result;
}

export function resetOptimisticValues() {
  versions.clear();
  lastViewAt = 0;
  useOverrides.setState({}, true);
}
