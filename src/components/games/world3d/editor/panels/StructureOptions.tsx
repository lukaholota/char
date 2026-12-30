"use client";

import { ArrowUpFromLine, Fence, House, PaintRoller, RotateCcw, RotateCw, Shovel } from "lucide-react";
import { useState, type ReactNode } from "react";
import { listBuildings } from "@/rules/world3d/edit/building";
import { isDoorPreset, OPENING_PRESETS, type OpeningPreset } from "@/rules/world3d/edit/openings";
import { findHouseRoof, fitRoofShape } from "@/rules/world3d/edit/roofs";
import { LEAST_SPIRAL_MM } from "@/rules/world3d/edit/stairs";
import { isSpiral } from "@/rules/world3d/spiral";
import { MM_PER_FOOT, toMm } from "@/rules/world3d/units";
import { Segmented } from "../../../MapToolbar";
import { BLOCK_NAMES, BRIDGE_NAMES, listRoofShapes, ROOF_NAMES, TOP_NAMES, TRIM_NAMES, TURN_NAMES } from "../editor-names";
import { AreaTool } from "../tools/area-tool";
import { BuildingTool, findRoofShape } from "../tools/building-tool";
import { CaveTool } from "../tools/cave-tool";
import { LineTool } from "../tools/line-tool";
import { PlaceTool } from "../tools/place-tool";
import { FeetField, FoldPart, IconButton, listOptions, MaterialField, NumberField, PanelButton, PanelPart, PickField, TextField, SwitchField } from "./fields";
import type { WorldEditor } from "../world-editor";
import { findKit, KitField } from "./KitField";
import { useEditor, useEditorState, useToolOptions } from "./use-editor";

/// Те саме, що жестом, але числами: рукою не завжди влучиш у рівно 25 футів.
export function AreaByNumbers() {
  const editor = useEditor();
  const [size, setSize] = useState({ width: toMm(20), depth: toMm(15) });
  const place = () => {
    const { tool } = editor;
    if (tool instanceof AreaTool) tool.addByNumbers(size.width, size.depth);
    else if (tool instanceof CaveTool) tool.addHall(size.width, size.depth);
  };
  return (
    <FoldPart title="За розмірами">
      <div className="grid grid-cols-2 gap-2">
        <FeetField isCompact label="Уздовж осі X" min={100} max={toMm(400)} value={size.width} onCommit={(width) => setSize({ ...size, width })} />
        <FeetField isCompact label="Уздовж осі Z" min={100} max={toMm(400)} value={size.depth} onCommit={(depth) => setSize({ ...size, depth })} />
      </div>
      <div className="grid"><PanelButton onClick={place}>Поставити в центрі екрана</PanelButton></div>
    </FoldPart>
  );
}

export function LineByNumbers({ action }: { action: string }) {
  const editor = useEditor();
  const [line, setLine] = useState({ length: toMm(20), angle: 0 });
  const place = () => {
    const { tool } = editor;
    if (tool instanceof LineTool) tool.addByNumbers(line.length, line.angle);
    else if (tool instanceof CaveTool) tool.addPassage(line.length, line.angle);
  };
  return (
    <FoldPart title="За розмірами">
      <div className="grid grid-cols-2 gap-2">
        <FeetField isCompact label="Довжина" min={100} max={toMm(400)} value={line.length} onCommit={(length) => setLine({ ...line, length })} />
        <NumberField isCompact label="Напрям" unit="°" min={-360} max={360} step={15} value={line.angle} onCommit={(angle) => setLine({ ...line, angle })} />
      </div>
      <div className="grid"><PanelButton onClick={place}>{action}</PanelButton></div>
    </FoldPart>
  );
}

export function TurnRow({ children }: { children: ReactNode }) {
  const editor = useEditor();
  const step = useEditorState((state) => state.yawStep);
  const turn = (direction: number) => editor.tool instanceof PlaceTool && editor.tool.turn(direction);
  return (
    <div className="flex items-center">
      <p className="min-w-0 flex-1 truncate text-sm text-slate-300">{children}</p>
      <IconButton icon={RotateCcw} label={`Повернути на ${step}° ліворуч`} onClick={() => turn(1)} />
      <IconButton icon={RotateCw} label={`Повернути на ${step}° праворуч`} onClick={() => turn(-1)} />
    </div>
  );
}

/// Вигляд стін спільний для «Стіни» й «Кімнати».
function WallFields() {
  const [wall, setWall] = useToolOptions("wall");
  return (
    <>
      <MaterialField label="Нові стіни" value={wall.material} onChange={(material) => setWall({ material })} />
      <FoldPart title="Висота й оздоба">
        <FeetField label="Висота" min={300} max={40_000} value={wall.height} onCommit={(height) => setWall({ height })} />
        <FeetField label="Товщина" min={50} max={6000} value={wall.thickness} onCommit={(thickness) => setWall({ thickness })} />
        <PickField label="Оздоба" value={wall.trim} options={listOptions(TRIM_NAMES)} onChange={(trim) => setWall({ trim })} />
        <PickField label="Верх" value={wall.top} options={listOptions(TOP_NAMES)} onChange={(top) => setWall({ top })} />
      </FoldPart>
    </>
  );
}

