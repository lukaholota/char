import { CAVE_FLOOR, cutCave, LEAST_HALL_MM, type CaveCut, type CaveHall } from "@/rules/world3d/edit/cave";
import { CAVE_LIGHT_GROUP } from "@/rules/world3d/edit/cave-lights";
import { toFlat } from "@/rules/world3d/edit/outline";
import { COVER, listHollowTiles, readHollow } from "@/rules/world3d/hollow";
import type { WorldNode } from "@/rules/world3d/nodes";
import { snapDirection } from "@/rules/world3d/edit/snap";
import { findFlatDistanceMm, roundVec, toRadians, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { nameFreeGroup } from "../editor-actions";
import { formatExactFeet } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { drawAim, isTerrain, snapFlat } from "./aim";
import { findMiddle, PathDraft } from "./path-draft";

const HINTS = {
  hall: "Натисніть, щоб прорізати залу, або протягніть від краю до краю.",
  passage: "Протягніть хід або натискайте повороти один за одним; «Готово» прорізає. Enter теж прорізає, Backspace прибирає останню точку.",
};
const TAPPED_HALL = { rx: 6096, rz: 4572 };
const FILL = "rgba(196,181,253,0.14)";
const RIM_POINTS = 40;
const NO_ROOF = "Над печерою замало землі, тож вийшла відкрита западина. Підніміть тут гору пензлем «Рельєф» — стеля зʼявиться сама.";

/// Зали й ходи в скелі. Під час жесту видно лише обрис: сама земля міняється, коли жест завершено.
export class CaveTool implements EditorTool {
  private readonly path: PathDraft;
  private readonly startedMode: "hall" | "passage";
  private isDragging = false;
  /// Протягнутий хід, якого не вийшло прорізати: новий протяг починає інший, а не продовжує цей.
  private refused: readonly Vec3Mm[] | null = null;

  constructor(private readonly editor: WorldEditor) {
    this.path = new PathDraft(editor);
    this.startedMode = this.options.mode;
  }

  get hint() { return HINTS[this.options.mode]; }

  hover = (spot: ScreenSpot | null, grip: Grip) => {
    this.path.aim = spot && this.findAim(spot, grip);
    this.editor.wake();
  };

  tap = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    const { path } = this;
    if (!path.aim) return;
    const [x, , z] = path.aim.point;
    if (this.options.mode === "hall") this.cut({ x, z, ...TAPPED_HALL });
    else if (path.last && path.listWithAim() === path.points) this.finish();
    else path.add(path.aim.point);
  };

  dragStart = (spot: ScreenSpot, grip: Grip) => {
    if (this.path.points === this.refused) this.path.clear();
    if (this.path.last) return true;
    this.hover(spot, grip);
    if (!this.path.aim) return false;
    this.path.add(this.path.aim.point);
    this.isDragging = true;
    return true;
  };

  dragMove = this.hover;

  dragEnd = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    const { path, isDragging } = this;
    this.isDragging = false;
    if (this.options.mode === "hall") {
      const [from, to] = [path.last, path.aim?.point];
      path.clear();
      return from && to && this.cut(findOval(from, to));
    }
    const shown = path.listWithAim();
    if (shown.length > path.points.length) path.add(shown[shown.length - 1]);
    if (!isDragging) return;
    this.finish();
    this.refused = path.points;
  };

  press = (event: KeyboardEvent) => event.code === "Backspace" && this.path.back();

  /// Те саме числами: зала посередині екрана, а хід — від останньої точки на відстань і в напрямку.
  addHall(widthMm: number, depthMm: number) {
    const [x, , z] = this.findCenter();
    this.cut({ x, z, rx: widthMm / 2, rz: depthMm / 2 });
  }

  addPassage(lengthMm: number, degrees: number) {
    const from = this.path.last ?? this.findCenter();
    if (!this.path.last) this.path.add(from);
    const angle = toRadians(degrees);
    this.path.add(roundVec([from[0] + Math.cos(angle) * lengthMm, from[1], from[2] - Math.sin(angle) * lengthMm]));
  }

  get isDrawing() { return this.path.points.length > 0; }

  /// Хід, якого не можна прорізати, лишається намальованим: досить змінити глибину чи відвести кінець.
  finish = () => {
    const { path } = this;
    if (path.points.length > 1 && this.cut({ points: path.points.map(toFlat), width: this.options.width })) this.cancel();
  };

  cancel = () => {
    this.isDragging = false;
    this.path.aim = null;
    return this.path.clear();
  };

  refresh = () => {
    if (this.options.mode !== this.startedMode) this.editor.chooseTool("cave");
  };

  draw = (ink: EditorInk) => {
    const { path, options } = this;
    const { last, aim } = path;
    if (options.mode === "passage") this.drawPassage(ink);
    else if (last && aim) drawHall(ink, findOval(last, aim.point), last[1]);
    else if (aim) drawHall(ink, { x: aim.point[0], z: aim.point[2], ...TAPPED_HALL }, aim.point[1]);
    if (aim) drawAim(ink, this.editor, aim);
  };

  private get options() { return this.editor.state.options.cave; }

  private drawPassage(ink: EditorInk) {
    const shown = this.path.listWithAim();
    for (const [index, to] of shown.entries()) {
      const spot = this.path.points[index] && this.editor.eye.toScreen(to);
      if (spot) ink.handle(spot, "dot");
      const from = shown[index - 1];
      if (!from) continue;
      const length = findFlatDistanceMm(from, to);
      const [dx, dz] = [((to[0] - from[0]) / length) * (this.options.width / 2), ((to[2] - from[2]) / length) * (this.options.width / 2)];
      ink.line([[from[0] - dz, from[1], from[2] + dx], [to[0] - dz, to[1], to[2] + dx], [to[0] + dz, to[1], to[2] - dx], [from[0] + dz, from[1], from[2] - dx]], { isClosed: true, fill: FILL });
      ink.label(findMiddle(from, to), formatExactFeet(length));
    }
  }

  private cut(shape: CaveCut["shape"]): boolean {
    const { editor, options: { floor, paint, light } } = this;
    const { nodes, settings } = editor.document;
    const hasSky = !settings.isUnderground;
    const trouble = "rx" in shape && Math.min(shape.rx, shape.rz) * 2 < LEAST_HALL_MM ? `Замало для зали: кожен бік має бути не менший за ${formatExactFeet(LEAST_HALL_MM)}.` : null;
    const edits = trouble ?? cutCave(nodes, { shape, floor, paint, light: { glow: light, group: nameFreeGroup(editor)(CAVE_LIGHT_GROUP) }, ...(hasSky && { hasSky }) }, editor.makeId);
    if (typeof edits === "string") {
      editor.notify(edits, true);
      return false;
    }
    if (editor.commit("Печера", edits)) {
      if (hasSky && !hasRoof(editor.document.nodes)) editor.notify(NO_ROOF);
      return true;
    }
    if (!editor.state.notice) editor.notify("Тут уже прорізано: нічого не змінилося.");
    return false;
  }

  private findCenter(): Vec3Mm {
    const { left, top, width, height } = this.editor.findFreeArea();
    return this.findSpot({ x: left + width / 2, y: top + height / 2 }) ?? [0, 0, 0];
  }

  /// Під землею: у вже прорізаному — на підлозі під курсором, у цілій скелі — на заданій глибині. Просто неба — там, куди натиснули на горі.
  private findSpot(spot: ScreenSpot): Vec3Mm | null {
    const { document, eye } = this.editor;
    const surface = eye.findSurface(spot, new Set(document.nodes.filter((node) => !isTerrain(node)).map(({ id }) => id)));
    return surface && (!document.settings.isUnderground || surface[1] <= CAVE_FLOOR.most) ? surface : eye.findOnPlane(spot, this.options.floor);
  }

  private findAim(spot: ScreenSpot, { isAlt, isShift }: Grip) {
    const { editor, path: { last } } = this;
    const raw = this.findSpot(spot);
    if (!raw) return null;
    const snapped = snapFlat(editor, raw, isAlt, last);
    return last && isShift && this.options.mode === "passage" ? { kind: "line" as const, point: snapDirection(last, snapped.point, editor.state.yawStep) } : snapped;
  }
}

const hasRoof = (nodes: readonly WorldNode[]) => listHollowTiles(nodes).some(({ terrain, hollow }) => readHollow(terrain, hollow).cover.includes(COVER.roofed));

const findOval = ([ax, , az]: Vec3Mm, [bx, , bz]: Vec3Mm): CaveHall => ({ x: (ax + bx) / 2, z: (az + bz) / 2, rx: Math.abs(bx - ax) / 2, rz: Math.abs(bz - az) / 2 });

function drawHall(ink: EditorInk, { x, z, rx, rz }: CaveHall, y: number) {
  const rim = Array.from({ length: RIM_POINTS }, (_, index): Vec3Mm => {
    const angle = (index / RIM_POINTS) * Math.PI * 2;
    return [x + Math.cos(angle) * rx, y, z + Math.sin(angle) * rz];
  });
  ink.line(rim, { isClosed: true, fill: FILL, color: Math.min(rx, rz) * 2 < LEAST_HALL_MM ? INK.bad : INK.main });
  ink.label([x, y, z - rz], formatExactFeet(rx * 2));
  ink.label([x + rx, y, z], formatExactFeet(rz * 2));
}
