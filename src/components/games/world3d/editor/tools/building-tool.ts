import { addStorey, buildCellar, joinStoreys, listBuildings, type Building } from "@/rules/world3d/edit/building";
import { applyEdits, joinEdits, type NodeEdits } from "@/rules/world3d/edit/document";
import { buildRoofOver, findRoofTrouble } from "@/rules/world3d/edit/roofs";
import { dressYard, YARD_NAME } from "@/rules/world3d/edit/yard";
import { findBounds, isPointInBox, findNodeBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { ScreenSpot } from "../../session/world-picker";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool } from "../editor-tool";
import type { WorldEditor } from "../world-editor";

/// Поверх, дах і погріб для цілої будівлі: контур беруть зі стін, що вже стоять.
export class BuildingTool implements EditorTool {
  readonly hint = "Натисніть будівлю й додайте їй поверх, дах або погріб.";

  private yardSeed: number | null = null;

  constructor(private readonly editor: WorldEditor) {
    const group = this.findChosen()?.group ?? this.listGroups()[0]?.group ?? null;
    if (group !== this.options.group) queueMicrotask(() => editor.setOptions("building", { group }));
  }

  tap = (spot: ScreenSpot) => {
    const { editor } = this;
    const picks = editor.eye.listPicks(spot, editor.shownNodes).map(({ id }) => editor.findNode(id)?.group);
    const point = editor.findPlace(spot);
    const inside = point && editor.document.nodes.find((node) => node.kind === "zone" && node.use === "interior" && isPointInBox(findNodeBox(node), point[0], point[2]));
    const known = new Set(this.listGroups().map(({ group }) => group));
    const group = [...picks, inside?.group].find((name) => name && known.has(name));
    if (group) editor.setOptions("building", { group });
    else editor.notify("Тут немає будівлі. Намалюйте кімнату або обʼєднайте стіни в групу.");
  };

  addStorey() {
    this.build("Новий поверх", "У будівлі немає стін, які можна повторити вище.", (world, group) => addStorey(world, group, this.options.floor, this.editor.makeId));
  }

  addRoof() {
    const { roof, roofMaterial, rise, overhang } = this.options;
    this.build("Дах", (world, group) => findRoofTrouble(world.nodes, group, roof), (world, group) => buildRoofOver(world.nodes, group, { shape: roof, material: roofMaterial, rise, overhang }, this.editor.makeId));
  }

  addCellar() {
    this.build("Погріб", "Для погреба потрібна підлога, не вужча за 9 футів.", (world, group) => buildCellar(world, group, { depth: this.options.depth, walls: "fieldstone", floor: "cobble" }, this.editor.makeId));
  }

  /// Кожен дотик складає двір наново; замкнені речі лишаються.
  addYard() {
    this.yardSeed ??= new Set(this.editor.document.nodes.flatMap(({ name, group }) => (name === YARD_NAME ? [group] : []))).size;
    const seed = this.yardSeed;
    this.build("Двір", "Для двору потрібні двері надвір і вільна земля довкола.", ({ nodes }, group) => {
      const old = nodes.filter((node) => node.group === group && node.name === YARD_NAME && !node.isLocked);
      const kept = nodes.filter((node) => !old.includes(node));
      const { trails, yard } = dressYard(kept, group, seed, this.editor.makeId);
      if (yard.length) this.yardSeed = seed + 1;
      return yard.length ? { put: [...trails, ...yard], remove: old.map(({ id }) => id) } : null;
    });
  }

  draw = (ink: EditorInk) => {
    const chosen = this.findChosen();
    const bounds = chosen && findBounds(this.editor.document.nodes.filter((node) => node.group === chosen.group && node.kind === "wall"));
    if (!bounds) return;
    const { min, max } = bounds;
    const box: NodeBox = { center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], size: [max[0] - min[0] + 300, max[1] - min[1], max[2] - min[2] + 300], yaw: 0 };
    ink.box(box, { color: INK.main });
    ink.label([box.center[0], max[1] + 500, box.center[2]], chosen.group);
  };

  private get options() { return this.editor.state.options.building; }
  private listGroups = (): Building[] => listBuildings(this.editor.document.nodes);
  private findChosen = () => this.listGroups().find(({ group }) => group === this.options.group);

  private build(label: string, refusal: string | ((world: WorldDocument, group: string) => string | null), make: (world: WorldDocument, group: string) => NodeEdits | null) {
    const chosen = this.findChosen();
    if (!chosen) return this.editor.notify("Спершу виберіть будівлю.", true);
    const { group, edits: joined } = joinStoreys(this.editor.document, chosen.group);
    const world = applyEdits(this.editor.document, joined);
    const edits = make(world, group);
    if (!edits) this.editor.notify(typeof refusal === "string" ? refusal : refusal(world, group), true);
    else if (this.editor.commit(label, joinEdits(joined, edits))) this.editor.setOptions("building", { group });
  }
}
