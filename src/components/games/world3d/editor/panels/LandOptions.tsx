"use client";

import { Dices, PaintBucket } from "lucide-react";
import { HEIGHT_LIMIT_MM } from "@/rules/world3d/edit/terrain-brush";
import { growTerrain, isBiome, listWaters, readGrowthSeed, reseedTerrain, type GrowthChoice, type GrowthMask } from "@/rules/world3d/edit/growth";
import { CAVE_FLOOR } from "@/rules/world3d/edit/cave";
import type { CaveGlow } from "@/rules/world3d/edit/cave-lights";
import { PLANTS } from "@/rules/world3d/edit/scatter";
import { BIOMES, DENSITY_CODES, GROWTH_SEED_LIMIT, NATURAL_DENSITY, TERRAIN_PAINTS, ZONE_USES, type TerrainNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { toMm } from "@/rules/world3d/units";
import { Segmented } from "../../../MapToolbar";
import { formatExactFeet, GROWTH_NAMES, LIGHT_NAMES, MASK_NAMES, SCULPT_NAMES, WATER_NAMES, ZONE_NAMES, ZONE_NOTES } from "../editor-names";
import type { ToolOptions } from "../editor-store";
import { isTerrain } from "../tools/aim";
import { NOT_UNDERGROUND } from "../tools/cave-tool";
import { nameGrowth } from "../tools/brush-tool";
import { ColorField, FeetField, listOptions, NumberField, PanelButton, PickField, RangeField, SwatchGrid, SwitchField, TextField } from "./fields";
import { ScenePick } from "./LinkFields";
import { isPropDyed, LIGHT_COLORS, LIGHT_LOOKS, PROP_COLORS } from "./palettes";
import { PropLibrary } from "./PropLibrary";
import { AreaByNumbers, LineByNumbers, TurnRow } from "./StructureOptions";
import { useEditor, useEditorState, useToolOptions } from "./use-editor";

const BRUSH = { least: 300, most: 24_000 } as const;
const RadiusField = ({ value, onChange }: { value: number; onChange: (radius: number) => void }) => <RangeField label="Радіус пензля" value={value} text={formatExactFeet(value)} min={BRUSH.least} max={BRUSH.most} step={100} onChange={onChange} />;

export function TerrainOptions() {
  const [terrain, setTerrain] = useToolOptions("terrain");
  const isExact = terrain.mode === "flatten";
  return (
    <>
      <Segmented isTwoRows label="Що робить пензель" value={terrain.mode} options={listOptions(SCULPT_NAMES)} onChange={(mode) => setTerrain({ mode })} />
      <RadiusField value={terrain.radius} onChange={(radius) => setTerrain({ radius })} />
      {isExact ? (
        <>
          <SwitchField label="Задати висоту числом" isChecked={terrain.level !== null} onChange={(isTyped) => setTerrain({ level: isTyped ? 0 : null })} />
          {terrain.level === null ? null : <FeetField label="Висота землі" min={-HEIGHT_LIMIT_MM} max={HEIGHT_LIMIT_MM} value={terrain.level} onCommit={(level) => setTerrain({ level })} />}
        </>
      ) : null}
      {isExact && terrain.level !== null ? null : <RangeField label="Сила" value={terrain.strength} text={`${Math.round(terrain.strength * 100)} %`} min={0.05} max={1} step={0.05} onChange={(strength) => setTerrain({ strength })} />}
      <RangeField label="Твердість краю" value={terrain.hardness} text={`${Math.round(terrain.hardness * 100)} %`} min={0} max={1} step={0.05} onChange={(hardness) => setTerrain({ hardness })} />
    </>
  );
}

export function PaintOptions() {
  const [paint, setPaint] = useToolOptions("paint");
  return (
    <>
      <SwatchGrid label="Покриття" value={paint.paint} materials={TERRAIN_PAINTS} onChange={(next) => setPaint({ paint: next })} />
      <RadiusField value={paint.radius} onChange={(radius) => setPaint({ radius })} />
    </>
  );
}

const MOST_SWING_MM = 9144;

export function WaterOptions() {
  const [water, setWater] = useToolOptions("water");
  return (
    <>
      <PickField label="Вид" value={water.style} options={listOptions(WATER_NAMES)} onChange={(style) => setWater({ style })} />
      <FeetField label="Глибина" min={100} max={30_000} value={water.depth} onCommit={(depth) => setWater({ depth })} />
      <SwitchField label="Вибрати русло в землі" isChecked={water.isDug} onChange={(isDug) => setWater({ isDug })} />
      {water.isDug ? <FeetField label="Берег над водою" min={50} max={10_000} value={water.bank} onCommit={(bank) => setWater({ bank })} /> : null}
      {water.isDug && water.style === "river" ? (
        <>
          <FeetField label="Звивистість" min={0} max={MOST_SWING_MM} value={water.swing} onCommit={(swing) => setWater({ swing })} />
          <p className="text-sm text-slate-400">На стільки русло відходить убік від проведеної смуги. Ширина річки лишається тією, яку ви провели, а береги видно ще до того, як відпустите.</p>
        </>
      ) : null}
      <AreaByNumbers />
    </>
  );
}

export function CutOptions() {
  const [cut, setCut] = useToolOptions("cut");
  return (
    <>
      <FeetField label="Глибина" min={300} max={30_000} value={cut.depth} onCommit={(depth) => setCut({ depth })} />
      <p className="text-sm text-slate-400">Виїмка прибирає землю під погріб чи шахту. Печери прорізає «Печера».</p>
      <AreaByNumbers />
    </>
  );
}

const GLOW_NAMES: Record<CaveGlow, string> = { crystals: "Кристали", mushrooms: "Гриби", torch: "Смолоскипи", none: "Без світла" };

export function CaveOptions() {
  const [cave, setCave] = useToolOptions("cave");
  const isUnderground = useEditorState((state) => state.document.settings.isUnderground);
  if (!isUnderground) return <p className="text-sm text-slate-400">{NOT_UNDERGROUND}</p>;
  return (
    <>
      <Segmented label="Що прорізати" value={cave.mode} options={[{ value: "hall", label: "Зала" }, { value: "passage", label: "Хід" }]} onChange={(mode) => setCave({ mode })} />
      {cave.mode === "passage" ? <FeetField label="Ширина ходу" min={1500} max={12_000} value={cave.width} onCommit={(width) => setCave({ width })} /> : null}
      <FeetField label="Висота підлоги" min={CAVE_FLOOR.least} max={CAVE_FLOOR.most} value={cave.floor} onCommit={(floor) => setCave({ floor })} />
      <p className="text-sm text-slate-400">Нижче нуля — глибше. Хід, що торкається наявної печери, сам бере її підлогу. Стеля зʼявляється сама, але поки ви будуєте, її не видно. Щоб побачити, натисніть «Спробувати як гравець».</p>
      <SwatchGrid label="Підлога" value={cave.paint} materials={TERRAIN_PAINTS} onChange={(paint) => setCave({ paint })} />
      <Segmented isTwoRows label="Світло в новій печері" value={cave.light} options={listOptions(GLOW_NAMES)} onChange={(light) => setCave({ light })} />
      <p className="text-sm text-slate-400">Слабке світло стає під стінами саме, щоб печера не була чорною. Будь-яке можна вибрати й прибрати: удруге воно не зʼявиться.</p>
      {cave.mode === "hall" ? <AreaByNumbers /> : <LineByNumbers action="Додати ділянку" />}
    </>
  );
}

export function PlantOptions() {
  const [plants, setPlants] = useToolOptions("plants");
  const toggle = (model: PropModel) => {
    const models = plants.models.includes(model) ? plants.models.filter((known) => known !== model) : [...plants.models, model];
    if (models.length) setPlants({ models });
  };
  return (
    <>
      <Segmented label="Пензель" value={plants.mode} options={[{ value: "grow", label: "Трава" }, { value: "plant", label: "Дерева" }, { value: "erase", label: "Прибрати" }]} onChange={(mode) => setPlants({ mode })} />
      <RadiusField value={plants.radius} onChange={(radius) => setPlants({ radius })} />
      {plants.mode === "grow" ? <GrowthFields growth={plants.growth} onChange={(patch) => setPlants({ growth: { ...plants.growth, ...patch } })} /> : null}
      {plants.mode === "plant" ? (
        <>
          <RangeField label="Густота" value={plants.density} text={`${plants.density} на 100 м²`} min={1} max={60} step={1} onChange={(density) => setPlants({ density })} />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <NumberField isCompact label="Варіант розкладки" min={1} max={99_999} value={plants.seed} onCommit={(seed) => setPlants({ seed: Math.round(seed) })} />
            <PanelButton icon={Dices} onClick={() => setPlants({ seed: 1 + Math.floor(Math.random() * 99_998) })}>Інший варіант</PanelButton>
          </div>
          <PropLibrary models={PLANTS} chosen={plants.models} onChoose={toggle} />
        </>
      ) : null}
    </>
  );
}

const CHOICES: readonly GrowthChoice[] = ["relief", "paint", ...BIOMES, "keep"];
const MASKS: readonly GrowthMask[] = ["all", "flat", "steep", ...TERRAIN_PAINTS];
const MASK_OPTIONS = MASKS.map((mask) => ({ value: mask, label: mask === "all" || mask === "flat" || mask === "steep" ? MASK_NAMES[mask] : `Де ${MASK_NAMES[mask].toLocaleLowerCase("uk")}` }));

/// Земля памʼятає біом, густоту й зерно; самі рослини кожен екран виростить однаково.
function GrowthFields({ growth, onChange }: { growth: ToolOptions["plants"]["growth"]; onChange: (patch: Partial<ToolOptions["plants"]["growth"]>) => void }) {
  const editor = useEditor();
  const seed = useEditorState((state) => readGrowthSeed(state.document.nodes.filter(isTerrain)));
  const listTiles = () => editor.document.nodes.filter((node): node is TerrainNode => isTerrain(node) && !node.isLocked);
  const fill = () => {
    const isDone = editor.commit(nameGrowth(growth), { put: growTerrain(listTiles(), { ...growth, waters: listWaters(editor.document.nodes) }) });
    if (!isDone && !editor.state.notice) editor.notify("Уся земля вже така.");
  };
  const reseed = (next: number) => editor.commit("Розкладка рослин", { put: reseedTerrain(listTiles(), next) });
  return (
    <>
      <PickField label="Що росте" value={growth.biome} options={listOptions(GROWTH_NAMES, [...CHOICES])} onChange={(biome) => onChange({ biome })} />
      {growth.biome === "relief" ? <p className="text-sm text-slate-400">Біля води виросте берег або болото, на кручах — камʼянистий схил, на решті — те, що личить покриттю.</p> : null}
      {(isBiome(growth.biome) || growth.biome === "relief") && growth.density ? <SwitchField label="Разом із ґрунтом" isChecked={growth.hasGround} onChange={(hasGround) => onChange({ hasGround })} /> : null}
      {growth.biome === "marsh" && growth.density && growth.hasGround ? <p className="text-sm text-slate-400">Багнюка на болоті — важка місцевість: рух по ній удвічі дорожчий.</p> : null}
      <RangeField label="Густота" value={growth.density} text={growth.density ? `${(growth.density / NATURAL_DENSITY) * 100} %` : "Без рослин"} min={0} max={DENSITY_CODES.length - 1} step={1} onChange={(density) => onChange({ density })} />
      <PickField label="Де саме" value={growth.mask} options={MASK_OPTIONS} onChange={(mask) => onChange({ mask })} />
      <div className="grid"><PanelButton icon={PaintBucket} onClick={fill}>Засіяти всю землю</PanelButton></div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
        <NumberField isCompact label="Варіант розкладки" min={0} max={GROWTH_SEED_LIMIT} value={seed} onCommit={(next) => reseed(Math.round(next))} />
        <PanelButton icon={Dices} onClick={() => reseed(1 + Math.floor(Math.random() * GROWTH_SEED_LIMIT))}>Інший варіант</PanelButton>
      </div>
    </>
  );
}

export function PropOptions() {
  const [prop, setProp] = useToolOptions("prop");
  return (
    <div className="flex flex-col gap-3">
      <div className="order-1 [@container(min-width:40rem)]:order-none"><TurnRow>Зараз: <span className="text-slate-100">{WORLD_PROPS[prop.model].name}</span></TurnRow></div>
      <PropLibrary chosen={[prop.model]} onChoose={(model) => setProp(model === prop.model ? { model } : { model, scale: 1, tint: null })} />
      <div className="order-2 [@container(min-width:40rem)]:order-none"><RangeField label="Масштаб" value={prop.scale} text={`${prop.scale.toLocaleString("uk-UA")}×`} min={0.2} max={5} step={0.1} onChange={(scale) => setProp({ scale })} /></div>
      {isPropDyed(prop.model) ? <div className="order-2 [@container(min-width:40rem)]:order-none"><ColorField label="Колір" emptyLabel="Свій" value={prop.tint} colors={PROP_COLORS} onChange={(tint) => setProp({ tint })} /></div> : null}
    </div>
  );
}

export function LightOptions() {
  const [light, setLight] = useToolOptions("light");
  return (
    <>
      <PickField label="Джерело" value={light.style} options={listOptions(LIGHT_NAMES)} onChange={(style) => setLight({ style, ...LIGHT_LOOKS[style] })} />
      <ColorField label="Колір світла" value={light.color} colors={LIGHT_COLORS} onChange={(color) => color !== null && setLight({ color })} />
      <NumberField label="Яскравість" min={0} max={1000} step={10} value={light.power} onCommit={(power) => setLight({ power })} />
      <FeetField label="Дальність" min={500} max={60_000} value={light.reach} onCommit={(reach) => setLight({ reach })} />
    </>
  );
}

export function ZoneOptions() {
  const [zone, setZone] = useToolOptions("zone");
  return (
    <>
      <PickField label="Зона" value={zone.use} options={listOptions(ZONE_NAMES, [...ZONE_USES])} onChange={(use) => setZone({ use })} />
      <p className="text-sm text-slate-400">{ZONE_NOTES[zone.use]}</p>
      {zone.use === "exit" ? <ScenePick value={zone.scene} onChange={(scene) => setZone({ scene })} /> : null}
      <TextField label="Назва" placeholder={ZONE_NAMES[zone.use]} value={zone.name} onCommit={(name) => setZone({ name })} />
      <FeetField label="Висота" min={toMm(1)} max={60_000} value={zone.height} onCommit={(height) => setZone({ height })} />
      <AreaByNumbers />
    </>
  );
}

export function MeasureOptions() {
  const [measure, setMeasure] = useToolOptions("measure");
  return (
    <>
      <Segmented label="Що міряти" value={measure.mode} options={[{ value: "ruler", label: "Відстань" }, { value: "route", label: "Чи пройде" }]} onChange={(mode) => setMeasure({ mode })} />
      {measure.mode === "route" ? <PickField label="Розмір істоти" value={measure.body} options={[{ value: "SMALL", label: "Мала" }, { value: "MEDIUM", label: "Середня" }, { value: "LARGE", label: "Велика" }, { value: "HUGE", label: "Величезна" }]} onChange={(body) => setMeasure({ body })} /> : null}
    </>
  );
}
