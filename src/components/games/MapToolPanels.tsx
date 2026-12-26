"use client";

import { useState, type ReactNode } from "react";
import { Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FogChange, SceneFog } from "@/rules/game-fog";
import { DISTANCE_UNITS, findGridScale, findGridSize, GRID_COLUMN_RANGE, GRID_OPACITY_RANGE, parseGridScale, type DistanceUnit, type SceneGrid } from "@/rules/game-grid";
import type { CreatureLabelChoice, TokenNameMode } from "@/rules/game-map-creatures";
import type { MapHistory } from "./map-history";
import { HistoryButtons, RollSwitchRows, Segmented, Stepper, SwitchRow, ToolPanel } from "./MapToolbar";
import { useCampaignRollPreferences } from "@/lib/components/dice/useRollPreferences";
import { TokenNameModePicker } from "./TokenName";
import { TokenScaleSlider } from "./TokenScaleSlider";
import { SceneVolumeSlider } from "./MapSounds";
import { PORTRAIT_SCALE_RANGE, useGameSessionStore } from "@/lib/stores/gameSessionStore";
import type { FogBrush, FogBrushSize, FogShape, useFogTool, useGridTool } from "./use-map-tools";

const NEW_GRID: SceneGrid = { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: GRID_OPACITY_RANGE.initial };
const FIT_CELLS_RANGE = { min: 1, max: 10 } as const;

export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-snug text-slate-400">{children}</p>;
}

type GridTool = ReturnType<typeof useGridTool>;
type GridPanelProps = { grid: SceneGrid | null; aspect: number | null; isSaving: boolean; onChange: (grid: SceneGrid | null) => void; tool: GridTool; onClose: () => void };

export function GridPanel({ grid, aspect, isSaving, onChange, tool, onClose }: GridPanelProps) {
  const status = grid ? <span aria-live="polite" className="text-xs text-slate-400">{isSaving ? "Зберігаю…" : "Збережено"}</span> : null;
  return (
    <ToolPanel title="Сітка й масштаб" onClose={onClose} aside={status}>
      {tool.mode === "fit" ? <FitSteps tool={tool} />
        : grid ? <ManualGrid grid={grid} aspect={aspect} onChange={onChange} tool={tool} />
        : <NewGridChoice onAdd={() => onChange(NEW_GRID)} onFit={() => tool.setMode("fit")} />}
      {grid && tool.mode !== "fit" ? (
        <div className="flex items-center gap-2 border-t border-white/10 pt-2">
          <div className="flex-1"><SwitchRow label="Показувати лінії" isChecked={grid.isVisible} onChange={(isVisible) => onChange({ ...grid, isVisible })} /></div>
          <Button type="button" variant="ghost" onClick={() => onChange(null)} className="h-11 shrink-0 px-3 text-slate-400">Прибрати</Button>
        </div>
      ) : null}
      {grid?.isVisible && tool.mode !== "fit" ? <GridOpacitySlider opacity={grid.opacity} onChange={(opacity) => onChange({ ...grid, opacity })} /> : null}
    </ToolPanel>
  );
}

