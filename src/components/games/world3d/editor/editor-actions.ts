import { askToConfirm } from "@/components/ui/confirm-dialog";
import type { WorldNode } from "@/rules/world3d/nodes";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { listDependents, dropToSurface } from "@/rules/world3d/edit/dependents";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { addOwnLights } from "@/rules/world3d/edit/lights";
import { findPivot } from "@/rules/world3d/edit/node-box";
import { removeOpening } from "@/rules/world3d/edit/openings";
import { listPresets, packNodes, unpackNodes, type ReadNodes } from "@/rules/world3d/edit/presets";
import { refitStairs } from "@/rules/world3d/edit/stairs";
import { alignNodes, duplicateNodes, groupNodes, moveNodes, nameNextGroup, spreadNodes, turnNodes, type AlignPlace } from "@/rules/world3d/edit/transform";
import { HALL } from "@/rules/world3d/edit/furnish-hall";
import { HOMESTEAD } from "@/rules/world3d/edit/homestead";
import { VIGNETTES, type VignetteId } from "@/rules/world3d/edit/vignette-sets";
import { countThings, nameNode } from "./editor-names";
import { findHookMate } from "./tools/mount";
import type { WorldEditor } from "./world-editor";

const buildClipboardKey = (editor: WorldEditor) => `world3d:clipboard:${editor.session.context.readView().myUserId}`;

const listFree = (editor: WorldEditor) => editor.listSelected().filter((node) => !node.isLocked && node.kind !== "terrain");
const listWhole = (editor: WorldEditor, chosen = editor.listSelected()) => addOwnLights(editor.document.nodes, chosen.filter(({ kind }) => kind !== "terrain"));
/// Вибір знімається, щойно беруть «Заготовки», тож беремо те, що було вибране перед тим.
export const listForPrefab = (editor: WorldEditor) => listWhole(editor, editor.findNodes(editor.state.selection.length ? editor.state.selection : editor.state.left));
const describe = (nodes: readonly WorldNode[]) => (nodes.length === 1 ? `«${nameNode(nodes[0])}»` : countThings(nodes.length));

/// Перекриття, яке підняли, веде за собою сходи до себе.
export function moveWithStairs(editor: WorldEditor, nodes: readonly WorldNode[], shift: Vec3Mm): NodeEdits {
  const moved = moveNodes(nodes, shift);
  const own = new Set(nodes.map(({ id }) => id));
  const rest = editor.document.nodes.filter(({ id }) => !own.has(id));
  const stairs = shift[1] === 0 ? [] : nodes.flatMap((node, index) => { const after = moved[index]; return node.kind === "slab" && after.kind === "slab" ? refitStairs(rest, node, after) : []; });
  return { put: [...moved, ...stairs.filter((node, index) => !node.isLocked && stairs.findIndex(({ id }) => id === node.id) === index)] };
}

export function changeNodes(editor: WorldEditor, label: string, nodes: readonly WorldNode[], change: (node: WorldNode) => WorldNode) {
  return editor.commit(label, { put: nodes.map(change) });
}

export async function removeNodes(editor: WorldEditor, nodes: readonly WorldNode[]) {
  if (!nodes.length) return;
  const mate = nodes.length === 1 ? findHookMate(editor, nodes[0]) : null;
  const ids = [...nodes, ...(mate ? [mate] : [])].map(({ id }) => id);
  const actors = editor.session.sync.snapshot.actors.map(({ key, at }) => ({ name: editor.session.crew.find(key)?.person.name ?? "Учасник", at }));
  const { nodes: resting, creatures } = listDependents(editor.document, ids, actors);
  if (resting.length || creatures.length) {
    const parts = [resting.length ? `${countThings(resting.length)}: ${resting.slice(0, 4).map(nameNode).join(", ")}${resting.length > 4 ? "…" : ""}` : "", creatures.length ? `істоти: ${creatures.join(", ")}` : ""];
    const isSure = await askToConfirm({ title: `Видалити ${describe(nodes)}?`, description: `Без опори лишаться ${parts.filter(Boolean).join("; ")}. Самі вони не зникнуть.`, confirmLabel: "Видалити", isDestructive: true });
    if (!isSure) return;
  }
  editor.commit(`Видалення: ${describe(nodes)}`, { remove: ids });
}

export async function removeSelected(editor: WorldEditor) {
  const { openingId } = editor.state;
  const [node] = editor.listSelected();
  if (node?.kind === "wall" && openingId) return void editor.commit("Видалення отвору", { put: [removeOpening(node, openingId)] });
  await removeNodes(editor, editor.listSelected());
}

export function moveSelected(editor: WorldEditor, shift: Vec3Mm) {
  editor.commit("Переміщення", moveWithStairs(editor, listFree(editor), shift));
}

