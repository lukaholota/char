"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2 } from "lucide-react";
import { extendTerrain, LAND_SIDES, type LandSide } from "@/rules/world3d/edit/terrain-brush";
import { TERRAIN_PAINTS, WEATHERS, WORLD_LIMITS, type TerrainNode, type WorldLevel, type WorldSettings, type WorldUnderlay } from "@/rules/world3d/nodes";
import { toMm } from "@/rules/world3d/units";
import { WEATHER_NAMES } from "../editor-names";
import { FlatChangesPanel } from "./FlatChangesPanel";
import { FeetField, IconButton, listOptions, MaterialField, PanelButton, PanelPart, PickField, RangeField, TextField, SwitchField } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

const SIDE_ICONS = { north: ArrowUp, east: ArrowRight, south: ArrowDown, west: ArrowLeft } as const;
const SIGHT_NOTES = {
  open: "Гравець роздивляється всю сцену, хоч би де стояв його герой. Таємне лишається таємним.",
  heroes: "Гравець бачить лише те, що видно його героям. Де вони ще не були, темно, а істоти за стіною чи рогом зникають. Діє після публікації.",
} as const;
const UNDERLAY_NOTES = {
  seen: "Гравці бачать лише те, що бачили їхні герої.",
  all: "Гравці бачать усю картинку.",
  gm: "Картинку бачите лише ви.",
  none: null,
} as const;
const UNDERLAY = WORLD_LIMITS.underlay;
const formatHour = (hour: number) => `${Math.floor(hour)}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;

export function WorldSettingsPanel() {
  const editor = useEditor();
  const settings = useEditorState((state) => state.document.settings);
  const change = (label: string, patch: Partial<WorldSettings>) => editor.commit(label, { settings: { ...editor.document.settings, ...patch } });
  return (
    <div className="space-y-3">
      <SwitchField label="Під землею, без неба" isChecked={settings.isUnderground} onChange={(isUnderground) => change("Небо", { isUnderground })} />
      {settings.isUnderground ? null : (
        <>
          <RangeField label="Час доби" value={settings.hour} text={formatHour(settings.hour)} min={0} max={23.75} step={0.25} onChange={(hour) => change("Час доби", { hour })} />
          <PickField label="Погода" value={settings.weather} options={listOptions(WEATHER_NAMES, [...WEATHERS])} onChange={(weather) => change("Погода", { weather })} />
          <RangeField label="Вітер" value={settings.windPercent} text={`${settings.windPercent} %`} min={0} max={100} step={5} onChange={(windPercent) => change("Вітер", { windPercent })} />
        </>
      )}
      <PickField label="Гравці бачать" value={settings.sight ?? "open"} options={[{ value: "open", label: "Усе відкрите" }, { value: "heroes", label: "Те, що бачать герої" }]} onChange={(sight) => change("Видимість", { sight })} />
      <p className="text-sm text-slate-400">{SIGHT_NOTES[settings.sight ?? "open"]}</p>
      {settings.underlay ? <UnderlayFields underlay={settings.underlay} onChange={(label, underlay) => change(label, { underlay })} /> : null}
      <FlatChangesPanel />
      <LandFields ground={settings.ground} onGround={(ground) => change("Земля довкола", { ground })} />
      <LevelFields levels={settings.levels} onChange={(label, levels) => change(label, { levels })} />
    </div>
  );
}

function UnderlayFields({ underlay, onChange }: { underlay: WorldUnderlay; onChange: (label: string, underlay: WorldUnderlay) => void }) {
  const { size: [width, depth], center: [x, z], y, shownTo } = underlay;
  const show = (next: WorldUnderlay["shownTo"]) => onChange("Картинка мапи", { ...underlay, shownTo: next });
  const move = (center: WorldUnderlay["center"]) => onChange("Зсув картинки", { ...underlay, center });
  return (
    <PanelPart title="Картинка мапи">
      <SwitchField label="Показувати" isChecked={shownTo !== "none"} onChange={(isShown) => show(isShown ? "seen" : "none")} />
      {UNDERLAY_NOTES[shownTo] ? <p className="text-sm text-slate-400">{UNDERLAY_NOTES[shownTo]}</p> : null}
      {shownTo === "all" || shownTo === "gm" ? <PanelButton onClick={() => show("seen")}>Показувати побачене героями</PanelButton> : null}
      {shownTo === "none" ? null : (
        <>
          <FeetField label="Ширина картинки" min={Math.ceil(UNDERLAY.sideMm.min * Math.max(1, width / depth))} max={Math.floor(UNDERLAY.sideMm.max * Math.min(1, width / depth))} value={width} onCommit={(next) => onChange("Розмір картинки", { ...underlay, size: [next, Math.round((depth * next) / width)] })} />
          <FeetField label="Зсув на схід" min={-UNDERLAY.reachMm} max={UNDERLAY.reachMm} value={x} onCommit={(next) => move([next, z])} />
          <FeetField label="Зсув на південь" min={-UNDERLAY.reachMm} max={UNDERLAY.reachMm} value={z} onCommit={(next) => move([x, next])} />
          <FeetField label="Рівень" min={UNDERLAY.y.min} max={UNDERLAY.y.max} value={y} onCommit={(next) => onChange("Рівень картинки", { ...underlay, y: next })} />
        </>
      )}
    </PanelPart>
  );
}

function LandFields({ ground, onGround }: { ground: WorldSettings["ground"]; onGround: (ground: WorldSettings["ground"]) => void }) {
  const editor = useEditor();
  const extend = (side: LandSide) => {
    const tiles = editor.document.nodes.filter((node): node is TerrainNode => node.kind === "terrain");
    const added = extendTerrain(tiles, side, () => editor.makeId("terrain"));
    if (!added.length) editor.notify("У сцені немає землі, яку можна продовжити.", true);
    else editor.commit(`Земля: ${LAND_SIDES[side].toLocaleLowerCase("uk")}`, { put: added });
  };
  return (
    <PanelPart title="Земля">
      <MaterialField label="Земля довкола сцени" value={ground} materials={TERRAIN_PAINTS} onChange={onGround} />
      <p className="text-sm text-slate-300">Продовжити землю на</p>
      <div className="grid grid-cols-2 gap-2">{(Object.keys(LAND_SIDES) as LandSide[]).map((side) => <PanelButton key={side} icon={SIDE_ICONS[side]} onClick={() => extend(side)}>{LAND_SIDES[side]}</PanelButton>)}</div>
    </PanelPart>
  );
}

/// Поверх — це проміжок висоти: за ним працюють перемикач поверхів і розріз будівель.
function LevelFields({ levels, onChange }: { levels: readonly WorldLevel[]; onChange: (label: string, levels: WorldLevel[]) => void }) {
  const editor = useEditor();
  const patch = (id: string, next: Partial<WorldLevel>) => onChange("Поверх", levels.map((level) => (level.id === id ? { ...level, ...next } : level)).sort((a, b) => a.fromMm - b.fromMm));
  const add = () => {
    const from = levels.length ? Math.max(...levels.map(({ toMm: top }) => top)) : 0;
    onChange("Новий поверх", [...levels, { id: editor.makeId("level"), name: `Поверх ${levels.length + 1}`, fromMm: from, toMm: from + toMm(10) }]);
  };
  return (
    <PanelPart title="Поверхи">
      {levels.length ? null : <p className="text-sm text-slate-400">Кімнати й поверхи будівель додають рівні сюди самі.</p>}
      <ul className="space-y-3">
        {[...levels].reverse().map((level) => (
          <li key={level.id} className="space-y-2">
            <div className="flex items-end gap-1">
              <div className="min-w-0 flex-1"><TextField isLabelHidden label="Назва поверху" value={level.name} onCommit={(name) => name && patch(level.id, { name })} /></div>
              <IconButton icon={Trash2} label={`Прибрати рівень «${level.name}»`} onClick={() => onChange("Рівень прибрано", levels.filter(({ id }) => id !== level.id))} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <FeetField isCompact label="Від" max={level.toMm - 300} value={level.fromMm} onCommit={(fromMm) => patch(level.id, { fromMm })} />
              <FeetField isCompact label="До" min={level.fromMm + 300} value={level.toMm} onCommit={(to) => patch(level.id, { toMm: to })} />
            </div>
          </li>
        ))}
      </ul>
      <div className="grid"><PanelButton icon={Plus} isDisabled={levels.length >= WORLD_LIMITS.levels} onClick={add}>Додати рівень</PanelButton></div>
    </PanelPart>
  );
}
