import type { LightNode, PropNode, WallNode, WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import { buildPropLight } from "@/rules/world3d/prop-lights";
import { findPropSpec } from "@/rules/world3d/props";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { listPassedRoofs } from "@/rules/world3d/edit/dependents";
import { addOpening, findWallPlace, OPENING_PRESETS } from "@/rules/world3d/edit/openings";
import { dropLostLinks } from "@/rules/world3d/edit/follow-links";
import { placeAssembly } from "@/rules/world3d/edit/presets";
import { layDoorTrails, listDoors } from "@/rules/world3d/edit/door-trails";
import { furnishHall, HALL, type Hall } from "@/rules/world3d/edit/furnish-hall";
import { buildHomestead, dressHomestead, HOMESTEAD } from "@/rules/world3d/edit/homestead";
import { snapValue } from "@/rules/world3d/edit/snap";
import { findBuildingZone } from "@/rules/world3d/edit/building";
import { addLadder, addStairs, alignStairs, buildStairs, findRise, findStairsFoot, findStairsTrouble, fitStairs, NO_FLOOR_ABOVE, type StairsTrouble } from "@/rules/world3d/edit/stairs";
import { cleanYaw, turnNodes } from "@/rules/world3d/edit/transform";
import { VIGNETTES, type Vignette } from "@/rules/world3d/edit/vignette-sets";
import { buildVignette, drawTrace } from "@/rules/world3d/edit/vignettes";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { nameFreeGroup } from "../editor-actions";
import { countThings, LIGHT_NAMES, nameNode } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import { listCampaignScenes } from "../node-links";
import type { WorldEditor } from "../world-editor";
import { drawAim, findAim, findFooting, findMarks, findTabletop, isTableThing, isTerrain, listNarrowSupports, snapFlat } from "./aim";
import { buildHook, findHangingPlace, findWallMount, isWallThing, type Mount } from "./mount";

type PlaceId = "opening" | "stairs" | "prop" | "light" | "stamp";
/// dress — облямівка довкола поставленого; рахується один раз, коли його вже ставлять. cleared — хто лишився без цілі, бо вона в іншому світі.
type Placing = { edits: NodeEdits; at: Vec3Mm; yaw?: number; dress?: () => WorldNode[]; cleared?: readonly WorldNode[] };

const FLOOR_GAP_MM = 60;
const GROUP_FOOTING_MM = 1500;
/// На якій висоті над опорою горить світло кожного виду: ліхтар без гака стоїть, смолоскип встромлено.
const LIGHT_LIFT_MM: Record<LightNode["style"], number> = { lantern: 170, torch: 480, candle: 60, hearth: 40, crystal: 40, bare: 1500 };
const HUNG_LANTERN: LightNode = { id: "", kind: "light", at: [0, 0, 0], yaw: 0, style: "lantern", color: 0, power: 1, reach: 1 };
const HINTS: Record<PlaceId, string> = {
  opening: "Наведіть на стіну й натисніть там, де має бути отвір. Від дверей до найближчої вулиці ляже стежка.",
  stairs: "Натисніть, де починаються сходи. Проріз у перекритті зʼявиться сам. R — повернути, Alt — точно під курсором.",
  prop: "Натисніть, де поставити. R — повернути, Alt — без сітки й просто на дах.",
  light: "Натисніть, де поставити світло. Ліхтар і смолоскип вішаються на стіну, ліхтар — ще й під стелю чи балку.",
  stamp: "Натисніть, де поставити копію. R — повернути.",
};

const WALL_HINT = "Наведіть на стіну: річ притулиться до неї. Alt — без сітки.";

/// Усе, що ставлять одним дотиком: під курсором уже видно справжній майбутній вигляд.
export class PlaceTool implements EditorTool {
  private yaw = 0;
  private spot: ScreenSpot | null = null;
  private grip: Grip = { isShift: false, isAlt: false };
  private placing: Placing | null = null;
  private trouble: StairsTrouble | null = null;
  private hall: { document: WorldDocument; seed: number; plan: Hall } | null = null;

  constructor(private readonly editor: WorldEditor, private readonly id: PlaceId) {}

  get hint() {
    const { stamp } = this.editor.state.options;
    if (this.id === "prop" && isWallThing(this.buildThing([0, 0, 0])[0])) return WALL_HINT;
    if (this.id !== "stamp") return HINTS[this.id];
    if (stamp.vignette === HOMESTEAD) return "Натисніть, де поставити хату: земля вирівняється, стежка ляже до вулиці, довкола зʼявиться двір. R — повернути вхід.";
    if (stamp.vignette === HALL) return "Натисніть на підлогу кімнати: зʼявляться столи з лавами й світлом, а у великій залі ще й вогнище та шинквас. Ваші меблі лишаться на місці.";
    if (stamp.vignette) return "Натисніть, де поставити сценку. Наступна матиме інший склад. R — повернути.";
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
    const { put = [], ...rest } = placing.edits;
    if (!editor.commit(this.nameStep(), { ...rest, put: [...put, ...(placing.dress?.() ?? [])] }) || this.id !== "stamp") return;
    const { stamp } = editor.state.options;
    if (stamp.vignette) editor.setOptions("stamp", { seed: stamp.seed + 1 });
    const { cleared = [] } = placing;
    editor.notify(`Поставлено ${countThings(put.length)}.${cleared.length ? ` Ціль не задано: ${cleared.map(nameNode).join(", ")}.` : ""}`);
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
    const { document, options } = editor.state;
    const roofs = new Set(this.grip.isAlt ? [] : listPassedRoofs(editor.shownNodes, id === "stamp" ? options.stamp.nodes : this.buildThing([0, 0, 0])));
    const aim = findAim(editor, spot, { ...this.grip, isShift: false }, undefined, listNarrowSupports(editor, spot, this.measureFooting(), roofs));
    if (!aim) return null;
    const at = aim.point;
    if (id === "stamp") {
      const { nodes, vignette } = options.stamp;
      if (vignette === HOMESTEAD) return this.placeHomestead(at);
      if (vignette === HALL) return this.placeHall(at);
      if (vignette) return this.placeVignette(VIGNETTES[vignette], at);
      if (!nodes.length) return null;
      const { put = [], settings } = placeAssembly(document, nodes, at, editor.makeId);
      const scenes = listCampaignScenes(editor).map(({ id }) => id);
      const { put: placed, cleared } = dropLostLinks(turnNodes(put, at, this.yaw), document.nodes, scenes);
      return { at, cleared, edits: { put: placed, ...(settings && { settings }) }, dress: () => layDoorTrails(this.listTiles(), [...document.nodes, ...placed], listDoors(placed)) };
    }
    const put = this.buildThing(at);
    const mount = findWallMount(editor, spot, put[0], this.grip.isAlt);
    if (mount) {
      const hung = this.buildThing(mount.at, mount);
      return { at: mount.at, edits: { put: [...hung, ...buildHook(hung[0], editor.makeId("prop"), mount.marks)] } };
    }
    const top = isTableThing(put[0]) ? findTabletop(editor, spot) : null;
    if (top) return { at: top, edits: { put: this.buildThing(top) } };
    const hung = findHangingPlace(editor, put[0], findAim(editor, spot, { isShift: false, isAlt: true }, undefined, roofs)?.point ?? at);
    return hung ? { at: hung, edits: { put: this.buildThing(hung, { at: hung, yaw: this.yaw, marks: findMarks(editor, at) }) } } : { at, edits: { put } };
  }

  /// Скільки місця треба під ногами, мм: сценка й хата на балці не стануть ніколи.
  private measureFooting(): number {
    if (this.id === "light") return 0;
    return this.id === "stamp" ? GROUP_FOOTING_MM : findFooting(this.buildThing([0, 0, 0])[0]);
  }

  /// Без mount річ стоїть на опорі at, з ним — висить рівно там, де сказано.
  private buildThing(at: Vec3Mm, mount: Mount | null = null): WorldNode[] {
    const place = mount ?? { at, yaw: this.yaw, marks: findMarks(this.editor, at) };
    return this.id === "prop" ? this.buildProp(place) : [this.buildLight(mount ? place : { ...place, at: [at[0], at[1] + LIGHT_LIFT_MM[this.editor.state.options.light.style], at[2]] })];
  }

  private placeVignette(vignette: Vignette, at: Vec3Mm): Placing | null {
    const { editor, yaw } = this;
    const { seed } = editor.state.options.stamp;
    const put = buildVignette({ vignette, seed, at, yaw, nodes: editor.document.nodes, marks: { group: nameFreeGroup(editor)(vignette.name), ...findMarks(editor, at) } }, editor.makeId);
    return put.length ? { at, edits: { put }, dress: () => drawTrace(this.listTiles(), vignette, seed, at, yaw) } : null;
  }

  private placeHomestead(at: Vec3Mm): Placing | null {
    const { document, state: { options }, makeId } = this.editor;
    const home = buildHomestead(document, { at, yaw: this.yaw, seed: options.stamp.seed, group: nameFreeGroup(this.editor)("Хата") }, makeId);
    return "short" in home ? this.refuse(home) : { at: home.at, edits: home.edits, dress: () => dressHomestead(document, home, makeId) };
  }

  /// Доки курсор у тій самій кімнаті, план той самий: рахувати його на кожен рух задорого.
  private placeHall(at: Vec3Mm): Placing | null {
    const { editor, hall } = this;
    const { document } = editor;
    const { seed } = editor.state.options.stamp;
    if (hall?.document === document && hall.seed === seed && hall.plan.covers(at)) return { at, edits: { put: hall.plan.nodes } };
    const plan = furnishHall(document.nodes, { at, seed, ...findMarks(editor, at), nameGroup: nameFreeGroup(editor), findHook: (spot) => findHangingPlace(editor, HUNG_LANTERN, spot) }, editor.makeId);
    if ("short" in plan) return this.refuse(plan);
    this.hall = { document, seed, plan };
    return { at, edits: { put: plan.nodes } };
  }

  private listTiles = () => this.editor.document.nodes.filter(isTerrain);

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
    const wanted = alignStairs(nodes, buildStairs({ at, yaw: this.yaw, rise: findRise(nodes, at), ...stairs }, editor.makeId("stairs"), marks));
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
    const opening = added?.wall.openings.find(({ id }) => id === added.openingId);
    return added && opening ? { at: pick.point, edits: { put: [added.wall] }, dress: () => layDoorTrails(this.listTiles(), editor.document.nodes, [{ wall: added.wall, opening }]) } : null;
  }

  /// Свічник чи жаровня одразу несуть своє світло.
  private buildProp({ at, yaw, marks }: Mount): WorldNode[] {
    const { model, scale, tint } = this.editor.state.options.prop;
    const prop: PropNode = { id: this.editor.makeId("prop"), kind: "prop", at, yaw, model, scale, ...(tint !== null && { tint }), ...marks };
    const light = buildPropLight(prop, this.editor.makeId("light"));
    return light ? [prop, light] : [prop];
  }

  private buildLight({ at, yaw, marks }: Mount): WorldNode {
    const { style, color, power, reach } = this.editor.state.options.light;
    return { id: this.editor.makeId("light"), kind: "light", at, yaw, style, color, power, reach, ...marks };
  }

  private nameStep(): string {
    const { options } = this.editor.state;
    switch (this.id) {
      case "opening": return OPENING_PRESETS[options.opening.preset].name;
      case "stairs": return options.stairs.kind === "ladder" ? "Драбина" : "Сходи";
      case "prop": return findPropSpec(options.prop.model)?.name ?? "Предмет";
      case "light": return `Світло: ${LIGHT_NAMES[options.light.style].toLowerCase()}`;
      default: return `${options.stamp.vignette ? "Сценка" : "Копія"}: ${options.stamp.name}`;
    }
  }
}