export function RoomOptions() {
  const [room, setRoom] = useToolOptions("room");
  return (
    <>
      <Segmented label="Форма кімнати" value={room.shape} options={[{ value: "rect", label: "Прямокутна" }, { value: "free", label: "Довільна" }]} onChange={(shape) => setRoom({ shape })} />
      <KitField />
      <SwitchField label="Підлога" isChecked={room.floor !== "none"} onChange={(hasFloor) => setRoom({ floor: hasFloor ? "planks" : "none" })} />
      {room.floor !== "none" ? <MaterialField label="Покриття підлоги" value={room.floor} onChange={(floor) => setRoom({ floor })} /> : null}
      <WallFields />
      <FoldPart title="Назва й земля">
        <TextField label="Назва будівлі" placeholder="Кімната" value={room.name} onCommit={(name) => setRoom({ name })} />
        <SwitchField label="Вирівняти землю" isChecked={room.isLevelled} onChange={(isLevelled) => setRoom({ isLevelled })} />
      </FoldPart>
      {room.shape === "rect" ? <AreaByNumbers /> : null}
    </>
  );
}

export function WallOptions() {
  const [wall, setWall] = useToolOptions("wall");
  return (
    <>
      <KitField />
      <WallFields />
      <FeetField label="Вигин дуги" min={-toMm(60)} max={toMm(60)} value={wall.bulge} onCommit={(bulge) => setWall({ bulge })} />
      <LineByNumbers action="Додати відрізок" />
    </>
  );
}

export function OpeningOptions() {
  const [opening, setOpening] = useToolOptions("opening");
  const isDoor = isDoorPreset(opening.preset);
  const presets = (Object.keys(OPENING_PRESETS) as OpeningPreset[]).filter((preset) => isDoorPreset(preset) === isDoor);
  return <PickField label={isDoor ? "Двері" : "Вікно"} value={opening.preset} options={presets.map((value) => ({ value, label: OPENING_PRESETS[value].name }))} onChange={(preset) => setOpening({ preset })} />;
}

function runOnHouse(editor: WorldEditor, act: (tool: BuildingTool) => void) {
  if (editor.tool instanceof BuildingTool) act(editor.tool);
}

function HouseField() {
  const [building, setBuilding] = useToolOptions("building");
  const buildings = listBuildings(useEditorState((state) => state.document.nodes));
  return <PickField label="Будівля" value={building.group ?? ""} options={buildings.map(({ group }) => ({ value: group, label: group }))} onChange={(group) => setBuilding({ group })} />;
}

export function RoofOptions() {
  const editor = useEditor();
  const [building, setBuilding] = useToolOptions("building");
  const nodes = useEditorState((state) => state.document.nodes);
  const standing = findHouseRoof(nodes, building.group);
  const roof = findRoofShape(nodes, building);
  const hasHouse = listBuildings(nodes).length > 0;
  return (
    <>
      {hasHouse ? <HouseField /> : null}
      <PickField label="Форма" value={roof} options={listRoofShapes(building.roofMaterial)} onChange={(shape) => setBuilding({ roof: shape, isRoofPicked: true })} />
      <MaterialField label="Покрівля" value={building.roofMaterial} onChange={(roofMaterial) => setBuilding({ roofMaterial, roof: fitRoofShape(roof, roofMaterial) })} />
      <FoldPart title="Розмір даху">
        <FeetField label="Висота даху" min={300} max={20_000} value={building.rise} onCommit={(rise) => setBuilding({ rise })} />
        {roof === "vault" ? null : <FeetField label="Звис" min={0} max={3000} value={building.overhang} onCommit={(overhang) => setBuilding({ overhang })} />}
      </FoldPart>
      {standing && standing.shape !== roof ? <p className="text-sm text-slate-400">Зараз над домом: {ROOF_NAMES[standing.shape].toLocaleLowerCase("uk")}. «Накрити дахом» замінить його.</p> : null}
      {hasHouse ? <div className="grid"><PanelButton icon={House} tone="main" onClick={() => runOnHouse(editor, (tool) => tool.addRoof())}>Накрити дахом</PanelButton></div> : null}
    </>
  );
}

