"use client";

import { useEffect, useRef } from "react";
import { Swords } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAreaCastStore } from "@/lib/components/game/area-cast";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { cn } from "@/lib/utils";
import { Segmented, SwitchRow } from "../../../MapToolbar";
import { showRoomTab } from "../../../room-tabs";
import { pickStageQuality, readWorldQuality, type WorldQuality } from "../../../world-client";
import { LowStrip, type StripNote } from "../../LowStrip";
import type { PointerTool } from "../../session/world-extension";
import type { WorldSession } from "../../session/world-session";
import { changeTrial, stopTrial, strikeInTrial, useModelTrial, type TrialLight } from "../../../hero-workshop/model-trial";

type Props = { session: WorldSession | null; playerRoomId?: number | null; quality: WorldQuality; onQuality: (quality: WorldQuality) => void };
const LIGHTS: { value: TrialLight; label: string }[] = [{ value: "now", label: "Як зараз" }, { value: "sun", label: "Сонце" }, { value: "lamp", label: "Лампа" }];
const STATUS_NOTES: Record<ReturnType<typeof useModelTrial.getState>["status"], StripNote> = {
  loading: { text: "Ставимо модель…", tone: "text-slate-300" },
  ready: { text: "Її бачите лише ви", tone: "text-slate-300" },
  missing: { text: "Файла цієї моделі вже немає. Замініть його новим у майстерні.", tone: "text-rose-200" },
  failed: { text: "Не завантажилася. Перевірте звʼязок і покажіть її ще раз.", tone: "text-rose-200" },
};
/// Ці клавіші ведуть героя; під час примірки вони мовчать, а камера слухається далі.
const HERO_KEYS = /^(Enter|Space|Arrow.+)$/;
const STILL_HANDS: PointerTool = { tap: () => true, menu: () => true, hover: () => true, press: (code) => HERO_KEYS.test(code), dragStart: () => false, dragMove() {}, dragEnd() {} };

/// Доки картка стоїть у кімнаті, полиця знає, що модель є де приміряти.
export function ModelTrialCard({ session, playerRoomId = null, quality, onQuality }: Props) {
  const { trial, status } = useModelTrial();
  const isBusyElsewhere = useBusyHands();
  const isOn = trial !== null;
  const tellQuality = useRef(onQuality);
  useEffect(() => {
    useModelTrial.setState({ isRoomOpen: true, playerRoomId });
    return () => useModelTrial.setState({ isRoomOpen: false, playerRoomId: null, trial: null });
  }, [playerRoomId]);
  useEffect(() => {
    if (isBusyElsewhere) stopTrial();
  }, [isBusyElsewhere]);
  useEffect(() => {
    if (!isOn) return;
    const setQuality = tellQuality.current;
    showRoomTab("map");
    return () => setQuality(readWorldQuality());
  }, [isOn]);
  if (!trial) return null;
  const details = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 [&>*]:grow">
      <p className={cn("w-full text-sm", STATUS_NOTES[status].tone)}>{STATUS_NOTES[status].text}</p>
      <Segmented label="Світло" value={trial.light} options={LIGHTS} onChange={(light) => changeTrial({ light })} />
      {trial.hasHands ? <SwitchRow label="Меч у руці" isChecked={trial.isArmed} onChange={(isArmed) => changeTrial({ isArmed })} /> : null}
      <SwitchRow label="Збалансована графіка" isChecked={pickStageQuality(quality) === "light"} onChange={(isLight) => onQuality(isLight ? "light" : "high")} />
    </div>
  );
  return (
    <>
      {session ? <StillHands session={session} /> : null}
      <LowStrip title="Примірка моделі" headline={trial.name} note={STATUS_NOTES[status]} details={details} closeLabel="Закрити примірку" onClose={stopTrial}>
        {trial.isLiving ? <Button type="button" variant="outline" disabled={status !== "ready"} onClick={strikeInTrial} className="h-11 shrink-0 gap-2"><Swords className="h-4 w-4" aria-hidden />Удар</Button> : null}
      </LowStrip>
    </>
  );
}

/// Окремо від картки: та живе довше за світ, і її ефекти не мають бачити сесію.
function StillHands({ session }: { session: WorldSession }) {
  useEffect(() => {
    session.takeTool(STILL_HANDS);
    return () => session.takeTool(null);
  }, [session]);
  return null;
}

/// Вибір цілі чи місця закляття важливіший за примірку.
function useBusyHands(): boolean {
  const isTargeting = useMapTargetingStore((state) => state.targeting !== null);
  const isCasting = useAreaCastStore((state) => state.cast !== null);
  return isTargeting || isCasting;
}
