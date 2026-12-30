"use client";

import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, ArrowDownToLine, ArrowLeft, Copy, CopyPlus, Focus, Group, Layers, ListPlus, Pipette, ScanEye, RotateCcw, RotateCw, SquareDashedMousePointer, SquarePlus, Trash2, TriangleRight, Ungroup } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { findPivot } from "@/rules/world3d/edit/node-box";
import { scaleNodes, setNodeField } from "@/rules/world3d/edit/transform";
import type { WorldNode } from "@/rules/world3d/nodes";
import { alignSelected, changeNodes, copySelected, dropSelected, duplicateSelected, groupSelected, layAlongSlope, removeSelected, spreadSelected, turnSelected, ungroupSelected } from "../editor-actions";
import { countThings, KIND_NAMES, nameNode } from "../editor-names";
import { showOnly } from "../shown-nodes";
import { SelectTool } from "../tools/select-tool";
import { FoldPart, IconButton, NumberField, PanelButton, PanelPart, TextField } from "./fields";
import { FlagRows, KindFields, OpeningFields, OwnAxesSwitch, PlaceFields, SharedMaterial, SharedSizes, SharedWallLook, ShiftFields, SizeFields, SizeInputs, TurnAxisField } from "./NodeFields";
import { KIND_ICONS } from "./tool-list";
import { ToolHint } from "./ToolOptionsPanel";
import { useEditor, useEditorState, useToolOptions } from "./use-editor";

export function SelectionPanel() {
  const editor = useEditor();
  const selection = useEditorState((state) => state.selection);
  const nodes = useEditorState((state) => state.document.nodes);
  const isSampling = useEditorState((state) => state.isSampling);
  const [{ isAdding, isFraming }, setSelect] = useToolOptions("select");
  const wanted = new Set(selection);
  const chosen = nodes.filter(({ id }) => wanted.has(id));
  if (!chosen.length) return null;
  return (
    <div className="space-y-3">
      <SelectionHead nodes={chosen} />
      <div role="toolbar" aria-label="Дії з вибраним">
        <div className="flex items-start gap-3">
          <Captioned text="Повернути">
            <IconButton icon={RotateCcw} label="Повернути ліворуч" onClick={() => turnSelected(editor, 1)} />
            <IconButton icon={RotateCw} label="Повернути праворуч" onClick={() => turnSelected(editor, -1)} />
          </Captioned>
          <Captioned text="Копія"><IconButton icon={CopyPlus} label="Копія" onClick={() => duplicateSelected(editor)} /></Captioned>
          <Captioned text="Видалити" className="ml-auto text-rose-200"><IconButton icon={Trash2} label="Видалити" onClick={() => void removeSelected(editor)} className="text-rose-200" /></Captioned>
        </div>
        <div className="grid grid-cols-4 gap-0.5">
          <IconButton hasCaption icon={SquarePlus} label="Ще один" title="Додавати до вибраного" isOn={isAdding} onClick={() => setSelect({ isAdding: !isAdding })} />
          <IconButton hasCaption icon={SquareDashedMousePointer} label="Обвести" title="Вибирати рамкою" isOn={isFraming} onClick={() => setSelect({ isFraming: !isFraming })} />
          <IconButton hasCaption icon={Copy} label="Копіювати" onClick={() => copySelected(editor)} />
          <IconButton hasCaption icon={ArrowDownToLine} label="Опустити" title="Опустити на поверхню" onClick={() => dropSelected(editor)} />
          {chosen.some(({ kind }) => kind === "prop") ? <IconButton hasCaption icon={TriangleRight} label="За нахилом" title="Покласти за нахилом поверхні" onClick={() => layAlongSlope(editor)} /> : null}
          <IconButton hasCaption icon={ScanEye} label="Ближче" title="Показати ближче" onClick={() => editor.focusOn(chosen)} />
          <IconButton hasCaption icon={Focus} label="Лише це" title="Показати лише вибране" onClick={() => showOnly(editor, chosen.length === 1 ? nameNode(chosen[0]) : countThings(chosen.length), chosen)} />
          <IconButton hasCaption icon={Pipette} label="Як інше" title="Зробити як інше" isOn={isSampling} onClick={() => (isSampling ? editor.returnTool() : editor.startSampling())} />
        </div>
      </div>
      {isSampling ? <div role="status"><ToolHint /></div> : null}
      {chosen.length === 1 ? <SingleFields key={chosen[0].id} node={chosen[0]} /> : <ManyFields nodes={chosen} />}
      <FlagRows nodes={chosen} />
      <FoldPart title="Деталі">{chosen.length === 1 ? <SingleDetails key={chosen[0].id} node={chosen[0]} /> : <ManyDetails nodes={chosen} />}</FoldPart>
    </div>
  );
}

const Captioned = ({ text, className, children }: { text: string; className?: string; children: ReactNode }) => (
  <div className={cn("grid justify-items-center text-xs text-slate-300", className)}>
    <div className="flex">{children}</div>
    <span aria-hidden className="pointer-events-none -mt-1.5 pb-1">{text}</span>
  </div>
);

