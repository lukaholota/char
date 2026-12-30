import { findActorBody } from "@/rules/world3d/actor-body";
import { findWorldPath, type PathFailure, type WorldPath } from "@/rules/world3d/path";
import { findFlatDistanceMm, findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { CrewActor } from "../../actors/actor-crew";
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
  invalid: "Тут немає поверхні, на якій можна стати: трава за межами землі мапи — лише тло.",
};

/// Лінійка й перевірка, чи пройде тут істота такого розміру.
export class MeasureTool implements EditorTool {
  private from: Vec3Mm | null = null;
  private to: Vec3Mm | null = null;
  private aim: Vec3Mm | null = null;
  private route: { path: WorldPath | null; text: string } | null = null;
  /// Фігура, яку майстер веде на репетиції; takeBack вертає її туди, де вона стоїть насправді.
  private stroll: { key: string; takeBack: () => void } | null = null;

  constructor(private readonly editor: WorldEditor) {}

  get hint() {
    if (!this.isRoute) return "Натисніть дві точки: побачите відстань і різницю висот.";
    if (!this.editor.state.isRehearsing) return "Натисніть початок і кінець шляху для істоти вибраного розміру.";
    return this.editor.session.crew.list().length
      ? "Ви бачите те, що побачать гравці. Натисніть, звідки вийти і куди: найближчий герой пройде цей шлях, а кожен наступний дотик поведе його далі."
      : "Ви бачите те, що побачать гравці. Натисніть початок і кінець шляху. Щоб пройтися, поставте героя на сцену.";
  }

  hover = (spot: ScreenSpot | null, grip: Grip) => { this.aim = spot && this.findPoint(spot, grip); };

  tap = (spot: ScreenSpot, grip: Grip) => {
    const point = this.findPoint(spot, grip);
    if (!point) return;
    if (this.stroll) [this.from, this.to] = [this.editor.session.crew.findStride(this.stroll.key)?.at ?? this.to, point];
    else if (!this.from || this.to) [this.from, this.to, this.route] = [point, null, null];
    else this.to = point;
    this.report();
    this.walkRoute();
  };

  dragStart = () => false;

  cancel = () => {
    const had = this.from !== null;
    this.stroll?.takeBack();
    this.stroll = null;
    [this.from, this.to, this.route] = [null, null, null];
    this.editor.store.setState({ reading: null });
    return had;
  };

  refresh = () => { if (this.to) this.report(); };

  draw = (ink: EditorInk) => {
    const { from, aim, route } = this;
    const to = this.to ?? aim;
    if (aim && (!this.to || this.stroll)) drawAim(ink, this.editor, { point: aim, kind: "grid" });
    if (!from) return;
    for (const point of [this.stroll ? null : from, this.to]) {
      const spot = point && this.editor.eye.toScreen(point);
      if (spot) ink.handle(spot, "dot", true, INK.good);
    }
    if (route?.path) ink.line(route.path.points.map(([x, y, z]): Vec3Mm => [x, y + 60, z]), { color: INK.good, width: 4 });
    if (this.isRoute) return this.stroll ? undefined : this.drawFigure(ink, from);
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
    if (!this.isRoute) return findAim(this.editor, spot, { ...grip, isShift: false })?.point ?? null;
    /// Гравець тицяє в те, що бачить, а не в робочий рівень редактора.
    return (this.editor.state.isRehearsing ? this.editor.eye.findSurface(spot) : null) ?? this.editor.findPlace(spot);
  }

  /// Хто вже гуляє, той і йде далі; вперше — найближчий до початку.
  private findWalker(): CrewActor | null {
    const { from, stroll, editor } = this;
    if (!editor.state.isRehearsing || !from) return null;
    if (stroll) return editor.session.crew.find(stroll.key);
    const [nearest] = editor.session.crew.list().sort((a, b) => findDistanceMm(a.view.at, from) - findDistanceMm(b.view.at, from));
    return nearest ?? null;
  }

  private walkRoute() {
    const walker = this.findWalker();
    const path = this.to && this.route?.path;
    if (!walker || !path || path.points.length < 2) return;
    this.stroll = { key: walker.key, takeBack: this.editor.session.crew.walkAhead(walker.key, path, "walk") };
  }

  private report() {
    const { from, to, editor } = this;
    if (from && to && this.isRoute) {
      const walker = this.findWalker();
      const { stage } = editor.session;
      /// Репетиція ходить як гра: двері дорогою відчиняються самі.
      const result = findWorldPath(editor.state.isRehearsing ? stage.walkSpace : stage.space, { from, goal: to, body: walker ? findActorBody(walker.view.size) : this.body, mode: "walk" });
      this.route = result.ok ? { path: result.path, text: `Дійде: шлях ${formatExactFeet(result.path.lengthMm)}${result.path.costMm > result.path.lengthMm + 100 ? `, а руху витратить ${formatExactFeet(result.path.costMm)}` : ""}.` } : { path: null, text: FAILURES[result.reason] };
    }
    editor.store.setState({ reading: !from || !to ? null : this.isRoute ? this.route!.text : `${formatExactFeet(findDistanceMm(from, to))}: по землі ${formatExactFeet(findFlatDistanceMm(from, to))}, по висоті ${formatExactFeet(Math.abs(to[1] - from[1]))}` });
    editor.wake();
  }
}