function GridOpacitySlider({ opacity, onChange }: { opacity: number; onChange: (opacity: number) => void }) {
  return (
    <label className="flex w-full min-w-0 items-center gap-3 text-sm text-slate-400">
      <span className="shrink-0">Непрозорість</span>
      <input
        type="range"
        min={GRID_OPACITY_RANGE.min}
        max={GRID_OPACITY_RANGE.max}
        step={GRID_OPACITY_RANGE.step}
        value={opacity}
        aria-valuetext={`${Math.round(opacity * 100)}%`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 w-full accent-arcane-300"
      />
      <span className="w-10 shrink-0 text-right tabular-nums text-slate-300">{Math.round(opacity * 100)}%</span>
    </label>
  );
}

function FitButton({ onFit }: { onFit: () => void }) {
  return (
    <Button type="button" onClick={onFit} className="h-11 w-full gap-2">
      <Scan className="h-4 w-4" aria-hidden />
      Підігнати під намальовану сітку
    </Button>
  );
}

function NewGridChoice({ onAdd, onFit }: { onAdd: () => void; onFit: () => void }) {
  return (
    <>
      <Hint>Одна клітинка — 5 футів, масштаб можна змінити. Із сіткою працюють лінійка, області заклинань і токени стають на клітинки.</Hint>
      <FitButton onFit={onFit} />
      <Hint>Якщо на мапі вже є клітинки: обведете кілька — сітка ляже точно на них.</Hint>
      <Button type="button" variant="outline" onClick={onAdd} className="h-11 w-full">Мапа без клітинок — додати сітку</Button>
    </>
  );
}

function FitSteps({ tool }: { tool: GridTool }) {
  return (
    <>
      <ol className="list-decimal space-y-2 pl-5 text-sm leading-snug text-slate-300 marker:text-slate-400">
        <li>Наблизьте мапу, щоб добре бачити намальовані лінії.</li>
        <li>
          Оберіть розмір квадрата — що більший, то точніше.
          <Stepper
            label="Клітинок у квадраті"
            value={`${tool.cellsAcross} × ${tool.cellsAcross}`}
            onStep={(direction) => tool.setCellsAcross(tool.cellsAcross + direction)}
            canDecrease={tool.cellsAcross > FIT_CELLS_RANGE.min}
            canIncrease={tool.cellsAcross < FIT_CELLS_RANGE.max}
          />
        </li>
        <li>Проведіть пальцем рамку від кута першої клітинки до протилежного кута останньої.</li>
      </ol>
      <Button type="button" variant="ghost" onClick={() => tool.setMode("shift")} className="h-11 w-full text-slate-400">Скасувати</Button>
    </>
  );
}

function ManualGrid({ grid, aspect, onChange, tool }: { grid: SceneGrid; aspect: number | null; onChange: (grid: SceneGrid) => void; tool: GridTool }) {
  return (
    <>
      {tool.isFitted ? (
        <p role="status" className="rounded-xl bg-emerald-500/10 px-3 py-2 text-sm leading-snug text-emerald-100">
          Сітку підігнано. Поки «Сітка» відкрита, лінії видно — звірте їх із намальованими. Потім наші лінії сховаються: на мапі є свої.
        </p>
      ) : null}
      <FitButton onFit={() => tool.setMode("fit")} />
      <div className="space-y-2 border-t border-white/10 pt-2">
        <Stepper
          label="Клітинок по ширині"
          value={String(grid.columns)}
          onStep={(direction) => onChange({ ...grid, columns: grid.columns + direction })}
          canDecrease={grid.columns > GRID_COLUMN_RANGE.min}
          canIncrease={grid.columns < GRID_COLUMN_RANGE.max}
        >
          <ColumnsInput columns={grid.columns} onChange={(columns) => onChange({ ...grid, columns })} />
        </Stepper>
        <GridScaleRow grid={grid} onChange={onChange} />
        {aspect ? <GridSize grid={grid} aspect={aspect} /> : null}
        <Hint>Тягніть мапу — лінії зсуваються слідом. Двома пальцями мапа рухається й масштабується.</Hint>
      </div>
    </>
  );
}

const DISTANCE_UNIT_OPTIONS = Object.entries(DISTANCE_UNITS).map(([value, label]) => ({ value: value as DistanceUnit, label }));

/// Заклинання й далі рахують клітинку за 5 футів: інший масштаб потрібен мапам міст і регіонів, де міряють дорогу.
function GridScaleRow({ grid, onChange }: { grid: SceneGrid; onChange: (grid: SceneGrid) => void }) {
  const scale = findGridScale(grid);
  const [text, setText] = useState<string | null>(null);
  const changeDistance = (value: string) => {
    setText(value);
    const distance = Number(value.replace(",", "."));
    if (distance > 0) onChange({ ...grid, scale: parseGridScale({ ...scale, distance }) ?? undefined });
  };
  return (
    <div className="flex items-center gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-slate-300">
        <span className="flex-1">Одна клітинка</span>
        <input inputMode="decimal" value={text ?? String(scale.distance).replace(".", ",")} onChange={(event) => changeDistance(event.target.value)} onBlur={() => setText(null)} className="h-11 w-16 shrink-0 rounded-xl border border-white/10 bg-slate-950/60 text-center text-base tabular-nums text-slate-100" />
      </label>
      <Segmented<DistanceUnit> label="Одиниці відстані" value={scale.unit} options={DISTANCE_UNIT_OPTIONS} onChange={(unit) => onChange({ ...grid, scale: parseGridScale({ ...scale, unit }) ?? undefined })} />
    </div>
  );
}

function GridSize({ grid, aspect }: { grid: SceneGrid; aspect: number }) {
  const size = findGridSize({ aspect, grid });
  return (
    <p aria-live="polite" className="rounded-xl bg-white/5 px-3 py-2 text-sm text-slate-200">
      Мапа — <span className="tabular-nums">{size.columns} × {size.rows}</span> клітинок, це <span className="tabular-nums">{size.distance}</span>
    </p>
  );
}

function ColumnsInput({ columns, onChange }: { columns: number; onChange: (columns: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const change = (value: string) => {
    setText(value);
    const number = Number(value);
    if (Number.isInteger(number) && number >= GRID_COLUMN_RANGE.min && number <= GRID_COLUMN_RANGE.max) onChange(number);
  };
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label="Клітинок по ширині"
      min={GRID_COLUMN_RANGE.min}
      max={GRID_COLUMN_RANGE.max}
      value={text ?? String(columns)}
      onChange={(event) => change(event.target.value)}
      onBlur={() => setText(null)}
      className="h-11 w-16 rounded-xl border border-white/10 bg-slate-950/60 text-center text-base tabular-nums text-slate-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
    />
  );
}

type FogTool = Pick<ReturnType<typeof useFogTool>, "brush" | "setBrush" | "shape" | "setShape" | "size" | "setSize">;
type FogPanelProps = { fog: SceneFog | null; tool: FogTool; onChange: (change: FogChange) => void; history: MapHistory; isPreview: boolean; onPreviewChange: (isPreview: boolean) => void; onClose: () => void };

export function FogPanel({ fog, tool, onChange, history, isPreview, onPreviewChange, onClose }: FogPanelProps) {
  const target = tool.brush === "reveal" ? "відкрити її гравцям" : "знову сховати";
  return (
    <ToolPanel title="Туман війни" onClose={onClose}>
      <div className="grid grid-cols-2 gap-2">
        <Segmented<FogBrush> label="Що робить" value={tool.brush} onChange={tool.setBrush} options={[{ value: "reveal", label: "Відкрити" }, { value: "hide", label: "Сховати" }]} />
        <Segmented<FogShape> label="Чим" value={tool.shape} onChange={tool.setShape} options={[{ value: "rect", label: "Рамка" }, { value: "round", label: "Пензель" }]} />
      </div>
      {tool.shape === "round" ? <Segmented<FogBrushSize> label="Товщина пензля" value={tool.size} onChange={tool.setSize} options={[{ value: "thin", label: "Тонкий" }, { value: "medium", label: "Середній" }, { value: "wide", label: "Широкий" }]} /> : null}
      <Hint>
        {!fog ? "Туману ще немає — гравці бачать усю мапу. Сховайте все, а тоді відкривайте ділянки." : tool.shape === "round" ? `Водіть пальцем по мапі, щоб ${target}.` : `Обведіть пальцем ділянку, щоб ${target}.`}
      </Hint>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={() => onChange({ kind: "cover" })} className="h-11 px-2">Сховати все</Button>
        <Button type="button" variant="ghost" onClick={() => onChange({ kind: "clear" })} disabled={!fog} className="h-11 px-2 text-slate-400">Без туману</Button>
        <HistoryButtons history={history} />
      </div>
      {fog ? <SwitchRow label="Очима гравців" isChecked={isPreview} onChange={onPreviewChange} /> : null}
    </ToolPanel>
  );
}

type NameModeControl = { mode: TokenNameMode; onChange: (mode: TokenNameMode) => void };
type ViewPanelProps = {
  hasGrid: boolean;
  tokenScale: number;
  onTokenScaleChange: (scale: number) => void;
  heroNames: NameModeControl;
  creatureNames: NameModeControl | null;
  cutoutOutline: { isOn: boolean; onChange: (isOn: boolean) => void };
  partyPortraits: { isOn: boolean; onChange: (isOn: boolean) => void };
  weather: { isOn: boolean; onChange: (isOn: boolean) => void } | null;
  waterMotion: { isOn: boolean; onChange: (isOn: boolean) => void } | null;
  onClose: () => void;
};

export function ViewPanel({ hasGrid, tokenScale, onTokenScaleChange, heroNames, creatureNames, cutoutOutline, partyPortraits, weather, waterMotion, onClose }: ViewPanelProps) {
  return (
    <ToolPanel title="Вигляд" onClose={onClose}>
      {hasGrid ? <Hint>Токени займають клітинки сітки й ростуть разом із мапою.</Hint> : <TokenScaleSlider scale={tokenScale} onChange={onTokenScaleChange} />}
      <TokenNameModePicker label="Імена героїв" mode={heroNames.mode} onChange={heroNames.onChange} />
      <CreatureLabelsPicker />
      {creatureNames ? <TokenNameModePicker label="Імена істот" mode={creatureNames.mode} onChange={creatureNames.onChange} /> : null}
      <SwitchRow label="Портрети героїв поза боєм" isChecked={partyPortraits.isOn} onChange={partyPortraits.onChange} />
      <SwitchRow label="Кольорова обвідка прозорих токенів" isChecked={cutoutOutline.isOn} onChange={cutoutOutline.onChange} />
      <DevicePreferenceRows />
      <SceneVolumeSlider />
      {weather ? <SwitchRow label="Показувати погоду в мене" isChecked={weather.isOn} onChange={weather.onChange} /> : null}
      {waterMotion ? <SwitchRow label="Рух води й лави в мене" isChecked={waterMotion.isOn} onChange={waterMotion.onChange} /> : null}
      <Hint>Щоб показати всім точку на мапі, утримуйте на ній палець або кнопку миші.</Hint>
    </ToolPanel>
  );
}

const CREATURE_LABEL_OPTIONS: Array<{ value: CreatureLabelChoice; label: string }> = [
  { value: "all", label: "Усі" },
  { value: "named", label: "Лише НІПи" },
  { value: "none", label: "Жодних" },
];

function CreatureLabelsPicker() {
  const creatureLabels = useGameSessionStore((state) => state.creatureLabels);
  return (
    <div className="grid gap-1 text-sm text-slate-400">
      <span>Підписи істот на мапі</span>
      <Segmented label="Підписи істот на мапі" value={creatureLabels} options={CREATURE_LABEL_OPTIONS} onChange={(value) => useGameSessionStore.getState().setViewPreferences({ creatureLabels: value })} />
    </div>
  );
}

function DevicePreferenceRows() {
  const areDiceAnimated = useGameSessionStore((state) => state.areDiceAnimated);
  const portraitScale = useGameSessionStore((state) => state.portraitScale);
  const campaign = useCampaignRollPreferences();
  const { setViewPreferences } = useGameSessionStore.getState();
  return (
    <>
      <SwitchRow label="Анімація кубиків" isChecked={areDiceAnimated} onChange={(isOn) => setViewPreferences({ areDiceAnimated: isOn })} />
      <RollSwitchRows campaign={campaign} />
      <label className="flex w-full min-w-0 items-center gap-3 text-sm text-slate-400">
        <span className="shrink-0">Розмір портретів</span>
        <input type="range" min={PORTRAIT_SCALE_RANGE.min} max={PORTRAIT_SCALE_RANGE.max} step={PORTRAIT_SCALE_RANGE.step} value={portraitScale} onChange={(event) => setViewPreferences({ portraitScale: Number(event.target.value) })} className="h-11 w-full accent-arcane-300" />
        <span className="w-10 shrink-0 text-right tabular-nums">{portraitScale}%</span>
      </label>
    </>
  );
}
