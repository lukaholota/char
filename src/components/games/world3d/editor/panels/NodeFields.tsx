"use client";

import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { changeOpening, isDoorway, removeOpening } from "@/rules/world3d/edit/openings";
import { SIZE_TOPS, SMALLEST_MM, isSizedNode } from "@/rules/world3d/edit/sizes";
import { LEAST_SPIRAL_MM, turnStairs } from "@/rules/world3d/edit/stairs";
import { resizeNode, setNodeField } from "@/rules/world3d/edit/transform";
import { WORLD_MATERIALS, type WallNode, type WallOpening, type WorldNode, type WorldNodeKind } from "@/rules/world3d/nodes";
import { PROP_CATEGORIES, WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { isSpiral } from "@/rules/world3d/spiral";
import { NodeModelUpdate } from "../../workshop/import/NodeModelUpdate";
import { changeNodes } from "../editor-actions";
import { BLOCK_NAMES, BRIDGE_NAMES, LIGHT_NAMES, listRoofShapes, TOP_NAMES, TRIM_NAMES, TURN_NAMES, WATER_NAMES } from "../editor-names";
import { patchNode, withMaterial, type Patch } from "../look";
import { OPENING_NAMES } from "../node-links";
import { ColorField, FeetField, listOptions, MaterialField, NumberField, PanelButton, PanelPart, PickField, SwitchField } from "./fields";
import { LeverFields, ZoneFields } from "./LinkFields";
import { LIGHT_COLORS, PROP_COLORS } from "./palettes";
import { useEditor, useEditorState } from "./use-editor";

const SIZE_NAMES: Partial<Record<WorldNodeKind, readonly [string, string, string]>> = {
  wall: ["Довжина", "Висота", "Товщина"], stairs: ["Ширина", "Підйом", "Довжина"], bridge: ["Ширина", "Товщина", "Довжина"], roof: ["Уздовж гребеня", "Висота", "Упоперек"], water: ["Ширина", "Глибина", "Довжина"],
};
const PLAIN_SIZES = ["Ширина", "Висота", "Глибина"] as const;
const SPIRAL_SIZES = ["Діаметр", "Підйом", "Діаметр"] as const;
const isSpiralNode = (node: WorldNode) => node.kind === "stairs" && isSpiral(node);
const nameOpenings = (opening: WallOpening) => (isDoorway({ ...opening, kind: "arch" }) ? OPENING_NAMES : { ...OPENING_NAMES, arch: "Отвір без скла" });
const NO_ROOM = "Отвір не вміщається: він виходить за край стіни або накладається на сусідній.";

function useNodeChange(label: string, node: WorldNode) {
  const editor = useEditor();
  return (change: (node: WorldNode) => WorldNode) => changeNodes(editor, label, [node], change);
}

export function PlaceFields({ node }: { node: WorldNode }) {
  const change = useNodeChange("Положення", node);
  const setAt = (axis: 0 | 1 | 2, value: number) => change((known) => ({ ...known, at: [axis === 0 ? value : known.at[0], axis === 1 ? value : known.at[1], axis === 2 ? value : known.at[2]] }));
  return (
    <PanelPart title="Положення">
      <div className="grid grid-cols-3 gap-2">
        <FeetField isCompact label="Схід, X" value={node.at[0]} onCommit={(value) => setAt(0, value)} />
        <FeetField isCompact label="Висота, Y" value={node.at[1]} onCommit={(value) => setAt(1, value)} />
        <FeetField isCompact label="Південь, Z" value={node.at[2]} onCommit={(value) => setAt(2, value)} />
      </div>
      {node.kind === "terrain" ? null : <NumberField label="Поворот" unit="°" min={-360} max={360} step={5} value={node.yaw} onCommit={(yaw) => change((known) => ({ ...known, yaw: ((yaw % 360) + 360) % 360 }))} />}
    </PanelPart>
  );
}

export function SizeFields({ node }: { node: WorldNode }) {
  const change = useNodeChange("Розмір", node);
  if (node.kind === "prop" || node.kind === "asset") return <NumberField label="Масштаб" unit="×" min={0.2} max={5} step={0.1} value={node.scale} onCommit={(scale) => change((known) => ({ ...known, scale }) as WorldNode)} />;
  if (!isSizedNode(node)) return null;
  const isRound = isSpiralNode(node), names = isRound ? SPIRAL_SIZES : SIZE_NAMES[node.kind] ?? PLAIN_SIZES, tops = SIZE_TOPS[node.kind];
  return (
    <PanelPart title="Розмір">
      <div className="grid grid-cols-3 gap-2">
        {([0, 1, 2] as const).filter((axis) => axis < 2 || !isRound).map((axis) => <FeetField key={axis} isCompact label={names[axis]} min={isRound && axis === 0 ? LEAST_SPIRAL_MM : SMALLEST_MM} max={tops[axis]} value={node.size[axis]} onCommit={(value) => change((known) => resizeNode(known, axis, value))} />)}
      </div>
    </PanelPart>
  );
}

const PROP_OPTIONS = (Object.keys(WORLD_PROPS) as PropModel[]).map((model) => ({ value: model, label: `${WORLD_PROPS[model].name} — ${PROP_CATEGORIES[WORLD_PROPS[model].category].toLocaleLowerCase("uk")}` })).sort((a, b) => a.label.localeCompare(b.label, "uk"));

export function KindFields({ node }: { node: WorldNode }) {
  const change = useNodeChange("Вигляд", node);
  const patch = <Node extends WorldNode>(known: Node, next: Patch<Node>) => change(() => patchNode(known, next));
  const material = "material" in node ? <MaterialField label="Матеріал" value={node.material} onChange={(next) => change((known) => withMaterial(known, next))} /> : null;
  switch (node.kind) {
    case "wall": return (
      <>
        {material}
        <PickField label="Оздоба" value={node.trim ?? "none"} options={listOptions(TRIM_NAMES)} onChange={(trim) => patch(node, { trim: trim === "none" ? undefined : trim })} />
        <PickField label="Верх" value={node.top ?? "flat"} options={listOptions(TOP_NAMES)} onChange={(top) => patch(node, { top: top === "flat" ? undefined : top })} />
        <FeetField label="Фронтон над стіною" min={0} max={20_000} value={node.gable ?? 0} onCommit={(gable) => patch(node, { gable: gable < SMALLEST_MM ? undefined : gable })} />
      </>
    );
    case "stairs": return (
      <>
        {material}
        <PickField label="Поворот маршу" value={node.turn} options={listOptions(TURN_NAMES)} onChange={(turn) => change((known) => (known.kind === "stairs" ? turnStairs(known, turn) : known))} />
        <SwitchField label="Поруччя" isChecked={!!node.rail} onChange={(hasRail) => patch(node, { rail: hasRail || undefined })} />
        {isSpiral(node) ? null : <SwitchField label="Суцільні під сходинками" isChecked={!!node.isSolid} onChange={(isSolid) => patch(node, { isSolid: isSolid || undefined })} />}
      </>
    );
    case "roof": return <>{material}<PickField label="Форма" value={node.shape} options={listRoofShapes(node.material)} onChange={(shape) => patch(node, { shape })} /></>;
    case "block": return <>{material}<PickField label="Форма" value={node.shape} options={listOptions(BLOCK_NAMES)} onChange={(shape) => patch(node, { shape })} /></>;
    case "hatch": return (
      <>
        {material}
        <SwitchField label="Відчинений" isChecked={!!node.isOpen} onChange={(isOpen) => patch(node, { isOpen: isOpen || undefined, ...(isOpen && { isBarred: undefined }) })} />
        <SwitchField label="Замкнений на засув" isChecked={!!node.isBarred} onChange={(isBarred) => patch(node, { isBarred: isBarred || undefined, ...(isBarred && { isOpen: undefined }) })} />
      </>
    );
    case "bridge": return (
      <>
        <PickField label="Міст" value={node.style} options={listOptions(BRIDGE_NAMES)} onChange={(style) => patch(node, { style })} />
        <FeetField label={node.style === "rope" ? "Провис" : "Вигин угору"} min={0} max={6000} value={node.rise} onCommit={(rise) => patch(node, { rise })} />
        <FeetField label="Перепад країв" min={-20_000} max={20_000} value={node.drop ?? 0} onCommit={(drop) => patch(node, { drop: drop || undefined })} />
      </>
    );
    case "water": return <PickField label="Вид" value={node.style} options={listOptions(WATER_NAMES)} onChange={(style) => patch(node, { style })} />;
    case "light": return (
      <>
        <PickField label="Джерело" value={node.style} options={listOptions(LIGHT_NAMES)} onChange={(style) => patch(node, { style })} />
        <ColorField label="Колір світла" value={node.color} colors={LIGHT_COLORS} onChange={(color) => color !== null && patch(node, { color })} />
        <NumberField label="Яскравість" min={0} max={1000} step={10} value={node.power} onCommit={(power) => patch(node, { power })} />
        <FeetField label="Дальність" min={500} max={60_000} value={node.reach} onCommit={(reach) => patch(node, { reach })} />
        <SwitchField label="Горить від початку" isChecked={!node.isOff} onChange={(isLit) => patch(node, { isOff: isLit ? undefined : true })} />
      </>
    );
    case "zone": return <ZoneFields node={node} />;
    case "prop": return (
      <>
        <PickField label="Предмет" value={node.model} options={PROP_OPTIONS} onChange={(model) => patch(node, { model })} />
        <ColorField label="Колір" emptyLabel="Свій" value={node.tint ?? null} colors={PROP_COLORS} onChange={(tint) => patch(node, { tint: tint ?? undefined })} />
        <LeverFields node={node} />
      </>
    );
    case "asset": return <NodeModelUpdate node={node} />;
    default: return material;
  }
}

const findShared = <Value,>(values: readonly Value[]) => (values.every((value) => value === values[0]) ? values[0] : null);
const MIXED = "mixed";
const addMixed = <Value extends string>(options: { value: Value; label: string }[], value: Value | null) => (value === null ? [{ value: MIXED, label: "Різні" } as const, ...options] : options);

/// Для кількох вибраних: спільний матеріал або «Різні».
export function SharedMaterial({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const dressed = nodes.flatMap((node) => ("material" in node ? [node.material] : []));
  if (!dressed.length) return null;
  return <MaterialField label="Матеріал усіх" materials={WORLD_MATERIALS} value={findShared(dressed)} onChange={(material) => changeNodes(editor, "Матеріал", nodes, (node) => withMaterial(node, material))} />;
}

/// Стіни різної довжини мають одну висоту й товщину: довжину кожної міняють окремо.
export function SharedSizes({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const [{ kind }] = nodes, sized = nodes.filter(isSizedNode);
  if (kind === "asset" || sized.length < nodes.length || sized.some((node) => node.kind !== kind)) return null;
  const tops = SIZE_TOPS[sized[0].kind], walls = sized.filter((node) => node.kind === "wall");
  const isRound = sized.every(isSpiralNode), names = isRound ? SPIRAL_SIZES : SIZE_NAMES[kind] ?? PLAIN_SIZES;
  return (
    <PanelPart title="Розмір усіх">
      <div className={cn("grid gap-2", walls.length ? "grid-cols-2" : "grid-cols-3")}>
        {([0, 1, 2] as const).filter((axis) => (axis > 0 || !walls.length) && (axis < 2 || !isRound)).map((axis) => <FeetField key={axis} isCompact label={names[axis]} min={SMALLEST_MM} max={tops[axis]} value={findShared(sized.map(({ size }) => size[axis]))} onCommit={(value) => changeNodes(editor, "Розмір", nodes, (node) => resizeNode(node, axis, value))} />)}
      </div>
      {walls.length ? <SharedWallLook walls={walls} /> : null}
    </PanelPart>
  );
}

function SharedWallLook({ walls }: { walls: readonly WallNode[] }) {
  const editor = useEditor();
  const trim = findShared(walls.map((wall) => wall.trim ?? "none")), top = findShared(walls.map((wall) => wall.top ?? "flat"));
  const change = (patch: Patch<WallNode>) => editor.commit("Вигляд", { put: walls.map((wall) => patchNode(wall, patch)) });
  return (
    <>
      <PickField label="Оздоба" value={trim ?? MIXED} options={addMixed(listOptions(TRIM_NAMES), trim)} onChange={(next) => next !== MIXED && change({ trim: next === "none" ? undefined : next })} />
      <PickField label="Верх" value={top ?? MIXED} options={addMixed(listOptions(TOP_NAMES), top)} onChange={(next) => next !== MIXED && change({ top: next === "flat" ? undefined : next })} />
    </>
  );
}

export function OpeningFields({ wall }: { wall: WallNode }) {
  const editor = useEditor();
  const openingId = useEditorState((state) => state.openingId);
  const opening = wall.openings.find(({ id }) => id === openingId);
  const change = (patch: Partial<WallOpening>) => {
    const next = changeOpening(wall, opening!.id, patch);
    if (next) editor.commit("Отвір", { put: [next] });
    else editor.notify(NO_ROOM, true);
  };
  const remove = () => {
    if (editor.commit("Отвір прибрано", { put: [removeOpening(wall, opening!.id)] })) editor.select([wall.id]);
  };
  return (
    <PanelPart title="Отвори">
      {wall.openings.length ? (
        <div role="group" aria-label="Отвори стіни" className="flex flex-wrap gap-1">
          {wall.openings.map((entry, index) => <PanelButton key={entry.id} tone={entry.id === openingId ? "main" : undefined} onClick={() => editor.select([wall.id], entry.id === openingId ? null : entry.id)}>{`${nameOpenings(entry)[entry.kind]} ${index + 1}`}</PanelButton>)}
        </div>
      ) : <p className="text-sm text-slate-400">Отворів ще немає. Їх ставить інструмент «Двері».</p>}
      {opening ? (
        <>
          <PickField label="Вид" value={opening.kind} options={listOptions(nameOpenings(opening))} onChange={(kind) => change({ kind })} />
          <div className="grid grid-cols-2 gap-2">
            <FeetField isCompact label="Ширина" min={100} max={20_000} value={opening.width} onCommit={(width) => change({ width })} />
            <FeetField isCompact label="Висота" min={100} max={20_000} value={opening.height} onCommit={(height) => change({ height })} />
            <FeetField isCompact label="Від підлоги" min={0} max={20_000} value={opening.sill} onCommit={(sill) => change({ sill })} />
            <FeetField isCompact label="Від середини" value={opening.at} onCommit={(at) => change({ at })} />
          </div>
          {opening.kind === "arch" ? null : <SwitchField label="Відчинено від початку" isChecked={!!opening.isOpen} onChange={(isOpen) => change({ isOpen: isOpen || undefined, ...(isOpen && { isBarred: undefined }) })} />}
          {opening.kind === "arch" ? null : <SwitchField label="Замкнено на засув" isChecked={!!opening.isBarred} onChange={(isBarred) => change({ isBarred: isBarred || undefined, ...(isBarred && { isOpen: undefined }) })} />}
          {opening.kind === "door" ? <SwitchField label="Потаємні двері" isChecked={!!opening.isSecret} onChange={(isSecret) => change({ isSecret: isSecret || undefined })} /> : null}
          {opening.kind === "window" ? <SwitchField label="Штора" isChecked={!!opening.hasCurtain} onChange={(hasCurtain) => change({ hasCurtain: hasCurtain || undefined, ...(!hasCurtain && { isCurtained: undefined }) })} /> : null}
          {opening.kind === "window" && opening.hasCurtain ? <SwitchField label="Запнута від початку" isChecked={!!opening.isCurtained} onChange={(isCurtained) => change({ isCurtained: isCurtained || undefined })} /> : null}
          <div className="grid"><PanelButton icon={Trash2} tone="danger" onClick={remove}>Прибрати отвір</PanelButton></div>
        </>
      ) : null}
    </PanelPart>
  );
}

export const FlagRows = ({ nodes }: { nodes: readonly WorldNode[] }) => {
  const editor = useEditor();
  const set = (label: string, field: "isSecret" | "isLocked", value: boolean) => changeNodes(editor, label, nodes, (node) => setNodeField(node, field, value));
  return (
    <>
      <SwitchField label="Сховати від гравців" isChecked={nodes.every((node) => node.isSecret)} onChange={(isSecret) => set("Видимість для гравців", "isSecret", isSecret)} />
      <SwitchField label="Замкнути від змін" isChecked={nodes.every((node) => node.isLocked)} onChange={(isLocked) => set("Замок", "isLocked", isLocked)} />
    </>
  );
};
