"use client";

import { Trash2 } from "lucide-react";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { changeOpening, isDoorway, removeOpening } from "@/rules/world3d/edit/openings";
import { SIZE_TOPS, SMALLEST_MM, isSizedNode } from "@/rules/world3d/edit/sizes";
import { LEAST_SPIRAL_MM, turnStairs } from "@/rules/world3d/edit/stairs";
import { tiltOnFloor, turnShift, type TurnAxis } from "@/rules/world3d/edit/slope";
import { resizeNode, setNodeField } from "@/rules/world3d/edit/transform";
import { isLand, WORLD_MATERIALS, type PropNode, type PropTilt, type WallNode, type WallOpening, type WorldNode, type WorldNodeKind } from "@/rules/world3d/nodes";
import { PROP_CATEGORIES, WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { isSpiral } from "@/rules/world3d/spiral";
import { roundVec, type Vec3Mm } from "@/rules/world3d/units";
import { TILT_LIMIT } from "@/rules/world3d/tilt";
import { Segmented } from "../../../MapToolbar";
import { findDoorBlocker } from "../../door-swing";
import { NodeModelUpdate } from "../../workshop/import/NodeModelUpdate";
import { changeNodes, moveSelected } from "../editor-actions";
import { BLOCK_NAMES, BRIDGE_NAMES, LIGHT_NAMES, listRoofShapes, nameNode, TOP_NAMES, TRIM_NAMES, TURN_NAMES, WATER_NAMES } from "../editor-names";
import { patchNode, withMaterial, type Patch } from "../look";
import { OPENING_NAMES } from "../node-links";
import { ColorField, FeetField, FoldPart, listOptions, MaterialField, NumberField, PanelButton, PanelPart, PickField, SwitchField } from "./fields";
import { LeverFields, ZoneFields } from "./LinkFields";
import { isPropDyed, LIGHT_COLORS, PROP_COLORS } from "./palettes";
import { useEditor, useEditorState, useToolOptions } from "./use-editor";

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

const TURN_AXES: { value: TurnAxis; label: string }[] = [{ value: "y", label: "Y довкола" }, { value: "x", label: "X вперед" }, { value: "z", label: "Z набік" }];

/// Чим крутять ручка, кнопки й R. Нахиляти можна лише предмети.
export function TurnAxisField({ nodes }: { nodes: readonly WorldNode[] }) {
  const [{ turnAxis }, setSelect] = useToolOptions("select");
  return nodes.every(({ kind }) => kind === "prop") ? <Segmented label="Вісь повороту" value={turnAxis} options={TURN_AXES} onChange={(next) => setSelect({ turnAxis: next })} /> : null;
}

export function OwnAxesSwitch() {
  const [{ isLocal }, setSelect] = useToolOptions("select");
  return <SwitchField label="Рухати за осями обʼєкта" isChecked={isLocal} onChange={(next) => setSelect({ isLocal: next })} />;
}

/// Кілька речей їдуть осями першої з них.
export function ShiftFields({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const [{ isLocal }] = useToolOptions("select");
  const shift = (way: Vec3Mm) => moveSelected(editor, roundVec(turnShift(way, isLocal ? nodes[0].yaw : 0)));
  return (
    <div className="grid grid-cols-3 gap-2">
      <FeetField isCompact label={isLocal ? "Уздовж X" : "Схід, X"} value={0} onCommit={(value) => shift([value, 0, 0])} />
      <FeetField isCompact label="Вгору, Y" value={0} onCommit={(value) => shift([0, value, 0])} />
      <FeetField isCompact label={isLocal ? "Уздовж Z" : "Південь, Z"} value={0} onCommit={(value) => shift([0, 0, value])} />
    </div>
  );
}

function TiltFields({ node }: { node: PropNode }) {
  const change = useNodeChange("Нахил", node);
  const { pitch, roll } = node.tilt ?? { pitch: 0, roll: 0 };
  const setAngles = (next: Partial<PropTilt>) => change((known) => (known.kind === "prop" ? tiltOnFloor(known, { pitch, roll, ...next }) : known));
  return (
    <>
      <NumberField label="Нахил уперед-назад, X" unit="°" min={-TILT_LIMIT} max={TILT_LIMIT} step={5} value={pitch} onCommit={(value) => setAngles({ pitch: value })} />
      <NumberField label="Нахил набік, Z" unit="°" min={-TILT_LIMIT} max={TILT_LIMIT} step={5} value={roll} onCommit={(value) => setAngles({ roll: value })} />
    </>
  );
}

export function PlaceFields({ node }: { node: WorldNode }) {
  const [{ isLocal }] = useToolOptions("select");
  const change = useNodeChange("Положення", node);
  const setAt = (axis: 0 | 1 | 2, value: number) => change((known) => ({ ...known, at: [axis === 0 ? value : known.at[0], axis === 1 ? value : known.at[1], axis === 2 ? value : known.at[2]] }));
  return (
    <PanelPart title="Положення й поворот">
      {isLocal && !isLand(node) ? <ShiftFields nodes={[node]} /> : (
        <div className="grid grid-cols-3 gap-2">
          <FeetField isCompact label="Схід, X" value={node.at[0]} onCommit={(value) => setAt(0, value)} />
          <FeetField isCompact label="Висота, Y" value={node.at[1]} onCommit={(value) => setAt(1, value)} />
          <FeetField isCompact label="Південь, Z" value={node.at[2]} onCommit={(value) => setAt(2, value)} />
        </div>
      )}
      {isLand(node) ? null : <OwnAxesSwitch />}
      {isLand(node) ? null : <NumberField label="Поворот" unit="°" min={-360} max={360} step={5} value={node.yaw} onCommit={(yaw) => change((known) => ({ ...known, yaw: ((yaw % 360) + 360) % 360 }))} />}
      {node.kind === "prop" ? <TiltFields node={node} /> : null}
      <TurnAxisField nodes={[node]} />
    </PanelPart>
  );
}

export function SizeFields({ node }: { node: WorldNode }) {
  const change = useNodeChange("Розмір", node);
  if (node.kind === "prop" || node.kind === "asset") return <PanelPart title="Розмір"><NumberField label="Масштаб" unit="×" min={0.2} max={5} step={0.1} value={node.scale} onCommit={(scale) => change((known) => ({ ...known, scale }) as WorldNode)} /></PanelPart>;
  if (!isSizedNode(node)) return null;
  /// Довжину й висоту стіни міняють часто, тож вони вгорі панелі.
  const axes = node.kind === "wall" ? [2] as const : isSpiralNode(node) ? [0, 1] as const : [0, 1, 2] as const;
  return <PanelPart title="Розмір"><SizeInputs node={node} axes={axes} /></PanelPart>;
}

export function SizeInputs({ node, axes }: { node: WorldNode; axes: readonly (0 | 1 | 2)[] }) {
  const change = useNodeChange("Розмір", node);
  if (!isSizedNode(node)) return null;
  const isRound = isSpiralNode(node), names = isRound ? SPIRAL_SIZES : SIZE_NAMES[node.kind] ?? PLAIN_SIZES, tops = SIZE_TOPS[node.kind];
  return (
    <div className="grid grid-cols-3 gap-2">
      {axes.map((axis) => <FeetField key={axis} isCompact label={names[axis]} min={isRound && axis === 0 ? LEAST_SPIRAL_MM : SMALLEST_MM} max={tops[axis]} value={node.size[axis]} onCommit={(value) => change((known) => resizeNode(known, axis, value))} />)}
    </div>
  );
}

const PROP_OPTIONS = (Object.keys(WORLD_PROPS) as PropModel[]).map((model) => ({ value: model, label: `${WORLD_PROPS[model].name} — ${PROP_CATEGORIES[WORLD_PROPS[model].category].toLocaleLowerCase("uk")}` })).sort((a, b) => a.label.localeCompare(b.label, "uk"));

export function KindFields({ node }: { node: WorldNode }) {
  const editor = useEditor();
  const change = useNodeChange("Вигляд", node);
  const patch = <Node extends WorldNode>(known: Node, next: Patch<Node>) => change(() => patchNode(known, next));
  const material = "material" in node ? <MaterialField label="Матеріал" value={node.material} onChange={(next) => change((known) => withMaterial(known, next))} /> : null;
  switch (node.kind) {
    case "wall": return (
      <>
        {material}
        <FoldPart title="Верх і оздоба">
          <PickField label="Оздоба" value={node.trim ?? "none"} options={listOptions(TRIM_NAMES)} onChange={(trim) => patch(node, { trim: trim === "none" ? undefined : trim })} />
          <PickField label="Верх" value={node.top ?? "flat"} options={listOptions(TOP_NAMES)} onChange={(top) => patch(node, { top: top === "flat" ? undefined : top })} />
          <FeetField label="Фронтон над стіною" min={0} max={20_000} value={node.gable ?? 0} onCommit={(gable) => patch(node, { gable: gable < SMALLEST_MM ? undefined : gable })} />
        </FoldPart>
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
    case "water": return (
      <>
        <PickField label="Вид" value={node.style} options={listOptions(WATER_NAMES)} onChange={(style) => patch(node, { style })} />
        {node.style === "river" ? <div className="grid"><PanelButton onClick={() => editor.startRedigging(node)}>Перекопати русло</PanelButton></div> : null}
      </>
    );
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
        {isPropDyed(node.model) ? <ColorField label="Колір" emptyLabel="Свій" value={node.tint ?? null} colors={PROP_COLORS} onChange={(tint) => patch(node, { tint: tint ?? undefined })} /> : null}
        <LeverFields node={node} />
      </>
    );
    case "asset": return (
      <>
        <SwitchField label="Крізь модель можна пройти" isChecked={!!node.isPassable} onChange={(isPassable) => patch(node, { isPassable: isPassable || undefined })} />
        <p className="text-sm text-slate-400">{node.isPassable ? "Перепони немає: крізь модель ходять, бачать і чаклують, але стати на неї не можна." : "Зараз модель — суцільна коробка за її розмірами: на схил не зійти, під аркою не пройти. З перемикачем перепони немає: крізь модель ходять, бачать і чаклують, але стати на неї не можна."}</p>
        <NodeModelUpdate node={node} />
      </>
    );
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
    </PanelPart>
  );
}

export function SharedWallLook({ nodes }: { nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const walls = nodes.filter((node) => node.kind === "wall");
  if (walls.length < nodes.length) return null;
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
      <div role="group" aria-label="Отвори стіни" className="flex flex-wrap gap-1">
        {wall.openings.map((entry, index) => <PanelButton key={entry.id} tone={entry.id === openingId ? "main" : undefined} onClick={() => editor.select([wall.id], entry.id === openingId ? null : entry.id)}>{`${nameOpenings(entry)[entry.kind]} ${index + 1}`}</PanelButton>)}
      </div>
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
          {opening.kind === "door" ? <DoorLeafFields wall={wall} opening={opening} onChange={change} /> : null}
          {opening.kind === "window" ? <SwitchField label="Штора" isChecked={!!opening.hasCurtain} onChange={(hasCurtain) => change({ hasCurtain: hasCurtain || undefined, ...(!hasCurtain && { isCurtained: undefined }) })} /> : null}
          {opening.kind === "window" && opening.hasCurtain ? <SwitchField label="Запнута від початку" isChecked={!!opening.isCurtained} onChange={(isCurtained) => change({ isCurtained: isCurtained || undefined })} /> : null}
          <div className="grid"><PanelButton icon={Trash2} tone="danger" onClick={remove}>Прибрати отвір</PanelButton></div>
        </>
      ) : null}
    </PanelPart>
  );
}

