import type { LightNode, PropNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { buildPropLight } from "@/rules/world3d/prop-lights";
import { findPropSpec } from "@/rules/world3d/props";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { addOpening, findWallPlace, OPENING_PRESETS } from "@/rules/world3d/edit/openings";
import { placeAssembly } from "@/rules/world3d/edit/presets";
import { snapValue } from "@/rules/world3d/edit/snap";
import { findBuildingZone } from "@/rules/world3d/edit/building";
import { addLadder, addStairs, buildStairs, findRise, findStairsFoot, findStairsTrouble, fitStairs, NO_FLOOR_ABOVE, type StairsTrouble } from "@/rules/world3d/edit/stairs";
import { cleanYaw, turnNodes } from "@/rules/world3d/edit/transform";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { countThings, LIGHT_NAMES } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { drawAim, findAim, findMarks, snapFlat } from "./aim";

type PlaceId = "opening" | "stairs" | "prop" | "light" | "stamp";
type Placing = { edits: NodeEdits; at: Vec3Mm; yaw?: number };

const FLOOR_GAP_MM = 60;
/// На якій висоті над опорою горить світло кожного виду.
const LIGHT_LIFT_MM: Record<LightNode["style"], number> = { lantern: 2100, torch: 1700, candle: 60, hearth: 40, crystal: 40, bare: 1500 };
const HINTS: Record<PlaceId, string> = {
  opening: "Наведіть на стіну й натисніть там, де має бути отвір.",
  stairs: "Натисніть, де починаються сходи. Проріз у перекритті зʼявиться сам. R — повернути, Alt — точно під курсором.",
  prop: "Натисніть, де поставити. R — повернути, Alt — без сітки.",
  light: "Натисніть, де поставити світло.",
  stamp: "Натисніть, де поставити копію. R — повернути.",
};

/// Усе, що ставлять одним дотиком: під курсором уже видно справжній майбутній вигляд.
export class PlaceTool implements EditorTool {
  private yaw = 0;
  private spot: ScreenSpot | null = null;
  private grip: Grip = { isShift: false, isAlt: false };
  private placing: Placing | null = null;
  private trouble: StairsTrouble | null = null;

  constructor(private readonly editor: WorldEditor, private readonly id: PlaceId) {}

  get hint() {
    const { stamp } = this.editor.state.options;
    if (this.id !== "stamp") return HINTS[this.id];
    return stamp.nodes.length ? `${HINTS.stamp} У копії ${countThings(stamp.nodes.length)}.` : "Спершу виберіть заготовку в панелі або скопіюйте щось.";
  }

  hover = (spot: ScreenSpot | null, grip: Grip) => {
    this.spot = spot;
    this.grip = grip;
    this.refresh();
  };

  tap = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    const { placing, editor } = this;
    if (this.trouble) return editor.notify(`${this.trouble.short}. ${this.trouble.advice}`, true);
    if (!placing) return editor.notify(this.id === "opening" ? "Тут немає стіни або на ній бракує місця для такого отвору." : this.id === "stamp" ? this.hint : "Тут немає поверхні. Спробуйте поруч або оберіть поверх.", true);
    this.placing = null;
    if (editor.commit(this.nameStep(), placing.edits) && this.id === "stamp") editor.notify(`Поставлено ${countThings(placing.edits.put?.length ?? 0)}.`);
  };

  press = (event: KeyboardEvent) => {
    if (event.code !== "KeyR") return false;
    this.turn(event.shiftKey ? -1 : 1);
    return true;
  };

  turn(direction: number) {
    this.yaw = cleanYaw((this.placing?.yaw ?? this.yaw) + (this.id === "stairs" ? 90 : this.editor.state.yawStep) * direction);
    this.refresh();
  }

  refresh = () => {
    this.trouble = null;
    this.placing = this.spot && this.findPlacing(this.spot);
    this.editor.showGesture(this.placing?.edits ?? null);
    this.editor.wake();
  };

  cancel = () => {
    this.spot = null;
    this.placing = null;
    this.trouble = null;
    this.editor.showGesture(null);
    return false;
  };

  draw = (ink: EditorInk) => {
    if (this.placing) drawAim(ink, this.editor, { point: this.placing.at, kind: "grid" });
    else if (this.spot) ink.handle(this.spot, "dot", false, INK.bad);
    if (this.spot && this.trouble) ink.label({ x: this.spot.x, y: this.spot.y - 26 }, this.trouble.short, INK.bad);
  };

  private findPlacing(spot: ScreenSpot): Placing | null {
    const { editor, id } = this;
    if (id === "opening") return this.placeOpening(spot);
    if (id === "stairs") return this.placeStairs(spot);
    const aim = findAim(editor, spot, { ...this.grip, isShift: false });
    if (!aim) return null;
    const { document, options } = editor.state;
    const at = aim.point;
    if (id === "stamp") {
      const { nodes } = options.stamp;
      if (!nodes.length) return null;
      const { put = [], settings } = placeAssembly(document, nodes, at, editor.makeId);
      return { at, edits: { put: turnNodes(put, at, this.yaw), ...(settings && { settings }) } };
    }
    return { at, edits: { put: id === "prop" ? this.buildProp(at) : [this.buildLight(at)] } };
  }

  /// Надворі сходи стають будь-де, а в домі — лише між двома поверхами: інакше вони впруться в стелю.
  private placeStairs(spot: ScreenSpot): Placing | null {
    const { editor, grip } = this;
    const { nodes } = editor.document;
    const { kind, ...stairs } = editor.state.options.stairs;
    const floors = editor.findFloor() === null ? this.listFloors(spot) : [];
    const foot = findStairsFoot(nodes, floors);
    const inner = foot ?? floors.find((point) => findBuildingZone(nodes, point)) ?? null;
    const at = (inner ? snapFlat(editor, inner, grip.isAlt) : findAim(editor, spot, { ...grip, isShift: false }))?.point;
    if (!at) return null;
    const isIndoors = !!findBuildingZone(nodes, at);
    const marks = findMarks(editor, at);
    if (kind === "ladder") {
      if (isIndoors && !findStairsFoot(nodes, [at])) return this.refuse(NO_FLOOR_ABOVE);
      return { at, edits: addLadder(nodes, at, this.yaw, editor.makeId, marks) };
    }
    const wanted = buildStairs({ at, yaw: this.yaw, rise: findRise(nodes, at), ...stairs }, editor.makeId("stairs"), marks);
    const fitted = grip.isAlt ? wanted : fitStairs(nodes, wanted);
    const trouble = isIndoors ? findStairsTrouble(nodes, fitted) : null;
    return trouble ? this.refuse(trouble) : { at: fitted.at, yaw: fitted.yaw, edits: addStairs(nodes, fitted, editor.makeId) };
  }

  private refuse(trouble: StairsTrouble) {
    this.trouble = trouble;
    return null;
  }

  /// Крізь дах і верхні поверхи — усі підлоги вздовж погляду, від ближчої.
  private listFloors(spot: ScreenSpot): Vec3Mm[] {
    const { eye, shownNodes, findNode } = this.editor;
    return eye.listPicks(spot, shownNodes).flatMap(({ id, point }) => {
      const node = findNode(id);
      return node?.kind === "slab" && Math.abs(point[1] - node.at[1]) < FLOOR_GAP_MM ? [[point[0], node.at[1], point[2]] as const] : [];
    });
  }

  private placeOpening(spot: ScreenSpot): Placing | null {
    const { editor, grip } = this;
    const { options, stepFeet } = editor.state;
    const pick = editor.eye.listPicks(spot, editor.shownNodes).find(({ id }) => editor.findNode(id)?.kind === "wall");
    const wall = pick && (editor.findNode(pick.id) as WallNode);
    if (!wall) return null;
    const place = findWallPlace(wall, pick.point);
    const added = addOpening(wall, options.opening.preset, grip.isAlt ? place : snapValue(place, toMm(stepFeet) / 2), editor.makeId);
    return added && { at: pick.point, edits: { put: [added.wall] } };
  }

  /// Свічник чи жаровня одразу несуть своє світло.
  private buildProp(at: Vec3Mm): WorldNode[] {
    const { model, scale, tint } = this.editor.state.options.prop;
    const prop: PropNode = { id: this.editor.makeId("prop"), kind: "prop", at, yaw: this.yaw, model, scale, ...(tint !== null && { tint }), ...findMarks(this.editor, at) };
    const light = buildPropLight(prop, this.editor.makeId("light"));
    return light ? [prop, light] : [prop];
  }

  private buildLight([x, y, z]: Vec3Mm): WorldNode {
    const { style, color, power, reach } = this.editor.state.options.light;
    return { id: this.editor.makeId("light"), kind: "light", at: [x, y + LIGHT_LIFT_MM[style], z], yaw: this.yaw, style, color, power, reach, ...findMarks(this.editor, [x, y, z]) };
  }

  private nameStep(): string {
    const { options } = this.editor.state;
    switch (this.id) {
      case "opening": return OPENING_PRESETS[options.opening.preset].name;
      case "stairs": return options.stairs.kind === "ladder" ? "Драбина" : "Сходи";
      case "prop": return findPropSpec(options.prop.model)?.name ?? "Предмет";
      case "light": return `Світло: ${LIGHT_NAMES[options.light.style].toLowerCase()}`;
      default: return `Копія: ${options.stamp.name}`;
    }
  }
}
