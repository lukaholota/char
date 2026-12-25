import { findActorBody } from "@/rules/world3d/actor-body";
import { findWorldPath, type PathFailure, type WorldPath } from "@/rules/world3d/path";
import { findFlatDistanceMm, findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { formatExactFeet } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { drawAim, findAim } from "./aim";
import { findMiddle } from "./path-draft";

const FAILURES: Record<PathFailure, string> = {
  blocked: "Сюди не дійти: шлях перекрито або прохід завузький для цього розміру.",
  out_of_range: "Це задалеко для одного маршруту. Перевірте його частинами.",
  invalid: "Тут немає поверхні, на якій можна стати.",
};

/// Лінійка й перевірка, чи пройде тут істота такого розміру.
export class MeasureTool implements EditorTool {
  private from: Vec3Mm | null = null;
  private to: Vec3Mm | null = null;
  private aim: Vec3Mm | null = null;
  private route: { path: WorldPath | null; text: string } | null = null;

  constructor(private readonly editor: WorldEditor) {}

  get hint() {
    if (!this.isRoute) return "Натисніть дві точки: побачите відстань і різницю висот.";
    return this.editor.state.isRehearsing ? "Ви бачите те, що побачать гравці. Натисніть початок і кінець шляху, щоб пройти сценою." : "Натисніть початок і кінець шляху для істоти вибраного розміру.";
  }

  hover = (spot: ScreenSpot | null, grip: Grip) => { this.aim = spot && this.findPoint(spot, grip); };

  tap = (spot: ScreenSpot, grip: Grip) => {
    const point = this.findPoint(spot, grip);
    if (!point) return;
    if (!this.from || this.to) [this.from, this.to, this.route] = [point, null, null];
    else this.to = point;
    this.report();
  };

  dragStart = () => false;

  cancel = () => {
    const had = this.from !== null;
    [this.from, this.to, this.route] = [null, null, null];
    this.editor.store.setState({ reading: null });
    return had;
  };

  refresh = () => { if (this.to) this.report(); };

  draw = (ink: EditorInk) => {
    const { from, aim, route } = this;
    const to = this.to ?? aim;
    if (aim && !this.to) drawAim(ink, this.editor, { point: aim, kind: "grid" });
    if (!from) return;
    for (const point of [from, this.to]) {
      const spot = point && this.editor.eye.toScreen(point);
      if (spot) ink.handle(spot, "dot", true, INK.good);
    }
    if (route?.path) ink.line(route.path.points.map(([x, y, z]): Vec3Mm => [x, y + 60, z]), { color: INK.good, width: 4 });
    if (this.isRoute) return this.drawFigure(ink, from);
    if (!to) return;
    ink.line([from, to], { color: INK.warm });
    if (Math.abs(to[1] - from[1]) > 100) ink.line([[to[0], from[1], to[2]], to], { color: INK.quiet, dash: [4, 4] });
    ink.label(findMiddle(from, to), formatExactFeet(findDistanceMm(from, to)));
  };

  private get isRoute() { return this.editor.state.options.measure.mode === "route"; }
  private get body() { return findActorBody(this.editor.state.options.measure.body); }

  /// Контур істоти на старті: на око видно, чи влізе вона у двері.
  private drawFigure(ink: EditorInk, at: Vec3Mm) {
    const { radius, height } = this.body;
    ink.ring(at, radius, () => at[1] + 30, { color: INK.good });
    ink.line([at, [at[0], at[1] + height, at[2]]], { color: INK.good });
    ink.label([at[0], at[1] + height + 200, at[2]], formatExactFeet(height));
  }

  private findPoint(spot: ScreenSpot, grip: Grip) {
    return this.isRoute ? this.editor.findPlace(spot) : (findAim(this.editor, spot, { ...grip, isShift: false })?.point ?? null);
  }

  private report() {
    const { from, to, editor } = this;
    if (from && to && this.isRoute) {
      const result = findWorldPath(editor.session.stage.space, { from, goal: to, body: this.body, mode: "walk" });
      this.route = result.ok ? { path: result.path, text: `Дійде: шлях ${formatExactFeet(result.path.lengthMm)}${result.path.costMm > result.path.lengthMm + 100 ? `, а руху витратить ${formatExactFeet(result.path.costMm)}` : ""}.` } : { path: null, text: FAILURES[result.reason] };
    }
    editor.store.setState({ reading: !from || !to ? null : this.isRoute ? this.route!.text : `${formatExactFeet(findDistanceMm(from, to))}: по землі ${formatExactFeet(findFlatDistanceMm(from, to))}, по висоті ${formatExactFeet(Math.abs(to[1] - from[1]))}` });
    editor.wake();
  }
}
