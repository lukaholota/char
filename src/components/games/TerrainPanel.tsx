"use client";

import { ArrowDownToLine, ArrowUpToLine, Copy, PaintBucket, RotateCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { listItemLooks, type BrushTip, type EraseTarget, type TerrainItem, type TileLook } from "@/rules/map-terrain";
import type { MapHistory } from "./map-history";
import { HistoryButtons, Segmented, SwitchRow, ToolPanel } from "./MapToolbar";
import { drawStrokeMask } from "./terrain-canvas";
import { BRUSH_CELLS, buildRoomParts, buildStrokeParts, buildWallParts, readBrushStyle, readRoomStyle, readWallLineStyle, ROUNDING_CELLS, WALL_CELLS, type BrushStyle, type RoomStyle, type WallChoice, type WallLineStyle, type WallMaterial } from "./terrain-style";
import { CellsRow, RangeRow, TileField } from "./TerrainTileFields";
import { TilePickerContext } from "./use-tile-picker";
import { DELETE_KEYS, useMapKey } from "./use-map-key";
import type { MapTerrain, TerrainMode, TerrainShape } from "./use-map-terrain";

const MODES: Array<{ value: TerrainMode; label: string }> = [
  { value: "room", label: "Кімната" },
  { value: "wall", label: "Стіна" },
  { value: "brush", label: "Пензлик" },
  { value: "erase", label: "Гумка" },
  { value: "edit", label: "Правка" },
];
const SHAPES: Array<{ value: TerrainShape; label: string }> = [
  { value: "rect", label: "Прямокутник" },
  { value: "circle", label: "Коло" },
  { value: "polygon", label: "Многокутник" },
  { value: "octagon", label: "Восьмикутник" },
  { value: "arch", label: "Арка" },
  { value: "cross", label: "Хрест" },
  { value: "freehand", label: "Від руки" },
];
const MATERIALS: Array<{ value: WallMaterial; label: string }> = [
  { value: "tile", label: "Плитка" },
  { value: "hidden", label: "Невидимі" },
  { value: "none", label: "Без стін" },
];
const TIPS: Array<{ value: BrushTip; label: string }> = [
  { value: "soft", label: "Мʼякий" },
  { value: "hard", label: "Чіткий" },
  { value: "rough", label: "Рваний" },
  { value: "patchy", label: "Плями" },
  { value: "hatched", label: "Штрихи" },
  { value: "splatter", label: "Бризки" },
  { value: "grainy", label: "Зерно" },
];
const ERASE_TARGETS: Array<{ value: EraseTarget; label: string }> = [
  { value: "both", label: "Усе" },
  { value: "floor", label: "Підлогу" },
  { value: "walls", label: "Стіни" },
];
const PAINT_MODES: Array<{ value: "paint" | "erase"; label: string }> = [
  { value: "paint", label: "Малювати" },
  { value: "erase", label: "Стирати" },
];
const HINTS: Record<TerrainMode, string> = {
  room: "Протягніть по мапі — і кімната готова. Кімнати, що перекриваються, зливаються в одну будівлю.",
  wall: "Протягніть — і стіна готова. Або ставте кути по черзі й натисніть Enter чи «Завершити».",
  brush: "Ведіть по мапі: дороги, береги, галявини. «Стирати» прибирає лише мазки пензлика.",
  erase: "Виріжте з будівлі частину стін, підлоги або все разом.",
  edit: "Торкніться намальованого, щоб вибрати. Тягніть середину, щоб пересунути, кути — щоб змінити форму, ручки рамки — щоб повернути чи змінити розмір.",
};
const POLYGON_HINT = "Торкайтеся мапи, щоб ставити кути. Перший кут замикає форму, Enter — теж.";
const FREEHAND_HINT = "Обведіть контур одним рухом — печеру, острів чи озеро. Він замкнеться сам.";
const NO_KEYS: string[] = [];
const ENTER_KEYS = ["Enter"];
const OPACITY = { min: 5, max: 100, step: 5 };

const listUsedLooks = (items: readonly TerrainItem[]) => [...new Map(items.flatMap(listItemLooks).map((look) => [JSON.stringify(look), look])).values()].reverse();

export function TerrainPanel({ terrain, history, onClose }: { terrain: MapTerrain; history: MapHistory; onClose: () => void }) {
  const { mode, chosen, items } = terrain;
  const usedLooks = useMemo(() => listUsedLooks(items ?? []), [items]);
  const isDrafting = terrain.vertices.length > 0;
  const areaShape = mode === "erase" ? terrain.eraseShape : terrain.shape;
  useMapKey(chosen ? DELETE_KEYS : NO_KEYS, terrain.removeChosen);
  useMapKey(isDrafting ? ENTER_KEYS : NO_KEYS, terrain.finishDraft);
  return (
    <TilePickerContext.Provider value={terrain.picker}>
      <ToolPanel title="Місцевість" onClose={onClose} aside={<HistoryButtons history={history} />}>
        {isDrafting ? (
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" onClick={terrain.finishDraft} disabled={terrain.vertices.length < terrain.minVertices} className="h-11">Завершити</Button>
            <Button type="button" variant="outline" onClick={terrain.dropDraft} className="h-11">Скасувати</Button>
          </div>
        ) : null}
        <Segmented label="Чим малювати" value={mode} options={MODES} onChange={terrain.setMode} />
        <p className="text-sm leading-snug text-slate-400">{terrain.isPolygon ? POLYGON_HINT : (mode === "room" || mode === "erase") && areaShape === "freehand" ? FREEHAND_HINT : HINTS[mode]}</p>
        {items === null ? <p role="status" className="text-sm text-slate-300">Завантажуємо місцевість…</p> : null}
        {terrain.isFull && mode !== "edit" ? <p role="status" className="text-sm text-amber-100">На мапі забагато намальованого — приберіть зайве в «Правці».</p> : null}
        {mode === "room" || mode === "erase" ? <Segmented label="Форма" value={areaShape} options={SHAPES} onChange={mode === "erase" ? terrain.setEraseShape : terrain.setShape} isTwoRows /> : null}
        {mode === "room" ? (
          <>
            <RoomFields style={terrain.roomStyle} usedLooks={usedLooks} onChange={terrain.setRoomStyle} />
            <CellsRow label="Заокруглення кутів" value={terrain.rounding} range={ROUNDING_CELLS} onChange={terrain.setRounding} />
            <Button type="button" variant="outline" disabled={!terrain.roomStyle.hasFloor || items === null} onClick={() => terrain.fillMap(terrain.roomStyle.floor)} className="h-11 w-full gap-2"><PaintBucket className="h-4 w-4" aria-hidden />Залити підлогою всю мапу</Button>
          </>
        ) : null}
        {mode === "wall" ? <WallFields style={terrain.wallStyle} usedLooks={usedLooks} onChange={terrain.setWallStyle} /> : null}
        {mode === "brush" ? <BrushFields style={terrain.brush} usedLooks={usedLooks} onChange={terrain.setBrush} /> : null}
        {mode === "erase" ? <Segmented label="Що стирати" value={terrain.eraseTarget} options={ERASE_TARGETS} onChange={terrain.setEraseTarget} /> : null}
        {mode === "edit" ? <ChosenFields terrain={terrain} usedLooks={usedLooks} /> : null}
        {mode === "brush" ? null : <SwitchRow label={terrain.hasGrid ? "Без привʼязки до сітки й стін" : "Без привʼязки до стін"} isChecked={terrain.isSnapOff} onChange={terrain.setIsSnapOff} />}
      </ToolPanel>
    </TilePickerContext.Provider>
  );
}

type FieldsProps<Style> = { style: Style; usedLooks: TileLook[]; onChange: (style: Style) => void };

function RoomFields({ style, usedLooks, onChange }: FieldsProps<RoomStyle>) {
  return (
    <>
      <SwitchRow label="Підлога" isChecked={style.hasFloor} onChange={(hasFloor) => onChange({ ...style, hasFloor })} />
      {style.hasFloor ? <TileField label="Плитка підлоги" look={style.floor} usedLooks={usedLooks} onChange={(floor) => onChange({ ...style, floor })} /> : null}
      <WallChoiceFields wall={style.wall} options={MATERIALS} usedLooks={usedLooks} onChange={(wall) => onChange({ ...style, wall })} />
      {style.wall.material === "none" ? null : <SwitchRow label="Стіни закривають огляд" isChecked={style.blocksSight} onChange={(blocksSight) => onChange({ ...style, blocksSight })} />}
      <SwitchRow label="Зливати з сусідніми кімнатами" isChecked={style.isMerged} onChange={(isMerged) => onChange({ ...style, isMerged })} />
    </>
  );
}

function WallFields({ style, usedLooks, onChange }: FieldsProps<WallLineStyle>) {
  return (
    <>
      <WallChoiceFields wall={style.wall} options={MATERIALS.slice(0, 2)} usedLooks={usedLooks} onChange={(wall) => onChange({ ...style, wall })} />
      <SwitchRow label="Закриває огляд" isChecked={style.blocksSight} onChange={(blocksSight) => onChange({ ...style, blocksSight })} />
    </>
  );
}

function WallChoiceFields({ wall, options, usedLooks, onChange }: { wall: WallChoice; options: typeof MATERIALS; usedLooks: TileLook[]; onChange: (wall: WallChoice) => void }) {
  return (
    <>
      <Segmented label="Стіни" value={wall.material} options={options} onChange={(material) => onChange({ ...wall, material })} />
      {wall.material === "hidden" ? <p className="text-sm leading-snug text-slate-400">Стіну не видно, але вона зупиняє погляд і рух — для мапи, де стіни вже намальовані.</p> : null}
      {wall.material === "tile" ? (
        <>
          <TileField label="Плитка стіни" look={wall.look} usedLooks={usedLooks} onChange={(look) => onChange({ ...wall, look })} />
          <CellsRow label="Товщина стіни" value={wall.cells} range={WALL_CELLS} onChange={(cells) => onChange({ ...wall, cells })} />
        </>
      ) : null}
    </>
  );
}

function BrushFields({ style, usedLooks, onChange, hasRoom = true }: FieldsProps<BrushStyle> & { hasRoom?: boolean }) {
  return (
    <>
      <Segmented label="Що робить пензлик" value={style.isEraser ? "erase" : "paint"} options={PAINT_MODES} onChange={(value) => onChange({ ...style, isEraser: value === "erase" })} />
      {style.isEraser ? null : <TileField label="Плитка пензлика" look={style.look} usedLooks={usedLooks} onChange={(look) => onChange({ ...style, look })} />}
      <TipPicker value={style.tip} onChange={(tip) => onChange({ ...style, tip })} />
      <CellsRow label="Розмір" value={style.cells} range={BRUSH_CELLS} onChange={(cells) => onChange({ ...style, cells })} />
      <RangeRow label="Непрозорість" value={Math.round(style.opacity * 100)} range={OPACITY} shown={`${Math.round(style.opacity * 100)}%`} onChange={(value) => onChange({ ...style, opacity: value / 100 })} />
      {hasRoom ? <SwitchRow label="Не виходити за стіни кімнати" isChecked={style.isInRoom} onChange={(isInRoom) => onChange({ ...style, isInRoom })} /> : null}
    </>
  );
}

function TipPicker({ value, onChange }: { value: BrushTip; onChange: (tip: BrushTip) => void }) {
  return (
    <div role="radiogroup" aria-label="Кінчик пензлика" className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 p-1">
      {TIPS.map((tip) => (
        <button key={tip.value} type="button" role="radio" aria-checked={value === tip.value} onClick={() => onChange(tip.value)} className={cn("grid min-h-16 place-items-center rounded-lg py-1 text-xs", value === tip.value ? "bg-white/10 text-slate-100" : "text-slate-400 hover:text-slate-200")}>
          <TipSample tip={tip.value} />
          {tip.label}
        </button>
      ))}
    </div>
  );
}

const SAMPLE = { aspect: 1, width: 80, height: 80, cell: 20, view: { x: 0, y: 0, width: 80, height: 80 } };

function TipSample({ tip }: { tip: BrushTip }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas?.getContext("2d")) drawStrokeMask({ id: "sample", z: 0, kind: "stroke", points: [{ x: 0.5, y: 0.5 }], look: null, size: 0.8, opacity: 1, tip, roomId: null }, canvas, SAMPLE, null);
  }, [tip]);
  return <canvas ref={canvasRef} width={SAMPLE.width} height={SAMPLE.height} aria-hidden className="h-10 w-10 invert" />;
}