function SelectionHead({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const [first] = nodes;
  const Icon = KIND_ICONS[first.kind];
  const isOne = nodes.length === 1;
  const pickNext = () => {
    if (!(editor.tool instanceof SelectTool && editor.tool.pickNext())) editor.notify("Під курсором більше нічого немає.");
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <IconButton icon={ArrowLeft} label="Зняти вибір" onClick={() => editor.select([])} className="-ml-2" />
        <h3 className="flex min-w-0 flex-1 items-center gap-2 font-rpg-display text-base text-slate-100">
          {isOne ? <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}
          <span className="truncate">{isOne ? nameNode(first) : countThings(nodes.length)}</span>
        </h3>
        <IconButton hasCaption icon={Layers} label="Що під ним" onClick={pickNext} />
        {isOne && first.group ? <IconButton hasCaption icon={ListPlus} label="Вся група" title={`Вибрати всю групу «${first.group}»`} onClick={() => editor.tool instanceof SelectTool && editor.tool.selectGroup(first.id)} /> : null}
      </div>
      {isOne ? <TextField isLabelHidden label="Назва обʼєкта" placeholder={KIND_NAMES[first.kind]} value={first.name ?? ""} onCommit={(name) => changeNodes(editor, "Назва", [first], (node) => setNodeField(node, "name", name))} /> : null}
    </div>
  );
}

function SingleFields({ node }: { node: WorldNode }) {
  return (
    <>
      <fieldset disabled={node.isLocked} className="min-w-0 space-y-3 disabled:opacity-60">
        {node.isLocked ? <p className="text-sm text-gold-200">Обʼєкт замкнено. Зніміть замок унизу, щоб змінити його.</p> : null}
        {node.kind === "wall" ? <SizeInputs node={node} axes={[0, 1]} /> : null}
        {node.kind === "wall" && node.openings.length ? <OpeningFields wall={node} /> : null}
        <KindFields node={node} />
      </fieldset>
      <GroupField nodes={[node]} />
    </>
  );
}

function SingleDetails({ node }: { node: WorldNode }) {
  return (
    <fieldset disabled={node.isLocked} className="min-w-0 space-y-3 disabled:opacity-60">
      <SizeFields node={node} />
      <PlaceFields node={node} />
    </fieldset>
  );
}

const areWalls = (nodes: readonly WorldNode[]) => nodes.every(({ kind }) => kind === "wall");

function ManyDetails({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  return (
    <>
      {areWalls(nodes) ? null : <SharedSizes nodes={nodes} />}
      <PanelPart title="Посунути на">
        <ShiftFields nodes={nodes} />
        <OwnAxesSwitch />
        <TurnAxisField nodes={nodes} />
        <NumberField label="Повернути на" unit="°" min={-360} max={360} step={5} value={0} onCommit={(degrees) => turnSelected(editor, 1, degrees)} />
        <NumberField label="Масштаб" unit="×" min={0.1} max={10} step={0.1} value={1} onCommit={(factor) => editor.commit("Масштаб", { put: scaleNodes(nodes, findPivot(nodes), factor) })} />
      </PanelPart>
    </>
  );
}

function ManyFields({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  return (
    <>
      {areWalls(nodes) ? <SharedSizes nodes={nodes} /> : null}
      <GroupField nodes={nodes} />
      <SharedMaterial nodes={nodes} />
      <SharedWallLook nodes={nodes} />
      <PanelPart title="Вирівняти">
        <div className="flex flex-wrap gap-0.5">
          <IconButton icon={AlignStartVertical} label="За західним краєм" onClick={() => alignSelected(editor, 0, "min")} />
          <IconButton icon={AlignCenterVertical} label="За серединою, захід — схід" onClick={() => alignSelected(editor, 0, "center")} />
          <IconButton icon={AlignEndVertical} label="За східним краєм" onClick={() => alignSelected(editor, 0, "max")} />
          <IconButton icon={AlignStartHorizontal} label="За північним краєм" onClick={() => alignSelected(editor, 2, "min")} />
          <IconButton icon={AlignCenterHorizontal} label="За серединою, північ — південь" onClick={() => alignSelected(editor, 2, "center")} />
          <IconButton icon={AlignEndHorizontal} label="За південним краєм" onClick={() => alignSelected(editor, 2, "max")} />
          <IconButton icon={AlignHorizontalDistributeCenter} label="Рівні проміжки, захід — схід" onClick={() => spreadSelected(editor, 0)} />
          <IconButton icon={AlignVerticalDistributeCenter} label="Рівні проміжки, північ — південь" onClick={() => spreadSelected(editor, 2)} />
        </div>
      </PanelPart>
    </>
  );
}

/// Група — це й спосіб рухати все разом, і заготовка, яку можна поставити ще раз.
function GroupField({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const [name, setName] = useState("");
  const group = nodes.every((node) => node.group === nodes[0].group) ? nodes[0].group : undefined;
  if (group) return <div className="flex items-center gap-2 text-sm text-slate-300"><span className="min-w-0 flex-1 truncate">Група: <span className="text-slate-100">{group}</span></span><PanelButton icon={Ungroup} onClick={() => ungroupSelected(editor)}>Вийняти</PanelButton></div>;
  if (nodes.length < 2) return null;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (groupSelected(editor, name)) editor.notify("Готово. Копію ставить інструмент «Заготовки».");
      }}
      className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2"
    >
      <label className="min-w-0 text-sm text-slate-300">
        <span className="block pb-1">Група й заготовка</span>
        <input value={name} maxLength={80} placeholder="Заготовка" onChange={(event) => setName(event.target.value)} className="h-11 w-full min-w-0 rounded-xl border border-white/10 bg-slate-950/60 px-3 text-base text-slate-100 outline-none focus-visible:border-arcane-300/60 focus-visible:ring-1 focus-visible:ring-arcane-300/60 [@container(min-width:40rem)]:text-sm" />
      </label>
      <button type="submit" className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10"><Group className="h-4 w-4" aria-hidden />Обʼєднати</button>
    </form>
  );
}
