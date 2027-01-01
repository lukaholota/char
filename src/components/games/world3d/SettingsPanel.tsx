"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Segmented, SwitchRow, ToolPanel } from "../MapToolbar";
import { canUseUltra, FPS_LIMITS, pickWorldProfile, readCameraShake, readQuickMove, readWholeBuildings, saveCameraShake, saveQuickMove, saveWholeBuildings, saveWorldQuality, saveWorldTuning, TUNED_PARTS, WORLD_PROFILES, type TunedPart, type WorldProfile, type WorldQuality, type WorldTuning } from "../world-client";
import type { WorldSession } from "./session/world-session";

export type GraphicsChoice = { quality: WorldQuality; tuning: WorldTuning };
type GraphicsProps = { choice: GraphicsChoice; onChoice: (choice: GraphicsChoice) => void; isRebuilding: boolean };
type Props = Omit<GraphicsProps, "isRebuilding"> & { session: WorldSession | null; onClose: () => void };
type Option = { value: string; label: string };

const PROFILE_NAMES: Record<WorldProfile, string> = { economy: "Економний", light: "Збалансований", high: "Високий", ultra: "Ultra" };
const LEVEL_NAMES: Record<WorldProfile, string> = { economy: "Економно", light: "Збалансовано", high: "Високо", ultra: "Ultra" };
const PART_NAMES: Record<TunedPart, string> = { textures: "Текстури", shadows: "Тіні", plants: "Рослинність", effects: "Ефекти", sharpness: "Роздільність" };
const FPS_OPTIONS: Option[] = [{ value: "", label: "Без обмеження" }, ...FPS_LIMITS.toReversed().map((fps) => ({ value: String(fps), label: `До ${fps} за секунду` }))];
const KEYS: [string, string][] = [["Дотик", "вибрати учасника чи вести його; у бою перший дотик показує шлях, другий веде"], ["Shift і дотик до землі, або Пробіл із показаним шляхом", "закріпити точку й вести шлях далі"], ["Пробіл, Shift", "тримайте: камера вгору й униз"], ["Backspace", "прибрати останню точку"], ["Shift і дотик до фігурки", "взяти до загону чи зняти"], ["Права кнопка або довгий дотик", "усе, що під курсором"], ["Затиснута права чи середня, Q та E", "повернути й нахилити камеру, вгору теж"], ["Колесо, + та −", "ближче й нижче, далі й вище"], ["Alt і колесо", "наступний варіант під курсором"], ["W A S D", "пересунути погляд; коли камера дивиться вгору, W піднімає"], ["PageUp, PageDown", "на поверх вище й нижче, а де поверхів нема — на 10 футів; з показаним шляхом літуна — його висота"], ["H, F, T", "до героя, слідувати, зверху"], ["Стрілки, Enter", "ціль на 5 футів, підтвердити"], ["Tab, Shift і Tab", "під час прицілювання: наступна чи попередня ціль"]];

const listProfiles = () => WORLD_PROFILES.filter((profile) => profile !== "ultra" || canUseUltra());

export function SettingsPanel({ choice, onChoice, session, onClose }: Props) {
  const [isQuick, setIsQuick] = useState(readQuickMove);
  const changeQuick = (next: boolean) => {
    saveQuickMove(next);
    setIsQuick(next);
  };
  const [isShaking, setIsShaking] = useState(readCameraShake);
  const changeShaking = (next: boolean) => {
    saveCameraShake(next);
    setIsShaking(next);
  };
  const [areWhole, setAreWhole] = useState(readWholeBuildings);
  const changeWhole = (next: boolean) => {
    saveWholeBuildings(next);
    setAreWhole(next);
    if (!session) return;
    session.navigator.keepsBuildings = next;
    session.wake();
  };
  /// Клавіші карти оминають поля форми, а тут списки — майже вся панель.
  const closeFromList = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !(event.target instanceof HTMLSelectElement)) return;
    event.preventDefault();
    onClose();
  };
  return (
    <ToolPanel title="Вигляд і керування" onClose={onClose}>
      <div onKeyDown={closeFromList}>
        <GraphicsSettings choice={choice} onChoice={onChoice} isRebuilding={!session} />
      </div>
      <SwitchRow label="Іти з одного дотику поза боєм" isChecked={isQuick} onChange={changeQuick} />
      <SwitchRow label="Тряска камери" isChecked={isShaking} onChange={changeShaking} />
      {session?.stage.world.isUnderground ? null : (
        <div>
          <SwitchRow label="Не прибирати дахи й стіни" isChecked={areWhole} onChange={changeWhole} />
          <p className="text-sm text-slate-400">Будинки лишаються цілими, навіть коли камера чи герой усередині</p>
        </div>
      )}
      <dl className="space-y-2 text-sm">
        {KEYS.map(([keys, action]) => (
          <div key={keys}>
            <dt className="text-slate-200">{keys}</dt>
            <dd className="text-slate-400">{action}</dd>
          </div>
        ))}
      </dl>
    </ToolPanel>
  );
}

