"use client";

import { ArrowUp, CircleOff, Flame, PencilLine, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { EFFECT_HEADINGS, EFFECT_LEVELS, hasHeading, LASTING_EFFECT_KINDS, type LastingEffect, type LastingEffectKind } from "@/rules/lasting-effects";
import { tileLook } from "./ColorSpectrumPicker";
import { DrawingSizeSlider } from "./DrawingSizeSlider";
import { Segmented } from "./MapToolbar";
import type { DrawnLookKey } from "./use-map-drawings";

export const EFFECT_NAMES: Record<LastingEffectKind, { label: string; size: string; icon: LucideIcon }> = {
  fire: { label: "Вогонь", size: "Розмір полумʼя", icon: Flame },
  lightning: { label: "Блискавка", size: "Розмір розрядів", icon: Zap },
};
const LOOK_OPTIONS = [{ value: "plain" as DrawnLookKey, label: "Малюнок", icon: PencilLine }, ...LASTING_EFFECT_KINDS.map((kind) => ({ value: kind as DrawnLookKey, label: EFFECT_NAMES[kind].label, icon: EFFECT_NAMES[kind].icon }))];
const HEADING_NAMES = ["Вітер угору ліворуч", "Вітер угору", "Вітер угору праворуч", "Вітер ліворуч", "Без вітру", "Вітер праворуч", "Вітер униз ліворуч", "Вітер униз", "Вітер униз праворуч"];

export const DrawnLookPicker = ({ value, onChange }: { value: DrawnLookKey; onChange: (value: DrawnLookKey) => void }) => <Segmented label="Чим малювати" value={value} onChange={onChange} options={LOOK_OPTIONS} />;

/// Повзунок показує нове значення одразу (onPreview), а зберігає, коли його відпустили.
export function EffectMovementOptions({ effect, onPreview, onChange }: { effect: LastingEffect; onPreview?: (effect: LastingEffect) => void; onChange: (effect: LastingEffect) => void }) {
  const preview = onPreview ?? onChange;
  const commit = onPreview ? onChange : undefined;
  return (
    <>
      <DrawingSizeSlider label="Сила" size={effect.power} min={EFFECT_LEVELS.min} max={EFFECT_LEVELS.max} onPreview={(power) => preview({ ...effect, power })} onCommit={commit && ((power) => commit({ ...effect, power }))} />
      <DrawingSizeSlider label="Швидкість" size={effect.speed} min={EFFECT_LEVELS.min} max={EFFECT_LEVELS.max} onPreview={(speed) => preview({ ...effect, speed })} onCommit={commit && ((speed) => commit({ ...effect, speed }))} />
      {hasHeading(effect.kind) ? (
        <div className="flex items-center justify-between gap-3">
          <p aria-hidden className="text-sm text-slate-300">{HEADING_NAMES[EFFECT_HEADINGS.findIndex((heading) => heading === effect.heading)] ?? "Вітер"}</p>
          <div role="radiogroup" aria-label="Вітер" className="grid shrink-0 grid-cols-3 gap-1">
            {EFFECT_HEADINGS.map((heading, index) => (
              <button key={HEADING_NAMES[index]} type="button" role="radio" aria-checked={effect.heading === heading} aria-label={HEADING_NAMES[index]} title={HEADING_NAMES[index]} onClick={() => onChange({ ...effect, heading })} className={cn(tileLook(effect.heading === heading), "w-11")}>
                {heading === null ? <CircleOff className="h-4 w-4 text-slate-400" aria-hidden /> : <ArrowUp className="h-4 w-4 text-slate-200" style={{ rotate: `${heading + 90}deg` }} aria-hidden />}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