export function BuildingOptions() {
  const editor = useEditor();
  const [building, setBuilding] = useToolOptions("building");
  const hasHouse = useEditorState((state) => listBuildings(state.document.nodes).length > 0);
  const kit = useEditorState((state) => findKit(state.options));
  if (!hasHouse)
    return (
      <>
        <p className="text-sm text-slate-400">Поки немає жодної будівлі: спершу поставте кімнату.</p>
        <PanelButton icon={House} onClick={() => editor.chooseTool("room")}>Поставити кімнату</PanelButton>
      </>
    );
  return (
    <>
      <HouseField />
      <KitField />
      <div className="grid"><PanelButton icon={PaintRoller} isDisabled={!kit} onClick={() => runOnHouse(editor, (tool) => kit && tool.dress(kit))}>Переодягнути будівлю</PanelButton></div>
      <PanelPart title="Поверх">
        <MaterialField label="Перекриття" value={building.floor} onChange={(floor) => setBuilding({ floor })} />
        <div className="grid"><PanelButton icon={ArrowUpFromLine} tone="main" onClick={() => runOnHouse(editor, (tool) => tool.addStorey())}>Додати поверх</PanelButton></div>
      </PanelPart>
      <PanelPart title="Погріб">
        <FeetField label="Глибина" min={toMm(7)} max={12_000} value={building.depth} onCommit={(depth) => setBuilding({ depth })} />
        <div className="grid"><PanelButton icon={Shovel} tone="main" onClick={() => runOnHouse(editor, (tool) => tool.addCellar())}>Викопати погріб</PanelButton></div>
      </PanelPart>
      <PanelPart title="Двір">
        <div className="grid"><PanelButton icon={Fence} tone="main" onClick={() => runOnHouse(editor, (tool) => tool.addYard())}>Облаштувати двір</PanelButton></div>
      </PanelPart>
    </>
  );
}

export function SlabOptions() {
  const [slab, setSlab] = useToolOptions("slab");
  return (
    <>
      <Segmented label="Що робити" value={slab.mode} options={[{ value: "slab", label: "Плита" }, { value: "round", label: "Кругла" }, { value: "hole", label: "Проріз" }]} onChange={(mode) => setSlab({ mode })} />
      {slab.mode === "hole" ? <p className="text-sm text-slate-400">Проріз вирізається в перекритті, на якому ви почали жест.</p> : (
        <>
          <MaterialField label="Матеріал" value={slab.material} onChange={(material) => setSlab({ material })} />
          <FeetField label="Товщина" min={20} max={6000} value={slab.thickness} onCommit={(thickness) => setSlab({ thickness })} />
        </>
      )}
      <AreaByNumbers />
    </>
  );
}

export function StairsOptions() {
  const [stairs, setStairs] = useToolOptions("stairs");
  const isSlope = stairs.kind === "slope";
  /// По горі кладуть камінь без поруччя: дерев’яні сходи з хати там чужі.
  const pickKind = (kind: typeof stairs.kind) => setStairs(kind === "slope" ? { kind, material: "fieldstone", hasRail: false } : { kind, ...(isSlope && { material: "timber", hasRail: true }) });
  return (
    <>
      <Segmented label="Вид" value={stairs.kind} options={[{ value: "stairs", label: "Сходи" }, { value: "slope", label: "По схилу" }, { value: "ladder", label: "Драбина й люк" }]} onChange={pickKind} />
      {stairs.kind === "ladder" ? null : (
        <>
          {isSlope ? null : <PickField label="Поворот" value={stairs.turn} options={listOptions(TURN_NAMES)} onChange={(turn) => setStairs({ turn })} />}
          {!isSlope && isSpiral(stairs) ? <FeetField label="Діаметр" min={LEAST_SPIRAL_MM} max={12_000} value={Math.max(LEAST_SPIRAL_MM, stairs.width * 2)} onCommit={(size) => setStairs({ width: Math.round(size / 2) })} /> : <FeetField label="Ширина" min={600} max={6000} value={stairs.width} onCommit={(width) => setStairs({ width })} />}
          <MaterialField label="Матеріал" value={stairs.material} onChange={(material) => setStairs({ material })} />
          <SwitchField label="Поруччя" isChecked={stairs.hasRail} onChange={(hasRail) => setStairs({ hasRail })} />
        </>
      )}
      {isSlope ? null : <TurnRow>Напрям сходів</TurnRow>}
    </>
  );
}

export function BridgeOptions() {
  const [bridge, setBridge] = useToolOptions("bridge");
  return (
    <>
      <PickField label="Міст" value={bridge.style} options={listOptions(BRIDGE_NAMES)} onChange={(style) => setBridge({ style })} />
      <FeetField label="Ширина" min={600} max={20_000} value={bridge.width} onCommit={(width) => setBridge({ width })} />
      <FeetField label={bridge.style === "rope" ? "Провис" : "Вигин угору"} min={0} max={10 * MM_PER_FOOT} value={bridge.rise} onCommit={(rise) => setBridge({ rise })} />
      <LineByNumbers action="Поставити міст" />
    </>
  );
}

export function BlockOptions() {
  const [block, setBlock] = useToolOptions("block");
  return (
    <>
      <PickField label="Форма" value={block.shape} options={listOptions(BLOCK_NAMES)} onChange={(shape) => setBlock({ shape })} />
      <FeetField label="Висота" min={20} max={60_000} value={block.height} onCommit={(height) => setBlock({ height })} />
      <MaterialField label="Матеріал" value={block.material} onChange={(material) => setBlock({ material })} />
      <AreaByNumbers />
    </>
  );
}
