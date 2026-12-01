"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { diceService } from "./diceService";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { cn } from "@/lib/utils";
import { DICE_OVERLAY_Z_INDEX, DICE_TRAY_HEIGHT_VAR, DICE_TRAY_WIDTH_VAR } from "./dice-tray-layout";

export function DiceOverlay() {
  const initRef = useRef(false);
  const { isOpen, mode } = useDiceUIStore();
  const isSecretRoll = useDiceUIStore((state) => state.areResultsHidden);
  const areDiceAnimated = useGameSessionStore((state) => state.areDiceAnimated);

  useEffect(() => diceService.setAnimated(areDiceAnimated), [areDiceAnimated]);

  useEffect(() => {
    if (!isOpen || initRef.current || !areDiceAnimated) return;
    initRef.current = true;
    void initDiceBox().catch(() => {
      initRef.current = false;
    });
  }, [isOpen, areDiceAnimated]);

  // До кінця `init()` resize іде у фізичний воркер, де ще немає Ammo, і падає з
  // `reading 'setValue'` (Sentry JAVASCRIPT-NEXTJS-8/-A); після init його шле `fitBoxToOpenTray`.
  useEffect(() => {
    if (diceService.getStatus() !== "ready") return;
    diceService.setVisualPreset(mode);
    window.dispatchEvent(new Event("resize"));
  }, [isOpen, mode, areDiceAnimated]);

  useEffect(() => {
    const fitScaleToField = () => {
      if (diceService.getStatus() === "ready") diceService.setVisualPreset(useDiceUIStore.getState().mode);
    };
    window.addEventListener("resize", fitScaleToField);
    return () => window.removeEventListener("resize", fitScaleToField);
  }, []);

  const status = useSyncExternalStore(diceService.subscribeStatus.bind(diceService), () => diceService.getStatus(), () => "loading" as const);

  return (
    <div
      id="dice-overlay-root"
      className="pointer-events-none fixed inset-x-0 top-safe px-safe"
      style={{ zIndex: DICE_OVERLAY_Z_INDEX, bottom: isOpen ? `var(${DICE_TRAY_HEIGHT_VAR}, 0px)` : 0, right: isOpen ? `var(${DICE_TRAY_WIDTH_VAR}, 0px)` : 0 }}
    >
      <div id="dice-box" className={cn("pointer-events-none h-full w-full", isSecretRoll && "invisible")} />
      {isOpen && status === "fallback" && (
        <div
          data-dice-fallback
          className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-full bg-slate-950/70 px-3 py-1 text-[11px] text-amber-200/90"
        >
          3D-кубики на цьому пристрої не завантажились — результати без анімації
        </div>
      )}
    </div>
  );
}

async function initDiceBox(): Promise<void> {
  try {
    await diceService.init("#dice-box", fitBoxToOpenTray);
  } catch (error) {
    console.error("Failed to initialize dice overlay:", error);
    throw error;
  }
}

function fitBoxToOpenTray(): void {
  diceService.setVisualPreset(useDiceUIStore.getState().mode);
  window.dispatchEvent(new Event("resize"));
}
