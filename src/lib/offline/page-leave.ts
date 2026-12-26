let isLeaving = false;

/// Сторінка йде: новий запит обірветься, тож зміна має лягти в чергу на пристрої.
export const isPageLeaving = () => isLeaving;

export function listenPageLeave(finish: () => void): () => void {
  const leave = () => {
    isLeaving = true;
    finish();
  };
  const comeBack = () => {
    isLeaving = false;
  };
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", comeBack);
  return () => {
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", comeBack);
  };
}
