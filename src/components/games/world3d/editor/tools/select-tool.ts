import type { WorldNode } from "@/rules/world3d/nodes";
import { findBounds, findNodeBox, findPivot, type NodeBox } from "@/rules/world3d/edit/node-box";
import { turnShift, type TurnAxis } from "@/rules/world3d/edit/slope";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { moveSelected } from "../editor-actions";
import { isMarked, type NodePick } from "../editor-eye";
import { nameNode } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import { drawOwnAxes, findAxisYaw, findTurnAxis } from "../own-axes";
import { drawLinks, findOpeningBox } from "../node-links";
import type { WorldEditor } from "../world-editor";
import { listHandles, type GestureView, type Handle, type Pull } from "./handles";
import { pullNodes, pullOpening } from "./moves";
import { drawPlannedOpening, findTouched, planOpening } from "./wall-openings";

type Gesture = { label: string; key: string | null; pull: Pull; view: GestureView; spot: ScreenSpot };

const HANDLE_PIXELS = 22;
const BOXES_SHOWN = 60;
const NUDGES: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

/// Вибір і маніпуляції. Невибране не рухається від випадкового протягування: тоді їде камера.
export class SelectTool implements EditorTool {
  readonly hint = "Натисніть обʼєкт, щоб вибрати, і тягніть, щоб пересунути. Shift додає до вибору, Alt бере всю групу.";
  private hovered: NodePick | null = null;
  private gesture: Gesture | null = null;
  private frame: { from: ScreenSpot; to: ScreenSpot; isAdding: boolean } | null = null;
  private pileAt: ScreenSpot | null = null;
  private known: { nodes: readonly WorldNode[]; axis: TurnAxis; handles: Handle[] } = { nodes: [], axis: "y", handles: [] };

  constructor(private readonly editor: WorldEditor) {}

  hover = (spot: ScreenSpot | null) => {
    this.hovered = spot && !this.findHandle(spot) ? this.pick(spot) : null;
  };

  tap = (spot: ScreenSpot, { isShift, isAlt }: Grip) => {
    this.pileAt = spot;
    const pick = this.pick(spot);
    const isAdding = isShift || this.editor.state.options.select.isAdding;
    if (!pick) return isAdding ? undefined : this.editor.select([]);
    if (isAlt) return this.selectGroup(pick.id, isAdding);
    if (!isAdding) {
      this.editor.select([pick.id], pick.openingId);
      this.editor.store.setState({ touched: { id: pick.id, point: pick.point } });
      return this.editor.wake();
    }
    const { selection } = this.editor.state;
    this.editor.select(selection.includes(pick.id) ? selection.filter((id) => id !== pick.id) : [...selection, pick.id]);
  };

  dragStart = (spot: ScreenSpot, { isShift }: Grip) => {
    const { isFraming, isAdding } = this.editor.state.options.select;
    const handle = isFraming ? null : this.findHandle(spot);
    if (handle) return this.begin(spot, handle.label, handle.start(spot), handle.key);
    const pick = isFraming || isShift ? null : this.pick(spot);
    if (pick && this.editor.state.selection.includes(pick.id)) return this.grab(spot, pick);
    if (!isShift && !isFraming) return false;
    this.frame = { from: spot, to: spot, isAdding: isShift || isAdding };
    return true;
  };

  dragMove = (spot: ScreenSpot, grip: Grip) => {
    if (this.frame) this.frame.to = spot;
    if (!this.gesture) return;
    this.gesture.view = this.gesture.pull(spot, grip);
    this.gesture.spot = spot;
    this.editor.showGesture(this.gesture.view?.edits ?? null);
  };

  dragEnd = (spot: ScreenSpot, grip: Grip) => {
    this.dragMove(spot, grip);
    const { gesture, frame, editor } = this;
    this.gesture = this.frame = null;
    if (frame) return this.selectFramed(frame);
    if (gesture?.view) editor.commit(gesture.label, gesture.view.edits);
    else editor.showGesture(null);
  };

  press = (event: KeyboardEvent) => {
    if (event.code === "BracketRight") return this.pickNext();
    const nudge = NUDGES[event.code];
    if (!this.editor.state.selection.length || (!nudge && event.code !== "PageUp" && event.code !== "PageDown")) return false;
    const step = event.altKey ? toMm(0.1) : toMm(this.editor.state.stepFeet);
    moveSelected(this.editor, nudge ? this.turnToScreen(nudge, step) : [0, Math.round((event.code === "PageUp" ? 1 : -1) * (event.altKey ? step : toMm(0.5))), 0]);
    return true;
  };

  cancel = () => {
    if (!this.gesture && !this.frame) return false;
    this.gesture = this.frame = null;
    this.editor.showGesture(null);
    return true;
  };

