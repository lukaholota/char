import type { ToolId } from "../editor-store";
import type { EditorTool } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { AreaTool } from "./area-tool";
import { BrushTool } from "./brush-tool";
import { BuildingTool } from "./building-tool";
import { CaveTool } from "./cave-tool";
import { HillStairsTool } from "./hill-stairs-tool";
import { LineTool } from "./line-tool";
import { MeasureTool } from "./measure-tool";
import { PlaceTool } from "./place-tool";
import { SelectTool } from "./select-tool";

export function openTool(id: ToolId, editor: WorldEditor): EditorTool {
  switch (id) {
    case "select": return new SelectTool(editor);
    case "building":
    case "roof": return new BuildingTool(editor, id);
    case "measure": return new MeasureTool(editor);
    case "cave": return new CaveTool(editor);
    case "stairs": return editor.state.options.stairs.kind === "slope" ? new HillStairsTool(editor) : new PlaceTool(editor, id);
    case "wall":
    case "bridge": return new LineTool(editor, id);
    case "room":
    case "slab":
    case "water":
    case "cut":
    case "zone":
    case "block": return new AreaTool(editor, id);
    case "terrain":
    case "paint":
    case "plants": return new BrushTool(editor, id);
    default: return new PlaceTool(editor, id);
  }
}
