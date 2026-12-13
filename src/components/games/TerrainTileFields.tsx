"use client";

import { ChevronDown, Pipette } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { buildDefaultLook, buildTilePreviewUrl, MAP_TILES, nameTile, TILE_CATEGORIES, findMapTile, type TileCategory } from "@/lib/refs/map-tiles";
import { FLOW_RANGES, TERRAIN_LIMITS, TILE_RANGES, WATER_FLOW, type TileFlow, type TileLook } from "@/rules/map-terrain";
import { TokenImageLibrary } from "./CreatureImageSection";
import { FoldSection, SwitchRow } from "./MapToolbar";
import { buildTileFill, loadTiles } from "./terrain-textures";
import { useTilePickerField } from "./use-tile-picker";

type Section = TileCategory | "used" | "own";
type Range = { min: number; max: number; step: number };
type RangeRowProps = { label: string; value: number; range: Range; shown: string; onChange: (value: number) => void };

const LOOK_FIELDS: ReadonlyArray<{ field: keyof typeof TILE_RANGES; label: string; unit: string }> = [
  { field: "scale", label: "Розмір малюнка", unit: "%" },
  { field: "hue", label: "Відтінок", unit: "°" },
  { field: "saturation", label: "Насиченість", unit: "%" },
  { field: "brightness", label: "Яскравість", unit: "%" },
  { field: "contrast", label: "Контрастність", unit: "%" },
];
const FLOW_FIELDS: ReadonlyArray<{ field: keyof TileFlow; label: string; unit: string }> = [
  { field: "driftX", label: "Течія вправо", unit: "кл./с" },
  { field: "driftY", label: "Течія вниз", unit: "кл./с" },
  { field: "waveX", label: "Хвилі вбік", unit: "кл." },
  { field: "waveY", label: "Хвилі вгору й вниз", unit: "кл." },
  { field: "waveLength", label: "Довжина хвилі", unit: "кл." },
  { field: "waveSpeed", label: "Швидкість хвиль", unit: "/с" },
];
const formatNumber = (value: number) => String(Math.round(value * 100) / 100).replace(".", ",").replace("-", "−");
const writeLookKey = (look: TileLook) => JSON.stringify(look);

export function RangeRow({ label, value, range, shown, onChange }: RangeRowProps) {
  return (
    <label className="grid min-h-11 grid-cols-[1fr_auto] items-center gap-x-3 text-sm text-slate-300">
      <span>{label}</span>
      <output aria-hidden className="tabular-nums">{shown}</output>
      <input type="range" min={range.min} max={range.max} step={range.step} value={value} aria-label={label} aria-valuetext={shown} onChange={(event) => onChange(Number(event.target.value))} className="col-span-2 h-8 w-full accent-arcane-300" />
    </label>
  );
}

export const CellsRow = ({ onChange, ...props }: Omit<RangeRowProps, "shown">) => <RangeRow {...props} shown={`${formatNumber(props.value)} кл.`} onChange={onChange} />;

type FieldProps = { label: string; look: TileLook; usedLooks: TileLook[]; onChange: (look: TileLook) => void };

