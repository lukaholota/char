"use client";

import { ClipboardPaste, Pencil, Pipette } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GRID_STEPS, YAW_STEPS } from "@/rules/world3d/edit/snap";
import { Segmented } from "../../../MapToolbar";
import { pasteCopied } from "../editor-actions";
import { countThings } from "../editor-names";
import type { ToolId } from "../editor-store";
import { PanelButton, PanelPart, SwitchField } from "./fields";
import { CaveOptions, CutOptions, LightOptions, MeasureOptions, PaintOptions, PlantOptions, PropOptions, TerrainOptions, WaterOptions, ZoneOptions } from "./LandOptions";
import { PresetLibrary, PresetList } from "./PresetLibrary";
import { BlockOptions, BridgeOptions, BuildingOptions, OpeningOptions, RoomOptions, SlabOptions, StairsOptions, TurnRow, WallOptions } from "./StructureOptions";
import { useEditor, useEditorState, useToolOptions } from "./use-editor";

const OPTIONS: Record<ToolId, () => ReactNode> = {
  select: SelectOptions, room: RoomOptions, wall: WallOptions, opening: OpeningOptions, building: BuildingOptions, slab: SlabOptions, stairs: StairsOptions, bridge: BridgeOptions, block: BlockOptions,
  terrain: TerrainOptions, paint: PaintOptions, water: WaterOptions, cut: CutOptions, cave: CaveOptions, plants: PlantOptions, prop: PropOptions, light: LightOptions, zone: ZoneOptions, stamp: StampOptions, measure: MeasureOptions,
};
const UNSNAPPED: readonly ToolId[] = ["terrain", "paint", "plants", "measure"];
const KEYS_ONLY = "[@media(hover:none)]:hidden";
const splitSentences = (text: string) => text.split(/(?<=\.)\s+/);
/// Латиницею в підказках пишуться лише клавіші, а на дотику їх немає.
const hasKeyName = (sentence: string) => /[a-z]/i.test(sentence);

export function ToolHint() {
  const hint = useEditorState((state) => state.hint);
  return hint ? <p className="text-sm text-slate-300">{splitSentences(hint).map((sentence) => <span key={sentence} className={cn(hasKeyName(sentence) && KEYS_ONLY)}>{sentence} </span>)}</p> : null;
}

export function ToolOptionsPanel() {
  const tool = useEditorState((state) => state.tool);
  const Options = OPTIONS[tool];
  return (
    <div className="space-y-3">
      <ToolHint />
      {tool === "select" || UNSNAPPED.includes(tool) ? null : <PlacedButton />}
      {tool === "measure" ? null : <SampleButton />}
      <Options />
      {UNSNAPPED.includes(tool) ? null : <SnapFields />}
    </div>
  );
}

/// Кнопка стоїть завжди, щоб поля під нею не стрибали, коли щось поставлено.
function PlacedButton() {
  const editor = useEditor();
  const isEmpty = useEditorState((state) => state.placed.length === 0);
  return <div className="grid"><PanelButton icon={Pencil} isDisabled={isEmpty} onClick={() => editor.selectPlaced()}>Змінити щойно поставлене</PanelButton></div>;
}

/// У рельєфі зразок дає висоту, в решті — матеріал, модель і числа.
function SampleButton() {
  const editor = useEditor();
  const isSampling = useEditorState((state) => state.isSampling);
  const isHeight = useEditorState((state) => state.tool === "terrain");
  return <div className="grid"><PanelButton icon={Pipette} tone={isSampling ? "main" : undefined} onClick={() => (isSampling ? editor.returnTool() : editor.startSampling())}>{isSampling ? "Не брати" : isHeight ? "Взяти висоту з місця" : "Взяти з наявного"}</PanelButton></div>;
}

function SnapFields() {
  const editor = useEditor();
  const stepFeet = useEditorState((state) => state.stepFeet);
  const yawStep = useEditorState((state) => state.yawStep);
  return (
    <PanelPart title="Крок сітки, фути">
      <Segmented label="Крок сітки" value={String(stepFeet)} options={GRID_STEPS.map((step) => ({ value: String(step), label: step.toLocaleString("uk-UA") }))} onChange={(step) => editor.store.setState({ stepFeet: Number(step) })} />
      <p className="font-rpg-display text-sm text-slate-200">Крок повороту</p>
      <Segmented label="Крок повороту" value={String(yawStep)} options={YAW_STEPS.map((step) => ({ value: String(step), label: `${step}°` }))} onChange={(step) => editor.store.setState({ yawStep: Number(step) })} />
      <p className={cn("text-xs text-slate-400", KEYS_ONLY)}>З клавішею Alt сітка й прилипання вимикаються.</p>
    </PanelPart>
  );
}

function SelectOptions() {
  const editor = useEditor();
  const [select, setSelect] = useToolOptions("select");
  return (
    <>
      <SwitchField label="Додавати до вибраного" isChecked={select.isAdding} onChange={(isAdding) => setSelect({ isAdding })} />
      <SwitchField label="Вибирати рамкою" isChecked={select.isFraming} onChange={(isFraming) => setSelect({ isFraming })} />
      <div className="grid gap-2"><PanelButton icon={ClipboardPaste} onClick={() => pasteCopied(editor)}>Вставити скопійоване</PanelButton></div>
      <PresetList />
    </>
  );
}

function StampOptions() {
  const editor = useEditor();
  const [stamp] = useToolOptions("stamp");
  return (
    <>
      {stamp.nodes.length || stamp.vignette ? <TurnRow>Зараз: <span className="text-slate-100">{stamp.name}</span>{stamp.vignette ? null : `, ${countThings(stamp.nodes.length)}`}</TurnRow> : null}
      <PresetLibrary />
      <div className="grid"><PanelButton icon={ClipboardPaste} onClick={() => pasteCopied(editor)}>Взяти скопійоване</PanelButton></div>
    </>
  );
}
