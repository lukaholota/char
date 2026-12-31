"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ALL_IMPACT_LAYERS, type ImpactLayers } from "@/rules/world3d/combat/impacts";
import type { Ruleset } from "@/rules/types";
import { SwitchRow } from "../../../MapToolbar";
import { SoundPanel } from "../../sound/SoundPanel";
import type { Quality } from "../../world-stage";
import { GALLERY_ENTRIES, GALLERY_OUTCOMES, type GalleryOutcome } from "./gallery-cues";
import { GalleryStage } from "./gallery-stage";

const SPEEDS = [1, 0.5, 0.25, 0.1];
const DISTANCES = [3, 5, 15, 30, 45];
const HOURS = [{ hour: 13, label: "День" }, { hour: 18.4, label: "Вечір" }, { hour: 23, label: "Ніч" }];
const LAYER_NAMES: Record<keyof ImpactLayers, string> = { flash: "Спалах", sound: "Звук удару", particles: "Частинки", reaction: "Реакція", hitStop: "Стоп-кадр", shake: "Тряска камери" };
const LAYERS = Object.keys(LAYER_NAMES) as (keyof ImpactLayers)[];
const NO_LAYERS = Object.fromEntries(LAYERS.map((layer) => [layer, false])) as ImpactLayers;
const OUTCOME_NAMES: Record<GalleryOutcome, string> = { hit: "Влучання", crit: "Критичне", down: "Падіння", miss: "Промах", saved: "Врятувався", healed: "Лікування" };
const TURN_PER_PIXEL = 0.006;