  /// Наступне за вибраним уздовж того самого погляду: так дістають стіл за стіною.
  pickNext = (): boolean => {
    const { editor, pileAt } = this;
    const pile = pileAt ? this.listPile(pileAt) : [];
    if (pile.length < 2) return false;
    const index = pile.findIndex(({ id, openingId }) => id === editor.state.selection[0] && openingId === editor.state.openingId);
    const next = pile[(index + 1) % pile.length];
    editor.select([next.id], next.openingId);
    return true;
  };

  selectGroup(id: string, isAdding = false) {
    const { editor } = this;
    const group = editor.findNode(id)?.group;
    const ids = group ? editor.shownNodes.filter((node) => node.group === group).map((node) => node.id) : [id];
    editor.select(isAdding ? [...new Set([...editor.state.selection, ...ids])] : ids);
  }

  draw = (ink: EditorInk) => {
    this.drawMarks(ink);
    const shown = this.readShown();
    if (shown.length <= BOXES_SHOWN) for (const node of shown) ink.box(findNodeBox(node), { color: node.isLocked ? INK.quiet : INK.main });
    else drawBounds(ink, shown);
    this.drawOpening(ink, shown);
    if (!this.gesture) this.drawNextOpening(ink, shown);
    if (shown.length === 1) drawLinks(ink, this.editor, shown[0]);
    drawOwnAxes(ink, this.editor, shown);
    this.drawHovered(ink);
    if (this.frame) ink.frame(this.frame.from, this.frame.to);
    if (this.gesture) return this.gesture.view && ink.label({ x: this.gesture.spot.x, y: this.gesture.spot.y - 34 }, this.gesture.view.note);
    for (const { at, icon } of this.listHandles()) {
      const spot = this.editor.eye.toScreen(at);
      if (spot) ink.handle(spot, icon);
    }
  };

  private pick = (spot: ScreenSpot) => this.listPile(spot)[0] ?? null;

  /// Земля — тло: клік по ній знімає вибір, а сама вона вибирається з дерева сцени.
  private listPile(spot: ScreenSpot): NodePick[] {
    const { eye, shownNodes, document } = this.editor;
    const terrain = new Set(document.nodes.filter((node) => node.kind === "terrain").map(({ id }) => id));
    const picks = [eye.pick(spot, shownNodes), ...eye.listPicks(spot, shownNodes)].filter((pick) => pick !== null);
    const ground = picks.findIndex(({ id }) => terrain.has(id));
    return (ground < 0 ? picks : picks.slice(0, ground)).filter((pick, index, all) => all.findIndex((other) => other.id === pick.id && other.openingId === pick.openingId) === index);
  }

  private grab(spot: ScreenSpot, pick: NodePick): boolean {
    const { editor } = this;
    const nodes = editor.listSelected().filter((node) => !node.isLocked && node.kind !== "terrain");
    const [wall] = nodes;
    const { openingId } = editor.state;
    const pull = openingId && wall?.kind === "wall" ? pullOpening(editor, wall, openingId, spot) : nodes.length ? pullNodes(editor, nodes, pick.point, spot) : null;
    return this.begin(spot, openingId ? "Переміщення отвору" : "Переміщення", pull, null);
  }

  private begin(spot: ScreenSpot, label: string, pull: Pull | null, key: string | null): boolean {
    if (!pull) return false;
    this.gesture = { label, pull, key, view: null, spot };
    this.hovered = null;
    return true;
  }

  private listHandles(): Handle[] {
    const nodes = this.editor.listSelected();
    if (this.editor.state.openingId) return [];
    const axis = findTurnAxis(this.editor, nodes);
    if (this.known.axis !== axis || this.known.nodes.length !== nodes.length || this.known.nodes.some((node, index) => node !== nodes[index])) this.known = { nodes, axis, handles: listHandles(this.editor, nodes) };
    return this.known.handles;
  }

  /// Ручки дрібної речі здалеку налягають на неї саму: ближче до середини — беремо річ, а не ручку.
  private findHandle(spot: ScreenSpot): Handle | null {
    const measure = (point: Vec3Mm) => {
      const at = this.editor.eye.toScreen(point);
      return at ? Math.hypot(at.x - spot.x, at.y - spot.y) : Infinity;
    };
    const handles = this.listHandles();
    const bounds = handles.length ? findBounds(this.known.nodes) : null;
    const toMiddle = bounds ? measure(findMiddle(bounds)) : Infinity;
    const near = handles.flatMap((handle) => {
      const away = measure(handle.at);
      return away <= Math.min(HANDLE_PIXELS, toMiddle) ? [{ handle, away }] : [];
    });
    return near.sort((a, b) => a.away - b.away)[0]?.handle ?? null;
  }

