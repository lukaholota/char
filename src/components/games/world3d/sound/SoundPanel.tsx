"use client";

import { useState } from "react";
import { Music } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import type { GameSessionView } from "@/server/db/game-sessions";
import { SoundsPanel, SoundUnlockButton } from "../../MapSounds";
import { SwitchRow, ToolPanel } from "../../MapToolbar";
import { useSoundLevels, type SoundLevels } from "./sound-levels";

const LEVELS: { name: keyof SoundLevels; label: string }[] = [
  { name: "overall", label: "Звуки світу" },
  { name: "ambience", label: "Довкілля" },
  { name: "steps", label: "Кроки й двері" },
  { name: "combat", label: "Бій" },
  { name: "magic", label: "Магія" },
];

/// Рівні лише для цього пристрою: решта кімнати чує світ по-своєму.
export function SoundPanel({ view, isFlat, onClose }: { view?: GameSessionView; isFlat?: boolean; onClose: () => void }) {
  const { isOn, levels, switchSound, setLevel } = useSoundLevels();
  const { sceneVolume, setSceneVolume, isSoundOn, toggleSound } = useGameSessionStore();
  const [isDirecting, setDirecting] = useState(false);
  if (view && isDirecting) return <SoundsPanel view={view} onClose={() => setDirecting(false)} />;
  return (
    <ToolPanel title="Звук" onClose={onClose}>
      <SoundUnlockButton className="h-11 w-full justify-center" />
      {isFlat ? <SpellSoundRows /> : (
        <>
          <SwitchRow label="Чути світ" isChecked={isOn} onChange={switchSound} />
          <div>
            {LEVELS.map(({ name, label }) => <LevelRow key={name} label={label} percent={levels[name]} isDisabled={!isOn} onChange={(percent) => setLevel(name, percent)} />)}
          </div>
        </>
      )}
      <LevelRow label="Музика й фон" percent={sceneVolume} onChange={setSceneVolume} />
      <SwitchRow label="Звук нового кидка" isChecked={isSoundOn} onChange={toggleSound} />
      <p className="text-sm text-slate-400">Гучність діє лише на цьому пристрої.</p>
      {view?.myRole === "GM" && !view.isArchived ? (
        <section aria-label="Для всіх на сцені" className="space-y-1.5 border-t border-white/10 pt-3">
          <h3 className="text-sm text-slate-400">Для всіх на сцені</h3>
          <Button type="button" variant="outline" className="h-11 w-full gap-2" onClick={() => setDirecting(true)}><Music className="h-4 w-4" aria-hidden />Музика й ефекти сцени</Button>
        </section>
      ) : null}
    </ToolPanel>
  );
}

/// На пласкій мапі зі звуків світу чути лише заклинання.
export function SpellSoundRows() {
  const { isOn, levels, switchSound, setLevel } = useSoundLevels();
  return (
    <div>
      <SwitchRow label="Чути заклинання" isChecked={isOn} onChange={switchSound} />
      <LevelRow label="Заклинання" percent={levels.magic} isDisabled={!isOn} onChange={(percent) => setLevel("magic", percent)} />
    </div>
  );
}

function LevelRow({ label, percent, isDisabled, onChange }: { label: string; percent: number; isDisabled?: boolean; onChange: (percent: number) => void }) {
  return (
    <label className="flex w-full min-w-0 items-center gap-3 text-sm text-slate-300">
      <span className="w-24 shrink-0">{label}</span>
      <input type="range" min={0} max={100} step={5} value={percent} disabled={isDisabled} aria-valuetext={`${percent}%`} onChange={(event) => onChange(Number(event.target.value))} className="h-11 w-full min-w-0 accent-arcane-300 disabled:opacity-40" />
      <span className="w-10 shrink-0 text-right tabular-nums text-slate-400">{percent}%</span>
    </label>
  );
}
