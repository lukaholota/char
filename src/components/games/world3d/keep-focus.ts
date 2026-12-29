import { useEffect, useLayoutEffect, type RefObject } from "react";

const TABBABLE = "a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]";
const ABOVE_WORLD = "[role=dialog], [role=alertdialog], [data-radix-popper-content-wrapper], [data-radix-focus-guard], [data-sonner-toaster], [data-room-column], [data-room-grid]:has([data-full-world=beside]) *";

/// Розгорнутий світ накриває сторінку. Сховати її через inert не можна: замовкли б оголошення ходу й кидків. Тож Tab лише оминає накрите.
export function useFocusAboveCover(isCovering: boolean, hostRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const cover = isCovering ? hostRef.current?.closest(".fixed") : null;
    if (!cover) return;
    let isBackward = false;
    const isCovered = (element: Element) => !cover.contains(element) && !element.closest(ABOVE_WORLD);
    const noteDirection = (event: KeyboardEvent) => { if (event.key === "Tab") isBackward = event.shiftKey; };
    const passCovered = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && isCovered(target)) findNextTabbable(target, isBackward, isCovered)?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", noteDirection, true);
    document.addEventListener("focusin", passCovered);
    return () => {
      window.removeEventListener("keydown", noteDirection, true);
      document.removeEventListener("focusin", passCovered);
    };
  }, [isCovering, hostRef]);
}

function findNextTabbable(from: HTMLElement, isBackward: boolean, isCovered: (element: Element) => boolean) {
  const all = [...document.querySelectorAll<HTMLElement>(TABBABLE)];
  const at = all.indexOf(from);
  const around = [...all.slice(at + 1), ...all.slice(0, Math.max(at, 0))];
  if (isBackward) around.reverse();
  return around.find((element) => element.tabIndex >= 0 && !isCovered(element) && element.getClientRects().length > 0);
}

/// Вікно без власної кнопки-відкривача губить фокус на початок сторінки. Layout-ефект встигає побачити відкривача, доки вікно не забрало фокус.
export function useFocusReturn(isOpen: boolean, findFallback: () => HTMLElement) {
  useLayoutEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    return () => void setTimeout(() => {
      const active = document.activeElement;
      if (active && active !== document.body && !active.closest("[data-state=closed]")) return;
      const canReturn = opener instanceof HTMLElement && opener.isConnected && opener !== document.body;
      (canReturn ? opener : findFallback()).focus({ preventScroll: true });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- запасне місце потрібне лише в мить закриття
  }, [isOpen]);
}