  /// Замкнене рамка минає: його вибирають навмисно, дотиком чи з дерева сцени.
  private selectFramed({ from, to, isAdding }: { from: ScreenSpot; to: ScreenSpot; isAdding: boolean }) {
    const { editor } = this;
    const [left, right, top, bottom] = [Math.min(from.x, to.x), Math.max(from.x, to.x), Math.min(from.y, to.y), Math.max(from.y, to.y)];
    const inside = editor.shownNodes.filter((node) => {
      if (node.kind === "terrain" || node.isLocked || editor.session.stage.cutaway.findTopLimit(node.id) <= node.at[1]) return false;
      const spot = editor.eye.toScreen(findNodeBox(node).center);
      return !!spot && spot.x >= left && spot.x <= right && spot.y >= top && spot.y <= bottom;
    });
    editor.setOptions("select", { isFraming: false });
    editor.select([...new Set([...(isAdding ? editor.state.selection : []), ...inside.map(({ id }) => id)])]);
  }

  private readShown(): WorldNode[] {
    const nodes = this.editor.listSelected();
    const put = new Map((this.gesture?.view?.edits.put ?? []).map((node) => [node.id, node]));
    return put.size ? nodes.map((node) => put.get(node.id) ?? node) : nodes;
  }

  private drawMarks(ink: EditorInk) {
    const { shownNodes, state, eye } = this.editor;
    for (const node of shownNodes) {
      if (!isMarked(node) || state.selection.includes(node.id)) continue;
      const spot = eye.toScreen(findNodeBox(node).center);
      if (!spot || spot.depth > 90) continue;
      ink.handle(spot, "mark", false, node.kind === "light" ? INK.warm : node.kind === "zone" && node.use === "danger" ? INK.bad : INK.quiet);
    }
  }

  private drawOpening(ink: EditorInk, [wall]: readonly WorldNode[]) {
    const { openingId } = this.editor.state;
    const opening = wall?.kind === "wall" ? wall.openings.find(({ id }) => id === openingId) : null;
    if (!opening || wall.kind !== "wall") return;
    ink.box(findOpeningBox(wall, opening), { color: INK.warm, width: 3 });
  }

  /// Де стануть двері, якщо натиснути їх у смужці біля стіни.
  private drawNextOpening(ink: EditorInk, shown: readonly WorldNode[]) {
    const [wall] = shown;
    if (shown.length !== 1 || wall.kind !== "wall" || wall.isLocked || this.editor.state.openingId) return;
    const point = findTouched(this.editor, wall);
    const planned = point && planOpening(this.editor, wall, "door", point, this.editor.state.isFree);
    if (planned) drawPlannedOpening(ink, planned);
  }

  private drawHovered(ink: EditorInk) {
    const node = this.hovered && !this.gesture ? this.editor.findNode(this.hovered.id) : null;
    if (!node || this.editor.state.selection.includes(node.id)) return;
    const box = findNodeBox(node);
    ink.box(box, { color: INK.quiet, width: 1.5 });
    ink.label([box.center[0], box.center[1] + box.size[1] / 2 + 300, box.center[2]], nameNode(node));
  }

  /// Стрілка веде вздовж тієї осі, яка на екрані показує туди ж, хоч би як стояла камера.
  private turnToScreen([right, down]: [number, number], step: number): Vec3Mm {
    const nodes = this.editor.listSelected();
    const pivot = findPivot(nodes);
    const yaw = findAxisYaw(this.editor, nodes);
    const origin = this.editor.eye.toScreen(pivot);
    const ways = ([[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] satisfies Vec3Mm[]).map((way) => turnShift(way, yaw));
    const score = ([x, , z]: Vec3Mm) => {
      const spot = this.editor.eye.toScreen([pivot[0] + x * 500, pivot[1], pivot[2] + z * 500]);
      if (!origin || !spot) return 0;
      const [dx, dy] = [spot.x - origin.x, spot.y - origin.y];
      return (dx * right + dy * down) / Math.hypot(dx, dy);
    };
    const [x, , z] = ways.reduce((best, way) => (score(way) > score(best) ? way : best));
    return [Math.round(x * step), 0, Math.round(z * step)];
  }
}

const findMiddle = ({ min, max }: { min: Vec3Mm; max: Vec3Mm }): Vec3Mm => [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];

function drawBounds(ink: EditorInk, nodes: readonly WorldNode[]) {
  const bounds = findBounds(nodes);
  if (!bounds) return;
  const { min, max } = bounds;
  const box: NodeBox = { center: findMiddle(bounds), size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]], yaw: 0 };
  ink.box(box);
}
