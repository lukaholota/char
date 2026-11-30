"use client";

import { SCATTER_SPREAD_RANGE, useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { SwitchRow } from "./MapToolbar";

export function ObjectScatterControls() {
  const scatter = useGameSessionStore((state) => state.objectScatter);
  const change = (patch: Partial<typeof scatter>) => useGameSessionStore.getState().setViewPreferences({ objectScatter: { ...scatter, ...patch } });
  const percent = Math.round(scatter.sizeSpread * 100);
  return (
    <div className="grid gap-1 border-t border-white/10 pt-2">
      <SwitchRow label="Копії з розкидом" isChecked={scatter.isOn} onChange={(isOn) => change({ isOn })} />
      {scatter.isOn ? (
        <label className="flex w-full min-w-0 items-center gap-3 text-sm text-slate-400">
          <span className="shrink-0">Розмір</span>
          <input type="range" min={SCATTER_SPREAD_RANGE.min} max={SCATTER_SPREAD_RANGE.max} step={SCATTER_SPREAD_RANGE.step} value={scatter.sizeSpread} onChange={(event) => change({ sizeSpread: Number(event.target.value) })} aria-valuetext={`±${percent}%`} className="h-11 w-full accent-arcane-300" />
          <span className="w-12 shrink-0 text-right tabular-nums">±{percent}%</span>
        </label>
      ) : null}
      <p className="text-sm leading-snug text-slate-400">{scatter.isOn ? "Кожна копія — з випадковим поворотом і розміром. Ctrl/⌘+V кладе її під курсор." : "Ctrl/⌘+V кладе копію під курсор, з Shift — разово з розкидом."}</p>
    </div>
  );
}