const AUTO = "auto";
const LEAF_NAMES = { [AUTO]: "Як зручніше", 1: "Одна", 2: "Дві" };
const HINGE_NAMES = { [AUTO]: "Як зручніше", left: "Ліворуч від вас", right: "Праворуч від вас" };
const BACK_HINGE_NAMES = { ...HINGE_NAMES, left: HINGE_NAMES.right, right: HINGE_NAMES.left };
const SWING_NAMES = { [AUTO]: "Як зручніше", out: "Назовні", in: "Всередину" };

/// shortcut: погляд звіряємо 4 рази на секунду; подія від камери — коли її чекатиме ще хтось.
const watchView = (onChange: () => void) => {
  const timer = setInterval(onChange, 250);
  return () => clearInterval(timer);
};

function DoorLeafFields({ wall, opening, onChange }: { wall: WallNode; opening: WallOpening; onChange: (patch: Partial<WallOpening>) => void }) {
  const { eye } = useEditor();
  const nodes = useEditorState((state) => state.document.nodes);
  const isFromBack = useSyncExternalStore(watchView, () => eye.isSeenFromBack(wall));
  const blocker = findDoorBlocker(wall, opening, nodes);
  return (
    <>
      <PickField label="Стулки" value={`${opening.leaves ?? AUTO}`} options={listOptions<string>(LEAF_NAMES)} onChange={(leaves) => onChange({ leaves: leaves === "1" ? 1 : leaves === "2" ? 2 : undefined })} />
      {opening.leaves === 2 ? null : <PickField label="Петлі" value={opening.hinge ?? AUTO} options={listOptions(isFromBack ? BACK_HINGE_NAMES : HINGE_NAMES)} onChange={(hinge) => onChange({ hinge: hinge === AUTO ? undefined : hinge })} />}
      <PickField label="Відчиняються" value={opening.swing ?? AUTO} options={listOptions(SWING_NAMES)} onChange={(swing) => onChange({ swing: swing === AUTO ? undefined : swing })} />
      <p role="status" className="text-sm text-gold-200 empty:hidden">{blocker && (blocker.id === wall.id ? "Відчиненій стулці бракує місця на цій стіні." : `Відчинена стулка впреться: ${nameNode(blocker)}.`)}</p>
    </>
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