export function TileField({ label, look, usedLooks, onChange }: FieldProps) {
  const [isOpen, setIsOpen] = useState(false);
  const contentId = useId();
  const picking = useTilePickerField(onChange);
  return (
    <div className="rounded-xl border border-white/10">
      <div className="flex items-center gap-1 pr-1">
        <button type="button" aria-expanded={isOpen} aria-controls={contentId} onClick={() => setIsOpen(!isOpen)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left hover:bg-white/5">
          <TileThumb look={look} className="h-11 w-11 shrink-0 rounded-lg" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-slate-200">{label}</span>
            <span className="block truncate text-sm text-slate-400">{look.note || nameTile(look.tile)}</span>
          </span>
          <ChevronDown className={cn("mr-1 h-4 w-4 shrink-0 text-slate-400", isOpen && "rotate-180")} aria-hidden />
        </button>
        <button type="button" aria-label={`${label}: взяти з мапи`} title="Взяти плитку з мапи" aria-pressed={picking.isPicking} onClick={picking.toggle} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10", picking.isPicking && "bg-arcane-300/20 text-arcane-100 ring-1 ring-arcane-300")}><Pipette className="h-4 w-4" aria-hidden /></button>
      </div>
      <p role="status" className={cn("px-2 text-sm text-amber-100", picking.isPicking && "pb-2")}>{picking.isPicking ? (picking.isMissed ? "Тут плитки немає — торкніться намальованого." : "Торкніться плитки на мапі.") : null}</p>
      {isOpen ? (
        <div id={contentId} className="space-y-2 p-2 pt-1">
          <TilePalette look={look} usedLooks={usedLooks} onChange={onChange} />
          <TileLookSettings look={look} onChange={onChange} />
        </div>
      ) : null}
    </div>
  );
}

const buildTileFilter = ({ hue, saturation, brightness, contrast }: TileLook) => `hue-rotate(${hue}deg) saturate(${saturation}%) brightness(${brightness}%) contrast(${contrast}%)`;

function TileThumb({ look, className }: { look: TileLook; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- мініатюра плитки вже стиснута до 96 px
    <img src={buildTilePreviewUrl(look.tile)} alt="" loading="lazy" decoding="async" width={96} height={96} draggable={false} className={cn("object-cover", className)} style={{ filter: buildTileFilter(look) }} />
  );
}

function TilePalette({ look, usedLooks, onChange }: Omit<FieldProps, "label">) {
  const [section, setSection] = useState<Section>(() => findMapTile(look.tile)?.category ?? "own");
  const shown = section === "used" ? usedLooks : MAP_TILES.filter((tile) => tile.category === section).map((tile) => buildDefaultLook(tile.key));
  return (
    <>
      <select value={section} onChange={(event) => setSection(event.target.value as Section)} aria-label="Категорія плиток" className="h-11 w-full rounded-xl border border-white/15 bg-slate-950 px-3 text-base text-slate-100">
        {usedLooks.length ? <option value="used">Уже на цій мапі</option> : null}
        {TILE_CATEGORIES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        <option value="own">Свої плитки</option>
      </select>
      {section === "own" ? (
        <TokenImageLibrary chosenKey={look.tile} cropTitle="Своя плитка" onPick={async (imageKey) => onChange(buildDefaultLook(imageKey))} />
      ) : (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))]">
          {shown.map((option) => {
            const isChosen = section === "used" ? writeLookKey(option) === writeLookKey(look) : option.tile === look.tile;
            return (
              <li key={writeLookKey(option)}>
                <button type="button" aria-pressed={isChosen} aria-label={option.note || nameTile(option.tile)} title={option.note || undefined} onClick={() => onChange(option)} className={cn("block aspect-square w-full min-h-11 overflow-hidden rounded-xl border border-white/10 hover:border-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-arcane-300", isChosen && "ring-2 ring-arcane-300")}>
                  <TileThumb look={option} className="h-full w-full" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

const SAMPLE_CELLS = 8;

/// Та сама заливка, що й на мапі: тут видно і масштаб, і випадковий поворот.
function TileSample({ look }: { look: TileLook }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let isCurrent = true;
    void loadTiles([look.tile]).then(() => {
      const [canvas, context] = [canvasRef.current, canvasRef.current?.getContext("2d")];
      if (!isCurrent || !canvas || !context) return;
      const cell = canvas.width / SAMPLE_CELLS;
      context.fillStyle = buildTileFill(context, look, cell);
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "rgba(0, 0, 0, 0.35)";
      for (let at = cell; at < canvas.width; at += cell) {
        context.fillRect(at, 0, 1, canvas.height);
        context.fillRect(0, at, canvas.width, 1);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [look]);
  return <canvas ref={canvasRef} width={640} height={320} role="img" aria-label="Зразок плитки на сітці" className="mb-2 aspect-[2/1] w-full rounded-xl" />;
}

function TileLookSettings({ look, onChange }: { look: TileLook; onChange: (look: TileLook) => void }) {
  const original = { ...buildDefaultLook(look.tile), note: look.note };
  return (
    <FoldSection title="Налаштувати плитку" isOpenAtStart={false}>
      <TileSample look={look} />
      <label className="grid gap-1 pb-2 text-sm text-slate-300">
        Опис (бачите лише ви)
        <Input value={look.note} maxLength={TERRAIN_LIMITS.note} onChange={(event) => onChange({ ...look, note: event.target.value })} className="h-11" />
      </label>
      <SwitchRow label="Випадковий поворот плиток" isChecked={look.isShuffled} onChange={(isShuffled) => onChange({ ...look, isShuffled })} />
      {LOOK_FIELDS.map(({ field, label, unit }) => (
        <RangeRow key={field} label={label} value={look[field]} range={TILE_RANGES[field]} shown={`${formatNumber(look[field])}${unit}`} onChange={(value) => onChange({ ...look, [field]: value })} />
      ))}
      <SwitchRow label="Складна місцевість" isChecked={look.isDifficult} onChange={(isDifficult) => onChange({ ...look, isDifficult })} />
      <SwitchRow label="Це вода" isChecked={look.isWater} onChange={(isWater) => onChange({ ...look, isWater, flow: isWater ? (look.flow ?? WATER_FLOW) : look.flow })} />
      <SwitchRow label="Плитка рухається" isChecked={look.flow !== null} onChange={(isMoving) => onChange({ ...look, flow: isMoving ? (original.flow ?? WATER_FLOW) : null })} />
      {look.flow
        ? FLOW_FIELDS.map(({ field, label, unit }) => (
            <RangeRow key={field} label={label} value={look.flow![field]} range={FLOW_RANGES[field]} shown={`${formatNumber(look.flow![field])} ${unit}`} onChange={(value) => onChange({ ...look, flow: { ...look.flow!, [field]: value } })} />
          ))
        : null}
      <Button type="button" variant="ghost" disabled={writeLookKey(look) === writeLookKey(original)} onClick={() => onChange(original)} className="min-h-11 w-full">Скинути налаштування</Button>
    </FoldSection>
  );
}
