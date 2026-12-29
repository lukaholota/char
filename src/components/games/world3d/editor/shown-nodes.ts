import { isRoofThing } from "@/rules/world3d/edit/dependents";
import { addOwnLights } from "@/rules/world3d/edit/lights";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { EditorState, ToolId } from "./editor-store";
import type { WorldEditor } from "./world-editor";

const ROOFLESS: ReadonlySet<ToolId> = new Set(["prop", "light", "slab", "stairs", "zone"]);
/// Димар ставлять на дах, тож із ним у руці дах лишається.
export const isRoofShown = ({ roofs, tool, options }: Pick<EditorState, "roofs" | "tool" | "options">) =>
  roofs ?? (!ROOFLESS.has(tool) || (tool === "prop" && isRoofThing(options.prop.model)));

const isCaveCeiling = (node: WorldNode) => node.kind === "roof" && node.shape === "vault" && !node.group;

/// Склепіння печери закривало б згори все, що під ним прорізали. Дахи будівель лишаються.
export function leaveShown(editor: WorldEditor, nodes: readonly WorldNode[]): readonly WorldNode[] {
  const { state: { hidden, isolation }, document: { settings } } = editor;
  const isOpen = settings.isUnderground && editor.isWorking();
  const isRoofless = !isRoofShown(editor.state) && editor.isWorking();
  return hidden.size || isolation || isOpen || isRoofless
    ? nodes.filter((node) => !hidden.has(node.id) && !isolation?.outside.has(node.id) && !(isOpen && isCaveCeiling(node)) && !(isRoofless && node.kind === "roof"))
    : nodes;
}

export function showOnly(editor: WorldEditor, name: string, chosen: readonly WorldNode[]) {
  const { document: { nodes }, state: { hidden } } = editor;
  const inside = new Set(addOwnLights(nodes, chosen).map(({ id }) => id));
  editor.changeShown({
    isolation: { name, outside: new Set(nodes.flatMap(({ id }) => (inside.has(id) ? [] : [id]))) },
    hidden: new Set([...hidden].filter((id) => !inside.has(id))),
  });
  editor.focusOn(chosen);
}
