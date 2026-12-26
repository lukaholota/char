export const RETURN_KEY = "world3d:return";
const RETURN_MS = 60_000;

/// Мітку ставить world-return-mark.ts. Вона одноразова: зникає ще до входу, тож світ, який валить вкладку, сам удруге не відкриється.
export function takeForcedReload(sessionId: number): boolean {
  try {
    const saved = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    const [page] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (!saved || page?.type !== "navigate") return false;
    const mark = JSON.parse(saved) as { sessionId: number; at: number };
    const age = Date.now() - mark.at;
    return mark.sessionId === sessionId && age >= 0 && age <= RETURN_MS;
  } catch {
    return false;
  }
}
