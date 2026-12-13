import { useEffect, useRef, type RefObject } from "react";
import { MAP_VIEW_CHANGE_EVENT } from "./map-viewport-paint";

const SHARPEN_DELAY_MS = 120;

/// Різка ділянка домальовується, коли мапа зупинилася: під час руху це гальмувало б жест.
export function useAfterMapMove(layerRef: RefObject<HTMLElement | null>, isActive: boolean, redraw: () => void) {
  const redrawRef = useRef(redraw);
  useEffect(() => {
    redrawRef.current = redraw;
  });
  useEffect(() => {
    const board = layerRef.current?.closest("[data-map-board]");
    if (!isActive || !board) return;
    let timer = 0;
    const redrawAfterMove = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => redrawRef.current(), SHARPEN_DELAY_MS);
    };
    board.addEventListener(MAP_VIEW_CHANGE_EVENT, redrawAfterMove);
    return () => {
      window.clearTimeout(timer);
      board.removeEventListener(MAP_VIEW_CHANGE_EVENT, redrawAfterMove);
    };
  }, [isActive, layerRef]);
}
