import { toast } from "sonner";
import {
  noteOfflineRefusal,
  noteOriginResponse,
  reportActionFailure,
  startWatchingOriginActivity,
} from "@/lib/monitoring/action-failure-report";

const NEXT_ACTION_HEADER = "next-action";
const ACTION_NOT_FOUND_HEADER = "x-nextjs-action-not-found";
const STALE_ACTION_TOAST_ID = "stale-action";

export const OFFLINE_ACTION_TOAST_ID = "offline-action";
/// Окремий id: sonner переносить `duration` на наступне повідомлення з тим самим id.
export const DROPPED_ACTION_TOAST_ID = "dropped-action";
export const OFFLINE_ACTION_MESSAGE =
  "Немає мережі — ця дія потребує звʼязку з сервером. Хіти, комірки, ресурси рис, заряди, підготовка, відпочинок і нотатки працюють офлайн і поїдуть самі.";
const DROPPED_ACTION_MESSAGE =
  "Звʼязок обірвався — невідомо, чи дію виконано. Коли мережа повернеться, оновіть сторінку й перевірте, перш ніж повторювати.";
const KEPT_ON_DEVICE_MESSAGE = "Звʼязок обірвався — зміну збережено на пристрої, надішлю її автоматично";

/// Серверна дія — це POST із заголовком `next-action`, який Next шле глобальним `fetch`. Без
/// мережі він падає «Failed to fetch» усередині `startTransition`, а React 19 несе такий виняток
/// у найближчий error boundary — тобто один клік по «Відпочинку» без мережі стирав увесь лист.
/// Один перехоплювач замість шлагбаума на кожній із ~40 кнопок: дія не йде, користувач бачить
/// пояснення, а error boundary впізнає цю помилку й повертає сторінку.
export class OfflineActionError extends Error {
  readonly isOfflineActionError = true;

  constructor(message = OFFLINE_ACTION_MESSAGE) {
    super(message);
    this.name = "OfflineActionError";
  }
}

export function isOfflineActionError(error: unknown): error is OfflineActionError {
  return Boolean(error && typeof error === "object" && (error as OfflineActionError).isOfflineActionError === true);
}

let installed = false;
let pendingServerActions = 0;

export function hasPendingServerActions(): boolean {
  return pendingServerActions > 0;
}

export function installOfflineActionGuard(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  startWatchingOriginActivity();

  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (!isServerActionRequest(input, init)) {
      const response = await originalFetch(input, init);
      noteOriginResponse(input);
      return response;
    }

    if (!navigator.onLine) throw refuseOfflineAction();

    const startedAt = Date.now();
    pendingServerActions += 1;
    try {
      const response = await originalFetch(input, init);
      noteOriginResponse(input);
      if (response.headers.get(ACTION_NOT_FOUND_HEADER) === "1") showStaleActionNotice();
      return response;
    } catch (error) {
      if (navigator.onLine && !(error instanceof TypeError)) throw error;
      throw refuseDroppedAction(startedAt, error);
    } finally {
      pendingServerActions -= 1;
    }
  };

  window.addEventListener("unhandledrejection", (event) => {
    if (isOfflineActionError(event.reason)) event.preventDefault();
  });
}

/// Після деплою вкладка, відкрита раніше, викликає дії за старими ID, і Next кидає
/// `UnrecognizedActionError` з обробника кліку — повз error boundary, тож кнопка просто мертва
/// (Sentry JAVASCRIPT-NEXTJS-C: 123 зі 143 подій — у перші 30 хв після деплою).
function showStaleActionNotice(): void {
  toast.warning("Сайт оновився — ця вкладка відкрита зі старою версією. Оновіть сторінку й повторіть дію.", {
    id: STALE_ACTION_TOAST_ID,
    duration: Infinity,
    action: { label: "Оновити", onClick: () => window.location.reload() },
  });
}

function refuseOfflineAction(): OfflineActionError {
  const error = new OfflineActionError();
  toast.error(error.message, { id: OFFLINE_ACTION_TOAST_ID });
  noteOfflineRefusal();
  return error;
}

function refuseDroppedAction(startedAt: number, cause: unknown): OfflineActionError {
  const error = new OfflineActionError(DROPPED_ACTION_MESSAGE);
  toast.error(error.message, { id: DROPPED_ACTION_TOAST_ID, duration: Infinity });
  reportActionFailure(error, startedAt, cause);
  return error;
}

/// Зміну листа з обірваного запиту черга надішле з тим самим ідентифікатором, і сервер застосує її
/// рівно раз — тож тост тієї самої дії замінюється правдою замість «спробуйте ще раз».
export function showKeptOnDeviceNotice(): void {
  toast.dismiss(DROPPED_ACTION_TOAST_ID);
  toast.info(KEPT_ON_DEVICE_MESSAGE, { id: OFFLINE_ACTION_TOAST_ID });
}

export function isServerActionRequest(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "POST") return false;
  return readHeader(init?.headers, NEXT_ACTION_HEADER) !== null || (input instanceof Request && input.headers.has(NEXT_ACTION_HEADER));
}

function readHeader(headers: HeadersInit | undefined, name: string): string | null {
  if (!headers) return null;
  if (headers instanceof Headers) return headers.get(name);
  if (Array.isArray(headers)) return headers.find(([key]) => key.toLowerCase() === name)?.[1] ?? null;
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return entry ? String(entry[1]) : null;
}
