import { fitRoofShape } from "@/rules/world3d/edit/roofs";
import { findPaint, type TerrainNode, type WorldMaterial, type WorldNode } from "@/rules/world3d/nodes";
import { isSpiral } from "@/rules/world3d/spiral";
import type { Vec3Mm } from "@/rules/world3d/units";
import { changeNodes, startStamp } from "./editor-actions";
import type { NodePick } from "./editor-eye";
import { formatExactFeet, MATERIAL_NAMES, nameNode } from "./editor-names";
import type { ToolId, ToolOptions } from "./editor-store";
import type { WorldEditor } from "./world-editor";

export type Patch<Node> = { [Field in keyof Node]?: Node[Field] | undefined };

/// Необовʼязкове поле без значення з вузла зникає: сервер розрізняє «немає» й undefined.
export function patchNode<Node extends WorldNode>(node: Node, patch: Patch<Node>): Node {
  return Object.fromEntries(Object.entries({ ...node, ...patch }).filter(([, value]) => value !== undefined)) as unknown as Node;
}

export function withMaterial(node: WorldNode, material: WorldMaterial): WorldNode {
  if (node.kind === "roof") return { ...node, material, shape: fitRoofShape(node.shape, material) };
  return "material" in node ? { ...node, material } : node;
}

/// Вигляд без місця, розміру й отворів. Між різними видами спільний лише матеріал.
export function dressLike(node: WorldNode, sample: WorldNode): WorldNode {
  if (node.kind === "wall" && sample.kind === "wall") return patchNode(node, { material: sample.material, trim: sample.trim, top: sample.top });
  if (node.kind === "stairs" && sample.kind === "stairs") return patchNode(node, { material: sample.material, rail: sample.rail, isSolid: sample.isSolid });
  if (node.kind === "roof" && sample.kind === "roof") return patchNode(node, { material: sample.material, shape: sample.shape });
  if (node.kind === "block" && sample.kind === "block") return patchNode(node, { material: sample.material, shape: sample.shape });
  if (node.kind === "prop" && sample.kind === "prop") return patchNode(node, { model: sample.model, tint: sample.tint });
  if (node.kind === "light" && sample.kind === "light") return patchNode(node, { style: sample.style, color: sample.color, power: sample.power, reach: sample.reach });
  if (node.kind === "bridge" && sample.kind === "bridge") return patchNode(node, { style: sample.style });
  if (node.kind === "water" && sample.kind === "water") return patchNode(node, { style: sample.style });
  return "material" in sample ? withMaterial(node, sample.material) : node;
}

/// Є вибране — воно стає таким самим; немає — зразок переходить в інструмент, яким таке будують.
export function takeLook(editor: WorldEditor, { id, point }: NodePick) {
  const sample = editor.findNode(id);
  if (!sample) return;
  const chosen = editor.listSelected();
  if (chosen.length) return dressSelected(editor, chosen, sample);
  editor.notify(`Взято: ${loadTool(editor, sample, point)}.`);
}

function dressSelected(editor: WorldEditor, chosen: readonly WorldNode[], sample: WorldNode) {
  const { notice } = editor.state;
  if (changeNodes(editor, `Як «${nameNode(sample)}»`, chosen, (node) => dressLike(node, sample)) || editor.state.notice !== notice) return;
  editor.notify(`«${nameNode(sample)}» не має чого передати вибраному: вигляд уже такий самий або це зовсім різні речі.`);
}

/// Повертає назву взятого.
function loadTool(editor: WorldEditor, sample: WorldNode, point: Vec3Mm): string {
  const { tool } = editor.state;
  if (tool === "terrain") {
    editor.setOptions("terrain", { mode: "flatten", level: point[1] });
    return `висоту ${formatExactFeet(point[1])}`;
  }
  if ("material" in sample && loadMaterial(editor, sample)) return MATERIAL_NAMES[sample.material].toLocaleLowerCase("uk");
  const load = <Id extends ToolId>(id: Id, options: Partial<ToolOptions[Id]>) => {
    editor.setOptions(id, options);
    if (tool !== id && !(id === "wall" && tool === "room")) editor.chooseTool(id);
  };
  switch (sample.kind) {
    case "terrain": {
      const paint = findCover(sample, point);
      load("paint", { paint });
      return MATERIAL_NAMES[paint].toLocaleLowerCase("uk");
    }
    case "wall": load("wall", { height: sample.size[1], thickness: sample.size[2], material: sample.material, trim: sample.trim ?? "none", top: sample.top ?? "flat" }); break;
    case "slab": load("slab", { mode: sample.isRound ? "round" : "slab", material: sample.material, thickness: sample.size[1] }); break;
    case "hatch": load("slab", { material: sample.material }); break;
    case "stairs": load("stairs", { kind: "stairs", width: isSpiral(sample) ? Math.round(sample.size[0] / 2) : sample.size[0], turn: sample.turn, material: sample.material, hasRail: !!sample.rail }); break;
    case "ladder": load("stairs", { kind: "ladder", width: sample.size[0], material: sample.material }); break;
    case "roof":
      editor.setOptions("building", { roof: sample.shape, isRoofPicked: true, roofMaterial: sample.material, rise: sample.size[1] });
      if (tool !== "building" && tool !== "roof") editor.chooseTool("roof");
      break;
    case "bridge": load("bridge", { style: sample.style, width: sample.size[0], rise: sample.rise }); break;
    case "block": load("block", { shape: sample.shape, material: sample.material, height: sample.size[1] }); break;
    case "water": load("water", { style: sample.style, depth: sample.size[1] }); break;
    case "cut": load("cut", { depth: sample.size[1] }); break;
    case "zone": load("zone", { use: sample.use, height: sample.size[1], name: sample.name ?? "", scene: sample.target && "scene" in sample.target ? sample.target.scene : null }); break;
    case "prop": load("prop", { model: sample.model as ToolOptions["prop"]["model"], scale: sample.scale, tint: sample.tint ?? null }); break;
    case "light": load("light", { style: sample.style, color: sample.color, power: sample.power, reach: sample.reach }); break;
    case "asset": startStamp(editor, [sample], `«${nameNode(sample)}»`);
  }
  return `«${nameNode(sample)}»`;
}

/// Інструмент у руках уже будує своє: з речі іншого виду йому потрібен лише матеріал.
function loadMaterial(editor: WorldEditor, { kind, material }: Extract<WorldNode, { material: WorldMaterial }>): boolean {
  const { tool, options } = editor.state;
  const own = tool !== "stairs" ? tool : options.stairs.kind === "ladder" ? "ladder" : "stairs";
  if (tool === "wall" || tool === "slab" || tool === "stairs" || tool === "block") {
    if (own === kind) return false;
    editor.setOptions(tool, { material });
    return true;
  }
  if ((tool !== "room" && tool !== "building") || kind !== "slab") return false;
  editor.setOptions(tool, { floor: material });
  return true;
}

function findCover(tile: TerrainNode, [x, , z]: Vec3Mm) {
  const clamp = (value: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(value / tile.cell)));
  return findPaint(tile.paint[clamp(z - tile.at[2], tile.rows) * tile.columns + clamp(x - tile.at[0], tile.columns)]);
}