function ChosenFields({ terrain, usedLooks }: { terrain: MapTerrain; usedLooks: TileLook[] }) {
  const { chosen, cellShare, changeChosen, corner } = terrain;
  const strokeRoomId = (chosen?.kind === "stroke" ? chosen.roomId : null) ?? terrain.roomUnderChosen;
  return (
    <>
      {chosen?.kind === "room" ? (
        <>
          <RoomFields key={chosen.id} style={readRoomStyle(chosen, cellShare)} usedLooks={usedLooks} onChange={(style) => changeChosen({ ...chosen, ...buildRoomParts(style, cellShare) })} />
          <CellsRow label={corner === null ? "Заокруглення всіх кутів" : `Заокруглення кута ${corner + 1}`} value={(chosen.corners[corner ?? 0] ?? 0) / cellShare} range={ROUNDING_CELLS} onChange={terrain.changeChosenRounding} />
          {corner === null ? <p className="text-sm leading-snug text-slate-400">Торкніться кута на мапі, щоб заокруглити лише його.</p> : <Button type="button" variant="ghost" onClick={() => terrain.setCorner(null)} className="h-11">Заокруглювати всі кути</Button>}
        </>
      ) : null}
      {chosen?.kind === "wall" ? <WallFields key={chosen.id} style={readWallLineStyle(chosen, cellShare)} usedLooks={usedLooks} onChange={(style) => changeChosen({ ...chosen, ...buildWallParts(style, cellShare) })} /> : null}
      {chosen?.kind === "stroke" ? <BrushFields key={chosen.id} style={readBrushStyle(chosen, cellShare)} usedLooks={usedLooks} hasRoom={strokeRoomId !== null} onChange={(style) => changeChosen({ ...chosen, ...buildStrokeParts(style, cellShare), roomId: style.isInRoom ? strokeRoomId : null })} /> : null}
      {chosen?.kind === "erase" ? <Segmented label="Що стирати" value={chosen.target} options={ERASE_TARGETS} onChange={(target) => changeChosen({ ...chosen, target })} /> : null}
      <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2">
        {chosen ? (
          <>
            <Button type="button" variant="outline" onClick={terrain.turnChosen} className="h-11 gap-2"><RotateCw className="h-4 w-4" aria-hidden />Повернути</Button>
            <Button type="button" variant="outline" onClick={terrain.copyChosen} disabled={!terrain.canCopy} className="h-11 gap-2"><Copy className="h-4 w-4" aria-hidden />Копія</Button>
            <Button type="button" variant="outline" onClick={() => terrain.raiseChosen(true)} className="h-11 gap-2"><ArrowUpToLine className="h-4 w-4" aria-hidden />Наверх</Button>
            <Button type="button" variant="outline" onClick={() => terrain.raiseChosen(false)} className="h-11 gap-2"><ArrowDownToLine className="h-4 w-4" aria-hidden />Вниз</Button>
            <Button type="button" variant="outline" onClick={terrain.removeChosen} className="col-span-2 h-11 gap-2 text-rose-200"><Trash2 className="h-4 w-4" aria-hidden />Видалити</Button>
          </>
        ) : null}
        <Button type="button" variant="ghost" onClick={terrain.clearAll} disabled={!terrain.items?.length} className="col-span-2 h-11 text-rose-200">Стерти всю місцевість</Button>
      </div>
    </>
  );
}