function GraphicsSettings({ choice: { quality, tuning }, onChoice, isRebuilding }: GraphicsProps) {
  const changeQuality = (next: WorldQuality) => {
    saveWorldQuality(next);
    onChoice({ quality: next, tuning });
  };
  const changeTuning = (next: WorldTuning) => {
    saveWorldTuning(next);
    onChoice({ quality, tuning: next });
  };
  const qualities: { value: WorldQuality; label: string }[] = [{ value: "auto", label: "Авто" }, ...listProfiles().map((value) => ({ value, label: PROFILE_NAMES[value] }))];
  return (
    <div className="space-y-1">
      <p className="text-sm text-slate-300">Якість картинки</p>
      <Segmented label="Якість картинки" value={quality} options={qualities} onChange={changeQuality} isTwoRows />
      <p className="text-sm text-slate-400">{isRebuilding ? "Перебудовуємо світ…" : describeQuality(quality)}</p>
      <TuningDetails tuning={tuning} onTuning={changeTuning} />
    </div>
  );
}

function describeQuality(quality: WorldQuality): string {
  const chosen = quality === "auto" ? `Для цього пристрою вибрано «${PROFILE_NAMES[pickWorldProfile(quality)]}».` : "Вибір діє лише в цьому браузері.";
  return canUseUltra() ? `${chosen} Ultra — для потужного компʼютера.` : chosen;
}

function TuningDetails({ tuning, onTuning }: { tuning: WorldTuning; onTuning: (tuning: WorldTuning) => void }) {
  const summary = useRef<HTMLElement>(null);
  const changes = Object.keys(tuning).length;
  const levels: Option[] = [{ value: "", label: "Як у профілі" }, ...listProfiles().map((value) => ({ value, label: LEVEL_NAMES[value] }))];
  const change = (part: keyof WorldTuning, value: WorldTuning[keyof WorldTuning]) => {
    const { [part]: _, ...rest } = tuning;
    onTuning(value ? { ...rest, [part]: value } : rest);
  };
  const reset = () => {
    summary.current?.focus();
    onTuning({});
  };
  return (
    <details className="group">
      <summary ref={summary} className="-mx-2 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-2 text-sm text-slate-300 outline-none hover:text-slate-100 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">Докладніше{changes ? <span className="text-arcane-200"> · змінено: {changes}</span> : null}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-2 pb-2">
        {TUNED_PARTS.map((part) => <TuningPick key={part} label={PART_NAMES[part]} value={tuning[part] ?? ""} options={levels} onChange={(value) => change(part, value as WorldProfile)} />)}
        <TuningPick label="Кадри" value={String(tuning.fps ?? "")} options={FPS_OPTIONS} onChange={(value) => change("fps", Number(value) as WorldTuning["fps"])} />
        {changes ? <Button type="button" variant="outline" onClick={reset} className="h-11 w-full">Скинути</Button> : null}
      </div>
    </details>
  );
}

function TuningPick({ label, value, options, onChange }: { label: string; value: string; options: Option[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <label htmlFor={id} className="w-24 shrink-0 text-sm text-slate-300">{label}</label>
      <span className="relative min-w-36 flex-1">
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={cn("h-11 w-full appearance-none truncate rounded-xl border bg-slate-950 pl-3 pr-8 text-base outline-none focus-visible:ring-2 focus-visible:ring-arcane-300", value ? "border-arcane-300/60 text-arcane-100" : "border-white/15 text-slate-100")}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-3.5 h-4 w-4 text-slate-400" aria-hidden />
      </span>
    </div>
  );
}
