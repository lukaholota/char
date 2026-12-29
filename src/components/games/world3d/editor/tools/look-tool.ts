import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import type { EditorInk } from "../editor-ink";
import type { EditorTool } from "../editor-tool";
import type { WorldEditor } from "../world-editor";

/// Один дотик ставить уявного глядача для режиму «Видимість»; у документ він не потрапляє.
export class LookTool implements EditorTool {
  readonly hint = "Натисніть місце, з якого дивиться істота. Escape — передумати.";
  private at: Vec3Mm | null = null;

  constructor(private readonly editor: WorldEditor) {}

  hover = (spot: ScreenSpot | null) => { this.at = spot && this.editor.findPlace(spot); };

  tap = (spot: ScreenSpot) => {
    this.hover(spot);
    const { at, editor } = this;
    if (!at) return editor.notify("Тут немає на чому стати. Натисніть підлогу або землю.", true);
    editor.store.setState({ lookout: { ...editor.state.lookout, at } });
    editor.returnTool();
  };

  cancel = () => {
    this.editor.returnTool();
    return true;
  };

  draw = (ink: EditorInk) => { if (this.at) drawLookout(ink, this.at, this.editor.state.lookout.size); };
}

export function drawLookout(ink: EditorInk, at: Vec3Mm, size: string) {
  const body = findActorBody(size);
  ink.ring(at, body.radius, () => at[1]);
  ink.line([at, findEyePoint(at, body)]);
  ink.label(findEyePoint(at, body), "Звідси дивиться");
}
