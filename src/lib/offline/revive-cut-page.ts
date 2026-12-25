import { reloadIfOnline } from "./chunk-load-error";
import { isConnectionClosedError } from "./connection-closed-error";

const LAST_RELOAD_KEY = "cut-page-reload";
const RELOAD_PAUSE_MS = 60_000;
const CHECK_EVERY_MS = 5_000;
const QUIET_CHECKS = 4;

/// HTML обірвався до старту React: кнопки видно, але вони мертві, і error.tsx тут не допоможе. Chromium лишає таку сторінку в loading, WebKit завершує її відмовою «Connection closed.».
export function watchCutPage() {
  let lastSize = 0;
  let quietChecks = 0;

  const stopWatching = () => {
    clearInterval(timer);
    window.removeEventListener("unhandledrejection", reviveAfterClosedConnection);
  };
  const reviveAfterClosedConnection = (event: PromiseRejectionEvent) => {
    if (!isConnectionClosedError(event.reason)) return;
    stopWatching();
    if (!isPageAlive()) revivePage();
  };
  const reviveAfterSilence = () => {
    if (isPageAlive() || isDocumentReceived()) return clearInterval(timer);
    const size = document.getElementsByTagName("*").length;
    quietChecks = size === lastSize ? quietChecks + 1 : 0;
    lastSize = size;
    if (quietChecks < QUIET_CHECKS) return;
    stopWatching();
    revivePage();
  };

  const timer = setInterval(reviveAfterSilence, CHECK_EVERY_MS);
  window.addEventListener("unhandledrejection", reviveAfterClosedConnection);
}

/// Будь-який власний ключ, а не назва __reactProps: якщо React її змінить, помилимося в бік «не чіпати».
function isPageAlive(): boolean {
  return Object.keys(document.body ?? {}).length > 0;
}

function isDocumentReceived(): boolean {
  const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return document.readyState !== "loading" || navigation?.responseEnd > 0;
}

function revivePage() {
  if (!claimReload() || !reloadIfOnline()) showCutPageNotice();
}

function claimReload(): boolean {
  try {
    if (Date.now() - Number(sessionStorage.getItem(LAST_RELOAD_KEY)) < RELOAD_PAUSE_MS) return false;
    sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

function showCutPageNotice() {
  const notice = document.createElement("div");
  notice.setAttribute("role", "alert");
  notice.className =
    "fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[100] mx-auto max-w-md rounded-xl border border-amber-500/30 bg-slate-900 p-4 text-center font-sans text-sm text-slate-300 shadow-2xl";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Оновити";
  button.className =
    "mx-auto mt-3 block min-h-11 rounded-md border border-slate-700 px-6 font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-300";
  button.onclick = () => window.location.reload();
  notice.append("Сторінка не довантажилася: звʼязок обірвався.", button);
  (document.body ?? document.documentElement).append(notice);
}
