import { buildBridge } from "@/rules/world3d/edit/bridge";
import { findCaveWallBase } from "@/rules/world3d/edit/cave";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { buildArc, toFlat } from "@/rules/world3d/edit/outline";
import { buildWallChain, layWallsOnGround } from "@/rules/world3d/edit/walls";
import { roundVec, toRadians, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import type { EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { findAim, findMarks, findScreenCenter, isOnBuilt, isTerrain } from "./aim";
import { PathDraft } from "./path-draft";

const HINTS = {
  wall: "Протягніть стіну або натискайте кути. Enter — готово, Backspace — прибрати останній кут.",
  bridge: "Натисніть один берег, потім другий — або протягніть між ними.",
};
const SHORT_WALL = "Стіна закоротка: відведіть другу точку далі.";

/// Стіни ланцюгом і міст від берега до берега.
export class LineTool implements EditorTool {
  readonly hint: string;
  private readonly path: PathDraft;
  private isDragging = false;

  constructor(private readonly editor: WorldEditor, private readonly id: "wall" | "bridge") {
    this.hint = HINTS[id];
    this.path = new PathDraft(editor);
  }

  hover = (spot: ScreenSpot | null, grip: Grip) => {
    this.aim(spot, grip);
    this.editor.showGesture(this.build(this.path.listWithAim(), false));
  };

  tap = (spot: ScreenSpot, grip: Grip) => {
    if (this.id === "bridge") {
      this.aim(spot, grip);
      if (this.path.aim) this.path.add(this.path.aim.point);
      if (this.path.points.length > 1) this.finish();
      return;
    }
    const outcome = this.path.tap(spot, grip);
    if (outcome === "closed") this.place(true);
    else if (outcome === "done") this.finish();
    else this.editor.showGesture(this.build(this.path.points, false));
  };

  /// Протягнуте від точки до точки — готова ділянка; у початому ланцюгу — лише наступна точка.
  dragStart = (spot: ScreenSpot, grip: Grip) => {
    if (!this.path.points.length) {
      this.aim(spot, grip);
      if (!this.path.aim) return false;
      this.path.add(this.path.aim.point);
      this.isDragging = true;
    }
    return true;
  };

  dragMove = this.hover;

  dragEnd = (spot: ScreenSpot, grip: Grip) => {
    this.aim(spot, grip);
    const points = this.path.listWithAim();
    if (points.length > this.path.points.length) this.path.add(points[points.length - 1]);
    if (this.isDragging || this.id === "bridge") this.finish();
    this.isDragging = false;
  };

  press = (event: KeyboardEvent) => event.code === "Backspace" && this.path.back();

  /// Те саме, але числами: від останньої точки на відстань і в напрямку.
  addByNumbers(lengthMm: number, degrees: number) {
    const from = this.path.last ?? findScreenCenter(this.editor);
    if (!this.path.last) this.path.add(from);
    const angle = toRadians(degrees);
    this.path.add(roundVec([from[0] + Math.cos(angle) * lengthMm, from[1], from[2] - Math.sin(angle) * lengthMm]));
    if (this.id === "bridge") this.finish();
    else this.editor.showGesture(this.build(this.path.points, false));
  }

  get isDrawing() { return this.path.points.length > 0; }

  finish = () => this.place(false);
  cancel = () => {
    this.isDragging = false;
    this.path.aim = null;
    this.editor.showGesture(null);
    return this.path.clear();
  };
  refresh = () => this.editor.showGesture(this.build(this.path.listWithAim(), false));
  draw = (ink: EditorInk) => this.path.draw(ink, false);

  private place(isClosed: boolean) {
    const { editor, path } = this;
    if (path.points.length < 2) return;
    const problem = this.id === "wall" ? path.findProblem(isClosed) : null;
    if (problem) return editor.notify(problem.text, true);
    const edits = this.build(path.points, isClosed);
    this.cancel();
    if (!edits || !editor.commit(this.id === "wall" ? "Стіни" : "Міст", edits)) return editor.notify(this.id === "wall" ? SHORT_WALL : "Береги надто близько для моста.", true);
  }

  private build(points: readonly Vec3Mm[], isClosed: boolean): NodeEdits | null {
    if (points.length < 2) return null;
    const { options, workLevel } = this.editor.state;
    if (this.id === "bridge") {
      const bridge = buildBridge({ from: points[0], to: points[points.length - 1], ...options.bridge }, this.editor.makeId("bridge"));
      return bridge && { put: [bridge] };
    }
    const { bulge, ...style } = options.wall;
    const stops = [...points, ...(isClosed ? [points[0]] : [])].map(toFlat);
    const bent = stops.slice(1).reduce((line, to, index) => [...line, ...buildArc(stops[index], to, bulge).slice(1)], [stops[0]]);
    const marks = findMarks(this.editor, points[0]);
    const { nodes, settings } = this.editor.document;
    const isOnLand = workLevel === "auto" && !isOnBuilt(this.editor, points[0]);
    /// Під землею довкола зали — скеля, тож стіна тримається підлоги печери, а не лізе по породі.
    const base = isOnLand && settings.isUnderground ? findCaveWallBase(nodes, bent, points[0][1]) : points[0][1];
    const walls = buildWallChain(isClosed ? bent.slice(0, -1) : bent, isClosed, base, style, this.editor.makeId, marks);
    if (!walls.length) return null;
    return { put: isOnLand && !settings.isUnderground ? layWallsOnGround(nodes.filter(isTerrain), walls, this.editor.makeId) : walls };
  }

  /// Береги бувають різної висоти, тож другий кінець моста шукає свою поверхню.
  private aim(spot: ScreenSpot | null, grip: Grip) {
    const { path, editor } = this;
    if (this.id === "wall" || !spot) return path.follow(spot, grip);
    path.aim = findAim(editor, spot, { ...grip, isShift: false });
  }
}
