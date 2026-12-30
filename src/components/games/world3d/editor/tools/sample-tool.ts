import { isLand } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import type { ScreenSpot } from "../../session/world-picker";
import type { NodePick } from "../editor-eye";
import { formatExactFeet, nameNode } from "../editor-names";
import type { EditorInk } from "../editor-ink";
import type { EditorTool } from "../editor-tool";
import { takeLook } from "../look";
import type { WorldEditor } from "../world-editor";

/// Піпетка — один дотик поверх інструмента в руках: після нього той самий інструмент повертається.
export class SampleTool implements EditorTool {
  private aimed: NodePick | null = null;

  constructor(private readonly editor: WorldEditor) {}

  get hint() {
    if (this.editor.state.tool === "terrain") return "Натисніть місце, до висоти якого вирівнювати землю. Escape — передумати.";
    return this.editor.state.selection.length ? "Натисніть те, на що має бути схоже вибране. Escape — передумати." : "Натисніть стіну, річ, світло чи землю, щоб узяти їхній вигляд. Escape — передумати.";
  }

  hover = (spot: ScreenSpot | null) => { this.aimed = spot && this.editor.eye.pick(spot, this.editor.shownNodes); };

  tap = (spot: ScreenSpot) => {
    this.hover(spot);
    const { aimed, editor } = this;
    if (!aimed) return editor.notify("Тут немає з чого взяти. Натисніть стіну, річ чи землю.", true);
    editor.returnTool();
    takeLook(editor, aimed);
  };

  cancel = () => {
    this.editor.returnTool();
    return true;
  };

  draw = (ink: EditorInk) => {
    const node = this.aimed && this.editor.findNode(this.aimed.id);
    if (!this.aimed || !node) return;
    const point: Vec3Mm = this.aimed.point;
    if (!isLand(node)) ink.box(findNodeBox(node));
    ink.label(point, this.editor.state.tool === "terrain" ? formatExactFeet(point[1]) : nameNode(node));
  };
}