/// Перегляд ефектів для розробки: той самий програвач, що й у грі, без кімнати й бази.
export function EffectGallery() {
  const [quality, setQuality] = useState<Quality>("high");
  const [isCalm, setCalm] = useState(false);
  const [hour, setHour] = useState(18.4);
  const [ruleset, setRuleset] = useState<Ruleset>("RULES_2014");
  const [entry, setEntry] = useState(GALLERY_ENTRIES[0]);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase().replace(/[\s']+/g, "-");
  const found = GALLERY_ENTRIES.filter((item) => item.key.includes(wanted));
  const [outcome, setOutcome] = useState<GalleryOutcome>("hit");
  const [isHidden, setHidden] = useState(false);
  const [hasLich, setLich] = useState(false);
  const [distanceFeet, setDistance] = useState(30);
  const [targetIndex, setTarget] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [isPaused, setPaused] = useState(false);
  const [isReady, setReady] = useState(false);
  const hostRef = useRef<HTMLDivElement>(null);
  const [layers, setLayers] = useState(ALL_IMPACT_LAYERS);
  const clockRef = useRef<HTMLSpanElement>(null);
  const statsRef = useRef<HTMLParagraphElement>(null);
  const stageRef = useRef<GalleryStage | null>(null);
  const show = { entry, ruleset, outcome, isHidden, distanceFeet, targetIndex, hasLich, layers };
  const showRef = useRef(show);

  useEffect(() => { showRef.current = show; });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    const overlay = document.createElement("div");
    canvas.className = "absolute inset-0 h-full w-full touch-none";
    overlay.className = "pointer-events-none absolute inset-0 overflow-hidden";
    host.append(canvas, overlay);
    const stage = new GalleryStage({
      canvas, overlay, quality, isCalm, hour,
      onTime: (seconds) => { if (clockRef.current) clockRef.current.textContent = `${Math.round(seconds * 1000)} мс`; },
      onStats: ({ frameMs, draws, programs }) => { if (statsRef.current) statsRef.current.textContent = `Кадр ${frameMs.toFixed(1)} мс · draw calls ${draws} · програм ${programs}`; },
    });
    const resizing = new ResizeObserver(() => stage.resize(host.clientWidth, host.clientHeight));
    resizing.observe(host);
    stageRef.current = stage;
    void stage.open().then(() => { setReady(true); if (stageRef.current === stage) stage.play(showRef.current); });
    return () => { stageRef.current = null; setReady(false); resizing.disconnect(); stage.dispose(); canvas.remove(); overlay.remove(); };
  }, [quality, isCalm, hour]);

  useEffect(() => {
    if (isReady) stageRef.current?.play({ entry, ruleset, outcome, isHidden, distanceFeet, targetIndex, hasLich, layers });
  }, [isReady, entry, ruleset, outcome, isHidden, distanceFeet, targetIndex, hasLich, layers]);

  useEffect(() => {
    if (stageRef.current) Object.assign(stageRef.current, { speed, isPaused });
  }, [speed, isPaused, isReady]);

  /// Із Shift камера їде вбік, а не обертається: дрібне на долоні треба підвести в середину кадру.
  const moveView = (event: PointerEvent<HTMLElement>) => {
    if (!event.buttons) return;
    if (event.shiftKey) stageRef.current?.pan(event.movementX, event.movementY, event.currentTarget.clientHeight);
    else stageRef.current?.look({ x: -event.movementX * TURN_PER_PIXEL, y: event.movementY * TURN_PER_PIXEL }, 1);
  };
  const stepFrame = () => { setPaused(true); stageRef.current?.stepFrame(); };
  const replay = () => { setPaused(false); stageRef.current?.replay(); };

  return (
    <main className="fixed inset-0 flex flex-col bg-slate-950 text-slate-200 md:flex-row">
      <div ref={hostRef} role="img" aria-label="Двір млина" onPointerMove={moveView} onWheel={(event) => stageRef.current?.look({ x: 0, y: 0 }, event.deltaY > 0 ? 1.12 : 0.89)} className="relative min-h-0 flex-1" />
      <aside aria-label="Керування ефектами" className="flex max-h-[50dvh] w-full flex-col gap-3 overflow-y-auto border-white/10 p-3 md:max-h-none md:w-80 md:border-l">
        <div className="flex items-center gap-2">
          <Button type="button" className="h-11 flex-1 gap-2" onClick={replay} disabled={!isReady}><RotateCcw className="h-4 w-4" aria-hidden />Ще раз</Button>
          <Button type="button" variant="outline" className="h-11 w-11 p-0" onClick={() => setPaused(!isPaused)} aria-label={isPaused ? "Продовжити" : "Пауза"}>{isPaused ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}</Button>
          <Button type="button" variant="outline" className="h-11 w-11 p-0" onClick={stepFrame} aria-label="Один кадр"><SkipForward className="h-4 w-4" aria-hidden /></Button>
          <span ref={clockRef} className="w-16 text-right text-sm tabular-nums text-slate-400" />
        </div>
        <p ref={statsRef} className="text-sm tabular-nums text-slate-400" />
        <Input type="search" aria-label="Пошук ефекту" placeholder="fireball, hold person…" value={query} onChange={(event) => setQuery(event.target.value)} className="h-11 shrink-0" />
        <Choice label="Ефект" options={found.map((item) => ({ value: item, label: item.key }))} value={entry} onChange={setEntry} className="max-h-48 overflow-y-auto" />
        {!found.length && <p className="text-sm text-slate-400">Такого ефекту немає.</p>}
        <Choice label="Швидкість" options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} value={speed} onChange={setSpeed} />
        <Choice label="Відстань" options={DISTANCES.map((value) => ({ value, label: `${value} фт` }))} value={distanceFeet} onChange={setDistance} />
        <Choice label="Ціль" options={[0, 1].map((value) => ({ value, label: `Ціль ${value + 1}` }))} value={targetIndex} onChange={setTarget} />
        <Choice label="Наслідок" options={GALLERY_OUTCOMES.map((value) => ({ value, label: OUTCOME_NAMES[value] }))} value={outcome} onChange={setOutcome} />
        <Choice label="Редакція" options={[{ value: "RULES_2014" as Ruleset, label: "2014" }, { value: "RULES_2024" as Ruleset, label: "2024" }]} value={ruleset} onChange={setRuleset} />
        <Choice label="Час доби" options={HOURS.map((item) => ({ value: item.hour, label: item.label }))} value={hour} onChange={setHour} />
        <SwitchRow label="Прихований нападник" isChecked={isHidden} onChange={setHidden} />
        <SwitchRow label="Перша ціль — ліч" isChecked={hasLich} onChange={setLich} />
        <SwitchRow label="Легкий профіль" isChecked={quality === "light"} onChange={(isLight) => setQuality(isLight ? "light" : "high")} />
        <SwitchRow label="Менше руху" isChecked={isCalm} onChange={setCalm} />
        <fieldset>
          <legend className="mb-1 text-sm text-slate-400">Шари удару</legend>
          {LAYERS.map((layer) => <SwitchRow key={layer} label={LAYER_NAMES[layer]} isChecked={layers[layer]} onChange={(isOn) => setLayers({ ...layers, [layer]: isOn })} />)}
          <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setLayers(Object.values(layers).some(Boolean) ? NO_LAYERS : ALL_IMPACT_LAYERS)}>{Object.values(layers).some(Boolean) ? "Вимкнути все" : "Увімкнути все"}</Button>
        </fieldset>
        <SoundPanel onClose={() => {}} />
      </aside>
    </main>
  );
}

function Choice<Value>({ label, options, value, onChange, className }: { label: string; options: { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void; className?: string }) {
  return (
    <fieldset className="shrink-0">
      <legend className="mb-1 text-sm text-slate-400">{label}</legend>
      <div className={cn("flex flex-wrap gap-1", className)}>
        {options.map((option) => (
          <button key={option.label} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)} className={cn("min-h-11 rounded-xl border px-3 text-sm", option.value === value ? "border-arcane-300/60 bg-arcane-300/15 text-arcane-100" : "border-white/10 text-slate-300 hover:bg-white/10")}>{option.label}</button>
        ))}
      </div>
    </fieldset>
  );
}
