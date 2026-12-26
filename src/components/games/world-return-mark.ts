import { RETURN_KEY } from "./world-return";

type PageLeave = Event & { navigationType: string; userInitiated: boolean; destination: { url: string; sameDocument: boolean } };

/// Коли оновлення даних не вдалося, роутер Next сам робить location.replace на ту саму сторінку. F5 має тип "reload", посилання — "push": їх не позначаємо.
const isForcedByRouter = ({ navigationType, userInitiated, destination }: PageLeave) =>
  navigationType === "replace" && !userInitiated && !destination.sameDocument && new URL(destination.url).pathname === window.location.pathname;

/// shortcut: без Navigation API (Safari до 26.2, Firefox до 147) мітки немає, гравець тисне «Увійти» сам; прибрати, коли таких браузерів не лишиться.
export function rememberForcedReload(sessionId: number): () => void {
  const { navigation } = window as { navigation?: EventTarget };
  const remember = (event: Event) => {
    if (!isForcedByRouter(event as PageLeave)) return;
    try {
      sessionStorage.setItem(RETURN_KEY, JSON.stringify({ sessionId, at: Date.now() }));
    } catch {}
  };
  navigation?.addEventListener("navigate", remember);
  return () => navigation?.removeEventListener("navigate", remember);
}
