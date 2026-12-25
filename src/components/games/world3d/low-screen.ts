import { useEffect, useRef } from "react";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { useRoomTabStore } from "../room-tabs";

/// Телефон боком: шапка, вкладки й рядок бою зʼїдають половину такого вікна.
export const useLowScreen = () => useMediaQuery("(max-height: 30rem) and (orientation: landscape)");

/// На телефоні боком світ сам займає весь екран, а після повороту вертається, як був. «Згорнути» працює й там.
export function useFullscreenOnLowScreen(isLow: boolean, isFullscreen: boolean, onFullscreen: (isOpen: boolean) => void) {
  const isMapShown = useRoomTabStore((state) => state.tab === "map");
  const isExpandedHere = useRef(false);
  useEffect(() => {
    if (!isMapShown) isExpandedHere.current = false;
    else if (isLow && !isFullscreen) {
      isExpandedHere.current = true;
      onFullscreen(true);
    } else if (!isLow && isExpandedHere.current) {
      isExpandedHere.current = false;
      onFullscreen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- вирішує лише поворот чи повернення до мапи, а не кнопка «Згорнути»
  }, [isLow, isMapShown]);
}
