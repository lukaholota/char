import type { NodeEdits } from "@/rules/world3d/edit/document";
import { layHillStairs } from "@/rules/world3d/edit/hill-stairs";
import { findFlatDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { PathDraft } from "./path-draft";

/// Проведений рукою хід запамʼятовується точками не частіше, ніж раз на стільки.
const STROKE_STEP_MM = 2000;

/// Сходи по горі: провели лінію від підніжжя вгору — і по ній лягають камʼяні марші.
export class HillStairsTool implements EditorTool {
  readonly hint = "Проведіть по горі знизу вгору. Або натискайте точки й завершіть Enter.";
  private readonly path: PathDraft;
  private spot: ScreenSpot | null = null;
  private trouble: string | null = null;
  private isStroke = false;

  constructor(private readonly editor: WorldEditor) {
    this.path = new PathDraft(editor);
  }

  get isDrawing() { return this.path.points.length > 0; }

  hover = (spot: ScreenSpot | null, grip: Grip) => {
    this.spot = spot;
    this.path.follow(spot, grip);
    this.preview(this.path.listWithAim());
  };

  tap = (spot: ScreenSpot, grip: Grip) => {
    const outcome = this.path.tap(spot, grip);
    if (outcome === "done" || outcome === "closed") this.finish();
    else this.preview(this.path.points);
  };

  dragStart = (spot: ScreenSpot, grip: Grip) => {
    if (this.path.points.length) return true;
    this.path.follow(spot, grip);
    if (!this.path.aim) return false;
    this.path.add(this.path.aim.point);
    this.isStroke = true;
    return true;
  };

  dragMove = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    const { aim, last } = this.path;
    if (this.isStroke && aim && last && findFlatDistanceMm(last, aim.point) >= STROKE_STEP_MM) this.path.add(aim.point);
  };

  dragEnd = (spot: ScreenSpot, grip: Grip) => {
    this.path.follow(spot, grip);
    const points = this.path.listWithAim();
    if (points.length > this.path.points.length) this.path.add(points[points.length - 1]);
    if (this.isStroke) this.finish();
    this.isStroke = false;
  };

  press = (event: KeyboardEvent) => event.code === "Backspace" && this.path.back();

  finish = () => {
    if (this.path.points.length < 2) return;
    const laid = this.lay(this.path.points);
    if ("trouble" in laid) {
      /// Проведене рукою не лишається чернеткою: його простіше провести наново.
      if (this.isStroke) this.cancel();
      return this.editor.notify(`${laid.trouble.short}. ${laid.trouble.advice}`, true);
    }
    this.cancel();
    this.editor.commit("Сходи по схилу", laid.edits);
  };

  cancel = () => {
    this.isStroke = false;
    this.trouble = null;
    this.path.aim = null;
    this.editor.showGesture(null);
    return this.path.clear();
  };

  refresh = () => this.preview(this.path.listWithAim());

  draw = (ink: EditorInk) => {
    this.path.draw(ink, false);
    if (this.spot && this.trouble) ink.label({ x: this.spot.x, y: this.spot.y - 58 }, this.trouble, INK.bad);
  };

  private lay(points: readonly Vec3Mm[]) {
    const { width, material, hasRail } = this.editor.state.options.stairs;
    return layHillStairs(this.editor.document.nodes, { points, width, material, hasRail }, this.editor.makeId);
  }

  private preview(points: readonly Vec3Mm[]) {
    const laid = points.length > 1 ? this.lay(points) : null;
    let edits: NodeEdits | null = null;
    if (laid && "edits" in laid) edits = laid.edits;
    this.trouble = laid && "trouble" in laid ? laid.trouble.short : null;
    this.editor.showGesture(edits);
    this.editor.wake();
  }
}
