import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { diceService } from "./diceService";

export async function startDiceBox(): Promise<void> {
  try {
    await diceService.init("#dice-box", fitBoxToOpenTray);
  } catch (error) {
    console.error("Failed to initialize dice overlay:", error);
    throw error;
  }
}

export const warmDiceBox = (): Promise<void> => diceService.warmUp("#dice-box", fitBoxToOpenTray);

function fitBoxToOpenTray(): void {
  diceService.setVisualPreset(useDiceUIStore.getState().mode);
  window.dispatchEvent(new Event("resize"));
}
