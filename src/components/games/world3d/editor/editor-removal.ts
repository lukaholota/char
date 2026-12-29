import { listBareChimneys } from "@/rules/world3d/edit/chimney";
import { listAllDependents, listBareRoofs, listDependents, listLevelNodes, moveToSupport, type Dependents } from "@/rules/world3d/edit/dependents";
import { addOwnLights } from "@/rules/world3d/edit/lights";
import { listOwnSource } from "@/rules/world3d/edit/river-source";
import type { WorldLevel, WorldNode } from "@/rules/world3d/nodes";
import { countThings, nameNodes } from "./editor-names";
import { findHookMate } from "./tools/mount";
import type { WorldEditor } from "./world-editor";

/// `hungIds` стояли на поверсі, який прибирають, але не на його підлозі: ліхтарі, полиці, вивіски.
export type Removal = { name: string; ids: readonly string[]; hungIds: readonly string[]; losesRoof?: boolean; levelId?: string };

const FURNISHING = new Set<WorldNode["kind"]>(["prop", "asset", "light", "stairs", "ladder"]);

export function removeNodes(editor: WorldEditor, nodes: readonly WorldNode[]) {
  if (!nodes.length) return;
  const mate = nodes.length === 1 ? findHookMate(editor, nodes[0]) : null;
  startRemoval(editor, { name: nameNodes(nodes), ids: [...nodes, ...(mate ? [mate] : [])].map(({ id }) => id), hungIds: [] });
}

export function removeLevel(editor: WorldEditor, level: WorldLevel) {
  const nodes = listLevelNodes(editor.document, level);
  const things = nodes.filter(({ kind }) => FURNISHING.has(kind));
  const lights = new Set(addOwnLights(nodes, things.filter(({ kind }) => kind === "prop")).flatMap(({ id, kind }) => (kind === "light" ? [id] : [])));
  startRemoval(editor, {
    name: `«${level.name}»`, levelId: level.id,
    ids: nodes.flatMap(({ id, kind }) => (FURNISHING.has(kind) ? [] : [id])),
    hungIds: things.flatMap(({ id }) => (lights.has(id) ? [] : [id])),
  });
}

function startRemoval(editor: WorldEditor, asked: Removal) {
  const roofs = listBareRoofs(editor.document.nodes, asked.ids);
  const own = [...asked.ids, ...[...roofs, ...listOwnSource(editor.document.nodes, asked.ids)].map(({ id }) => id)];
  const ids = [...new Set([...own, ...listBareChimneys(editor.document.nodes, own).map(({ id }) => id)])];
  const removal = { ...asked, ids, hungIds: asked.hungIds.filter((id) => !ids.includes(id)), losesRoof: roofs.length > 0 };
  const found = findRemovalDependents(editor, removal);
  if (roofs.length || listAllDependents(found).length || found.creatures.length) editor.store.setState({ removal });
  else commitRemoval(editor, removal, {});
}

export function findRemovalDependents(editor: WorldEditor, { ids, hungIds }: Removal): Dependents {
  const { session, document } = editor;
  const actors = session.sync.snapshot.actors.map(({ key, at }) => ({ name: session.crew.find(key)?.person.name ?? "Учасник", at }));
  return listDependents(document, ids, actors, editor.findNodes(hungIds));
}

export function finishRemoval(editor: WorldEditor, removal: Removal, choice: "move" | "together") {
  editor.store.setState({ removal: null });
  const found = findRemovalDependents(editor, removal);
  if (choice === "together") return void commitRemoval(editor, removal, { remove: listAllDependents(found).map(({ id }) => id) });
  const { put, left } = moveToSupport(editor.document, removal.ids, found);
  if (commitRemoval(editor, removal, { put }) && left.length) editor.notify(`Лишилось на місці, бо внизу порожньо: ${countThings(left.length)}. Їх вибрано.`);
  if (left.length) editor.select(left.map(({ id }) => id));
}

function commitRemoval(editor: WorldEditor, { name, ids, levelId }: Removal, { put, remove = [] }: { put?: readonly WorldNode[]; remove?: readonly string[] }) {
  const { settings } = editor.document;
  return editor.commit(`Видалення: ${name}`, { put, remove: [...ids, ...remove], ...(levelId && { settings: { ...settings, levels: settings.levels.filter(({ id }) => id !== levelId) } }) });
}
