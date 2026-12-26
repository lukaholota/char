import { useEffect } from "react";
import { create } from "zustand";
import { waitForPendingHistoryBack } from "@/lib/history-back";
import type { ActorModel } from "../world3d/actors/model-figure";

export type TrialLight = "now" | "sun" | "lamp";
export type ModelTrial = { asset: ActorModel; name: string; isLiving: boolean; /** Кисті зіставлено, і модель носитиме герой. */ hasHands: boolean; light: TrialLight; isArmed: boolean; strikes: number };
type TrialStatus = "loading" | "ready" | "missing" | "failed";
type TrialState = { /** Світ відкрито, і приміряти є де. */ isRoomOpen: boolean; /** Кампанія, де людина грає й може поділитися моделлю з майстром. */ playerRoomId: number | null; trial: ModelTrial | null; status: TrialStatus };

/// Примірка власної моделі у світі. Живе лише в цій вкладці: сервер і решта гравців про неї не знають.
export const useModelTrial = create<TrialState>(() => ({ isRoomOpen: false, playerRoomId: null, trial: null, status: "loading" }));

export const stopTrial = () => useModelTrial.setState({ trial: null });
export const changeTrial = (change: Partial<Pick<ModelTrial, "light" | "isArmed">>) => useModelTrial.setState(({ trial }) => ({ trial: trial && { ...trial, ...change } }));
export const strikeInTrial = () => useModelTrial.setState(({ trial }) => ({ trial: trial && { ...trial, strikes: trial.strikes + 1 } }));
export const tellTrialStatus = (status: TrialStatus) => useModelTrial.setState({ status });

type OpenWindow = { close: () => void; closed: Promise<void> };
const windows: OpenWindow[] = [];

/// Майстерня над майстернею: примірка закриває їх згори вниз, щоб кожна прибрала свій запис з історії.
export function useTrialWindow(isOpen: boolean, close: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const { promise, resolve } = Promise.withResolvers<void>();
    const own = { close, closed: promise };
    windows.push(own);
    return () => {
      windows.splice(windows.indexOf(own), 1);
      resolve();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- close лише кличе onOpenChange(false); нова функція порядку вікон не міняє
  }, [isOpen]);
}

export async function startTrial(model: Pick<ModelTrial, "asset" | "name" | "isLiving" | "hasHands">) {
  for (let top = windows.at(-1); top; top = windows.at(-1)) {
    top.close();
    await top.closed;
    await waitForPendingHistoryBack();
  }
  useModelTrial.setState({ trial: { ...model, light: "now", isArmed: false, strikes: 0 }, status: "loading" });
}
