import { addStorey, buildCellar, joinStoreys, listBuildings, type Building } from "@/rules/world3d/edit/building";
import { applyEdits, joinEdits, type NodeEdits } from "@/rules/world3d/edit/document";
import { gatherHouse } from "@/rules/world3d/edit/loose-walls";
import { buildRoofOver, findHouseRoof, findRoofTrouble, fitRoofShape } from "@/rules/world3d/edit/roofs";
import { dressYard, YARD_NAME } from "@/rules/world3d/edit/yard";
import { findBounds, isPointInBox, findNodeBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import { ARCHITECTURE_KITS, dressBuilding, type ArchitectureKitId } from "@/rules/world3d/edit/kits";
import type { WallNode, WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import type { ScreenSpot } from "../../session/world-picker";
import { nameFreeGroup } from "../editor-actions";
import { INK, type EditorInk } from "../editor-ink";
import type { ToolOptions } from "../editor-store";
import type { EditorTool } from "../editor-tool";
import type { WorldEditor } from "../world-editor";

/// Поки майстер не вибрав іншої форми, «Накрити дахом» береже ту, що вже над домом.
export function findRoofShape(nodes: readonly WorldNode[], { group, roof, isRoofPicked, roofMaterial }: ToolOptions["building"]) {
  const standing = findHouseRoof(nodes, group);
  return standing && !isRoofPicked ? fitRoofShape(standing.shape, roofMaterial) : roof;
}

type Refusal = string | ((world: WorldDocument, group: string) => string | null);
type MakeEdits = (world: WorldDocument, group: string) => NodeEdits | null;
type House = { group: string; edits?: NodeEdits };

const NO_HOUSE = "Спершу виберіть будівлю.";
const OPEN_WALLS = "Стіни не замкнені. Зʼєднайте їхні кінці, і дах ляже.";

/// Дах над будинком цієї стіни. Окремі стіни, складені в контур, спершу стають будівлею — усе одним кроком.
export function coverWall(editor: WorldEditor, wall: WallNode) {
  const house = gatherHouse(editor.document, wall, nameFreeGroup(editor)("Будівля"), editor.makeId);
  if (!house) return editor.notify(OPEN_WALLS, true);
  if (findHouseRoof(editor.document.nodes, house.group)) {
    editor.chooseTool("roof");
    editor.setOptions("building", { group: house.group });
    return editor.notify("Дах уже стоїть. Форму й покрівлю міняє панель.");
  }
  coverHouse(editor, house);
}

function coverHouse(editor: WorldEditor, house: House) {
  const { building } = editor.state.options;
  const { roofMaterial, rise, overhang } = building;
  const roof = findRoofShape(editor.document.nodes, { ...building, group: house.group });
  buildOnHouse(editor, house, "Дах", (world, group) => findRoofTrouble(world.nodes, group, roof), (world, group) => buildRoofOver(world.nodes, group, { shape: roof, material: roofMaterial, rise, overhang }, editor.makeId));
}

function buildOnHouse(editor: WorldEditor, { group: from, edits: gathered = {} }: House, label: string, refusal: Refusal, make: MakeEdits) {
  const { group, edits: joined } = joinStoreys(applyEdits(editor.document, gathered), from);
  const ready = joinEdits(gathered, joined);
  const world = applyEdits(editor.document, ready);
  const edits = make(world, group);
  if (!edits) editor.notify(typeof refusal === "string" ? refusal : refusal(world, group), true);
  else if (editor.commit(label, joinEdits(ready, edits))) editor.setOptions("building", { group, isRoofPicked: false });
}

/// Поверх, дах і погріб для цілої будівлі: контур беруть зі стін, що вже стоять.
export class BuildingTool implements EditorTool {
  readonly hint: string;

  private yardSeed: number | null = null;

  constructor(private readonly editor: WorldEditor, private readonly id: "building" | "roof") {
    this.hint = id === "roof" ? "Натисніть будівлю, яку накрити." : "Натисніть будівлю, а тоді — що їй додати.";
    const group = this.findChosen()?.group ?? this.listGroups()[0]?.group ?? null;
    if (group !== this.options.group) queueMicrotask(() => editor.setOptions("building", { group }));
  }

  tap = (spot: ScreenSpot) => {
    const { editor } = this;
    const { wall, group } = this.findAt(spot);
    if (this.id === "roof" && wall) return coverWall(editor, wall);
    if (!group) return editor.notify("Тут немає будівлі. Намалюйте кімнату або замкніть контур стінами.");
    editor.setOptions("building", { group });
    if (this.id === "roof" && !findHouseRoof(editor.document.nodes, group)) this.addRoof();
  };

  yieldsClick = (spot: ScreenSpot) => {
    const { wall, group } = this.findAt(spot);
    return !group && !(this.id === "roof" && wall);
  };

  private findAt(spot: ScreenSpot) {
    const { editor } = this;
    const nodes = editor.eye.listPicks(spot, editor.shownNodes).map(({ id }) => editor.findNode(id));
    const wall = nodes.find((node) => node?.kind === "wall");
    const point = editor.findPlace(spot);
    const inside = point && editor.document.nodes.find((node) => node.kind === "zone" && node.use === "interior" && isPointInBox(findNodeBox(node), point[0], point[2]));
    const known = new Set(this.listGroups().map(({ group }) => group));
    const group = [...nodes.map((node) => node?.group), inside?.group].find((name) => name && known.has(name));
    return { wall: wall?.kind === "wall" ? wall : null, group };
  }

  addStorey() {
    this.build("Новий поверх", "У будівлі немає стін, які можна повторити вище.", (world, group) => addStorey(world, group, this.options.floor, this.editor.makeId));
  }

  addRoof() {
    const chosen = this.findChosen();
    if (chosen) coverHouse(this.editor, { group: chosen.group });
    else this.editor.notify(NO_HOUSE, true);
  }

  addCellar() {
    this.build("Погріб", "Для погреба потрібна підлога, не вужча за 9 футів.", (world, group) => buildCellar(world, group, { depth: this.options.depth, walls: "fieldstone", floor: "cobble" }, this.editor.makeId));
  }

  dress(kit: ArchitectureKitId) {
    this.editor.setOptions("building", { isRoofPicked: false });
    this.build(`Набір «${ARCHITECTURE_KITS[kit].name}»`, "У будівлі немає стін, які можна змінити.", ({ nodes }, group) => ({ put: dressBuilding(nodes, group, kit) }));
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

  private build(label: string, refusal: Refusal, make: MakeEdits) {
    const chosen = this.findChosen();
    if (chosen) buildOnHouse(this.editor, { group: chosen.group }, label, refusal, make);
    else this.editor.notify(NO_HOUSE, true);
  }
}
