import { findOutlineProblem, toFlat, type FlatPoint } from "@/rules/world3d/edit/outline";
import type { Snapped } from "@/rules/world3d/edit/snap";
import { findFlatDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { formatExactFeet } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { drawAim, findAim } from "./aim";

const CLOSE_PIXELS = 18;
const SAME_MM = 60;

/// Ламана, яку ставлять точка за точкою: спільна для ланцюга стін і кімнати довільної форми.
export class PathDraft {
  points: Vec3Mm[] = [];
  aim: Snapped | null = null;

  constructor(private readonly editor: WorldEditor) {}

  get last() { return this.points.at(-1); }

  follow(spot: ScreenSpot | null, grip: Grip) {
    this.aim = spot && (this.isAtStart(spot) ? { kind: "anchor", point: this.points[0] } : findAim(this.editor, spot, grip, this.last));
  }

  /// done — контур замкнуто або повторно натиснуто останню точку.
  tap(spot: ScreenSpot, grip: Grip): "added" | "closed" | "done" | "missed" {
    this.follow(spot, grip);
    if (this.isAtStart(spot)) return "closed";
    if (!this.aim) return "missed";
    if (this.last && findFlatDistanceMm(this.last, this.aim.point) < SAME_MM) return "done";
    this.add(this.aim.point);
    return "added";
  }

  add(point: Vec3Mm) {
    this.points = [...this.points, point];
    this.report();
  }

  back(): boolean {
    if (!this.points.length) return false;
    this.points = this.points.slice(0, -1);
    this.report();
    return true;
  }

  clear(): boolean {
    const had = this.points.length > 0;
    this.points = [];
    this.report();
    return had;
  }

  /// Із ще не поставленою точкою під курсором.
  listWithAim(): Vec3Mm[] {
    return this.aim && this.last && findFlatDistanceMm(this.last, this.aim.point) >= SAME_MM ? [...this.points, this.aim.point] : this.points;
  }

  findProblem(isClosed: boolean) {
    return findOutlineProblem(this.points.map(toFlat), isClosed);
  }

  draw(ink: EditorInk, isClosed: boolean) {
    const shown = this.listWithAim();
    const { last, aim } = this;
    if (shown.length > 1) ink.line(shown, { isClosed: isClosed && shown.length > 2, color: findOutlineProblem(shown.map(toFlat) as FlatPoint[], false) ? INK.bad : INK.main });
    for (const [index, point] of this.points.entries()) {
      const spot = this.editor.eye.toScreen(point);
      if (spot) ink.handle(spot, "dot", index === 0 && this.points.length > 2, index === 0 ? INK.good : INK.main);
    }
    if (aim) drawAim(ink, this.editor, aim);
    if (last && aim && shown.length > this.points.length) labelAtHand(ink, this.editor, aim.point, formatExactFeet(findFlatDistanceMm(last, aim.point)));
  }

  private isAtStart(spot: ScreenSpot): boolean {
    const first = this.points.length > 2 ? this.editor.eye.toScreen(this.points[0]) : null;
    return !!first && Math.hypot(first.x - spot.x, first.y - spot.y) < CLOSE_PIXELS;
  }

  private report() {
    this.editor.store.setState({ canFinish: this.points.length > 1 });
    this.editor.wake();
  }
}

/// Розмір — над самим курсором чи пальцем: туди й дивляться, поки тягнуть.
export function labelAtHand(ink: EditorInk, editor: WorldEditor, point: Vec3Mm, text: string) {
  const spot = editor.eye.toScreen(point);
  if (spot) ink.label({ x: spot.x, y: spot.y - 34 }, text);
}

export const findMiddle = (from: Vec3Mm, to: Vec3Mm): Vec3Mm => [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