export function turnSelected(editor: WorldEditor, direction: number, degrees = editor.state.yawStep) {
  const nodes = listFree(editor);
  if (nodes.length) editor.commit("Поворот", { put: turnNodes(nodes, nodes.length === 1 ? nodes[0].at : findPivot(nodes), degrees * direction) });
}

export function dropSelected(editor: WorldEditor) {
  const nodes = listFree(editor);
  /// Світло свічника лягло б на стіл поруч із ним, тож опускаємо лише сам предмет.
  const carried = new Set(addOwnLights(nodes, nodes.filter(({ kind }) => kind === "prop")).flatMap(({ id, kind }) => (kind === "light" ? [id] : [])));
  if (!editor.commit("На поверхню", { put: dropToSurface(editor.document, nodes.filter(({ id }) => !carried.has(id))) })) editor.notify("Вибране вже стоїть на поверхні.");
}

export const alignSelected = (editor: WorldEditor, axis: 0 | 1 | 2, place: AlignPlace) => editor.commit("Вирівнювання", { put: alignNodes(listFree(editor), axis, place) });
export const spreadSelected = (editor: WorldEditor, axis: 0 | 2) => editor.commit("Рівні проміжки", { put: spreadNodes(listFree(editor), axis) });

export function duplicateSelected(editor: WorldEditor) {
  const nodes = listWhole(editor);
  if (!nodes.length) return;
  const step = Math.max(toMm(5), toMm(editor.state.stepFeet));
  const copies = duplicateNodes(nodes, [step, 0, step], editor.makeId, nameFreeGroup(editor)).map(unlock);
  if (editor.commit(`Копія: ${describe(nodes)}`, { put: copies })) editor.select(copies.map(({ id }) => id));
}

export function copySelected(editor: WorldEditor) {
  const nodes = listWhole(editor).map(unlock);
  if (!nodes.length) return;
  try {
    localStorage.setItem(buildClipboardKey(editor), packNodes(nodes));
    editor.notify(`Скопійовано ${describe(nodes)}. Вставити можна і в іншій сцені.`);
  } catch {
    editor.notify("Браузер не дав зберегти копію. Скористайтеся «Дублювати».", true);
  }
}

export function pasteCopied(editor: WorldEditor) {
  let copied: ReadNodes = { nodes: [], broken: [] };
  try {
    copied = unpackNodes(localStorage.getItem(buildClipboardKey(editor)));
  } catch {
    /// Сховище закрите — отже, і копіювати було нікуди.
  }
  const { nodes, broken } = copied;
  if (broken.length) return editor.notify(`Не вставлено: «${broken[0]}» у скопійованому має розмір або отвори поза межами. Виправте оригінал і скопіюйте ще раз.`, true);
  if (!nodes.length) return editor.notify("Ще нічого не скопійовано: виберіть обʼєкт і натисніть «Копіювати».");
  startStamp(editor, nodes, describe(nodes));
}

export function startStamp(editor: WorldEditor, nodes: readonly WorldNode[], name: string) {
  editor.setOptions("stamp", { nodes: nodes.map(unlock), name, vignette: null });
  editor.chooseTool("stamp");
}

const SPECIAL_SETS = { [HOMESTEAD]: "Хата з двором", [HALL]: "Наповнити залу" };

export function startVignette(editor: WorldEditor, vignette: VignetteId | keyof typeof SPECIAL_SETS) {
  editor.setOptions("stamp", { nodes: [], name: `«${vignette === HOMESTEAD || vignette === HALL ? SPECIAL_SETS[vignette] : VIGNETTES[vignette].name}»`, vignette, seed: editor.document.nodes.length });
  editor.chooseTool("stamp");
}

export const startPreset = (editor: WorldEditor, group: string) => startStamp(editor, editor.document.nodes.filter((node) => node.group === group), `«${group}»`);

export function groupSelected(editor: WorldEditor, wanted: string): boolean {
  const taken = new Set(listPresets(editor.document.nodes).map(({ group }) => group));
  const name = wanted.trim().slice(0, 80) || "Заготовка";
  return editor.commit("Група", { put: groupNodes(editor.listSelected(), taken.has(name) ? nameNextGroup(name, taken) : name) });
}

export const ungroupSelected = (editor: WorldEditor) => editor.commit("Без групи", { put: groupNodes(editor.listSelected(), null) });
export const renameGroup = (editor: WorldEditor, group: string, name: string) => editor.commit("Назва групи", { put: groupNodes(editor.document.nodes.filter((node) => node.group === group), name.trim() || null) });

export function nameFreeGroup(editor: WorldEditor): (group: string) => string {
  const taken = new Set(listPresets(editor.document.nodes).map(({ group }) => group));
  return (group) => {
    const name = taken.has(group) ? nameNextGroup(group, taken) : group;
    taken.add(name);
    return name;
  };
}

function unlock(node: WorldNode): WorldNode {
  const { isLocked: _, ...rest } = node;
  return rest as WorldNode;
}
