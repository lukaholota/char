import type { TerrainNode, WorldNode } from "@/rules/world3d/nodes";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { isBuildingZone } from "@/rules/world3d/edit/building";
import { findNodeBox, isPointInBox } from "@/rules/world3d/edit/node-box";
import { growTerrain, listWaters } from "@/rules/world3d/edit/growth";
import { carveLedges } from "@/rules/world3d/edit/ledges";
import { isTree, listBuildings, listPlantsWithin, PLANT_GROUP, scatterProps } from "@/rules/world3d/edit/scatter";
import { findGroundHeight, followTerrain, paintTerrain, sculptTerrain, slopeTerrain } from "@/rules/world3d/edit/terrain-brush";
import { isTrail, plantThicket } from "@/rules/world3d/edit/thicket";
import { trimPath } from "@/rules/world3d/edit/trim";
import { findFlatDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { countWords, formatExactFeet, GROWTH_NAMES, SCULPT_NAMES } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { ToolOptions } from "../editor-store";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { isTerrain } from "./aim";

type BrushId = "terrain" | "paint" | "plants";
type Stroke = { tiles: TerrainNode[]; changed: Map<string, TerrainNode>; planted: WorldNode[]; removed: Set<string>; dabs: Vec3Mm[]; startHeight: number; isLift: boolean };

/// Найбільше за один дотик, коли сила повна: пагорб росте помітно, але не стрибком.
const FULL_RAISE_MM = 900;
const NO_LAND = "Під пензлем немає землі. Додайте її в панелі «Світ».";
const OFF_LAND = "Тут мапа вже скінчилась, далі лише краєвид. Землю можна продовжити в панелі «Світ».";

/// Один мазок — один крок скасування, скільки б плиток він не зачепив.
export class BrushTool implements EditorTool {
  private center: Vec3Mm | null = null;
  private slopeStart: Vec3Mm | null = null;
  private stroke: Stroke | null = null;
  private above: { document: unknown; ids: ReadonlySet<string> } = { document: null, ids: new Set() };

  constructor(private readonly editor: WorldEditor, private readonly id: BrushId) {}

  get hint() {
    const { terrain, plants } = this.editor.state.options;
    if (this.id === "paint") return "Ведіть пензлем по землі, щоб змінити покриття.";
    if (this.id === "plants" && plants.mode === "grow") return "Ведіть пензлем по землі. Трава й квіти зʼявляться, щойно ви відпустите.";
    if (this.id === "plants") return plants.mode === "erase" ? "Ведіть пензлем, щоб прибрати дерева, кущі й каміння. Меблі й бочки лишаться." : "Ведіть пензлем, щоб розсипати вибране. Дерева стануть гаєм: гуща посередині, кущі й молодняк скраю. Стежку пензель обминає.";
    if (terrain.mode === "slope") return "Протягніть від нижньої точки до верхньої або натисніть обидві.";
    if (terrain.mode === "flatten" && terrain.level !== null) return `Земля стане рівно на висоті ${formatExactFeet(terrain.level)}.`;
    if (terrain.mode === "flatten") return "Земля вирівняється до висоти, з якої ви почали мазок.";
    return "Ведіть пензлем по землі. З клавішею Shift «Підняти» й «Опустити» міняються місцями.";
  }

  hover = (spot: ScreenSpot | null, _grip: Grip) => {
    this.center = spot && this.findGround(spot);
    if (this.slopeStart) this.editor.showGesture(this.buildSlope());
  };

  tap = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    if (!this.center) return this.editor.notify(this.editor.document.nodes.some(isTerrain) ? OFF_LAND : NO_LAND, true);
    if (!this.isSlope) {
      this.start(this.center, grip);
      return this.finishStroke();
    }
    if (this.slopeStart) this.placeSlope();
    else this.slopeStart = this.center;
  };

  dragStart = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    if (!this.center) return false;
    if (this.isSlope) this.slopeStart ??= this.center;
    else this.start(this.center, grip);
    return true;
  };

  dragMove = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    if (this.stroke && this.center) this.follow(this.center, grip);
  };

  dragEnd = (spot: ScreenSpot, grip: Grip) => {
    this.dragMove(spot, grip);
    if (this.isSlope) this.placeSlope();
    else this.finishStroke();
  };

  cancel = () => {
    const had = !!this.stroke || !!this.slopeStart;
    this.stroke = null;
    this.slopeStart = null;
    this.editor.showGesture(null);
    return had;
  };

  refresh = () => this.cancel();

  draw = (ink: EditorInk) => {
    const { center, slopeStart } = this;
    if (!center) return;
    const tiles = this.stroke?.tiles ?? this.listTiles();
    const findY = (x: number, z: number) => (findGroundHeight(tiles, x, z) ?? center[1]) + 40;
    if (slopeStart) return ink.line([slopeStart, center], { width: 3 });
    const color = this.id === "plants" && this.editor.state.options.plants.mode === "erase" ? INK.bad : INK.main;
    if (this.isGrowing) this.stroke?.dabs.forEach((dab) => ink.ring(dab, this.radius, findY, { color: INK.quiet, width: 1 }));
    ink.ring(center, this.radius, findY, { color });
    if (this.id !== "terrain") return;
    ink.label(center, formatExactFeet(findGroundHeight(tiles, center[0], center[2]) ?? center[1]));
    ink.ring(center, this.radius * Math.max(0.05, this.editor.state.options.terrain.hardness), findY, { color: INK.quiet, width: 1 });
  };

  private get isSlope() { return this.id === "terrain" && this.editor.state.options.terrain.mode === "slope"; }
  private get level() { const { mode, level } = this.editor.state.options.terrain; return this.id === "terrain" && mode === "flatten" ? level : null; }
  private get isGrowing() { return this.id === "plants" && this.editor.state.options.plants.mode === "grow"; }
  private get radius() { return this.editor.state.options[this.id].radius; }
  private listTiles = () => this.editor.shownNodes.filter((node): node is TerrainNode => isTerrain(node) && !node.isLocked);

  /// Пензель бачить лише землю: дах над нею йому не заважає.
  private findGround(spot: ScreenSpot): Vec3Mm | null {
    const { document } = this.editor;
    if (this.above.document !== document) this.above = { document, ids: new Set(document.nodes.filter((node) => !isTerrain(node)).map(({ id }) => id)) };
    return this.editor.eye.findSurface(spot, this.above.ids);
  }

  private start(center: Vec3Mm, grip: Grip) {
    this.stroke = { tiles: this.listTiles(), changed: new Map(), planted: [], removed: new Set(), dabs: [], startHeight: this.level ?? center[1], isLift: false };
    this.dab(center, grip);
  }

  private follow(center: Vec3Mm, grip: Grip) {
    const stroke = this.stroke!;
    const step = this.radius * (this.isGrowing ? 0.5 : this.id === "plants" ? 1.4 : 0.35);
    const from = stroke.dabs.at(-1)!;
    const away = findFlatDistanceMm(from, center);
    for (let walked = step; walked <= away; walked += step) {
      const share = walked / away;
      this.dab([Math.round(from[0] + (center[0] - from[0]) * share), Math.round(from[1] + (center[1] - from[1]) * share), Math.round(from[2] + (center[2] - from[2]) * share)], grip);
    }
  }

  private dab(center: Vec3Mm, { isShift }: Grip) {
    const stroke = this.stroke!;
    const { options } = this.editor.state;
    stroke.dabs.push(center);
    if (this.isGrowing) take(stroke, growTerrain(stroke.tiles, { ...options.plants.growth, waters: listWaters(this.editor.document.nodes), area: { center, radius: this.radius } }));
    else if (this.id === "plants") this.plant(stroke, center);
    else {
      const { mode, radius, hardness, strength, peak } = options.terrain;
      const actual = isShift && mode === "raise" ? "lower" : isShift && mode === "lower" ? "raise" : mode;
      const isLift = actual === "raise" || actual === "lower" || actual === "mountain";
      const force = this.level !== null ? 1000 : actual === "mountain" ? peak : strength * (isLift ? FULL_RAISE_MM : 1000);
      const changed = this.id === "paint" || actual === "slope" ? paintTerrain(stroke.tiles, center, this.radius, options.paint.paint) : sculptTerrain(stroke.tiles, actual, { center, radius, hardness, strength: force }, stroke.startHeight);
      stroke.isLift ||= this.id === "terrain" && isLift;
      take(stroke, changed);
    }
    this.editor.showGesture(readStroke(stroke));
  }

  private plant(stroke: Stroke, center: Vec3Mm) {
    const { models, radius, density, seed, mode } = this.editor.state.options.plants;
    if (mode === "erase") return listPlantsWithin(this.editor.shownNodes, center, radius).forEach((id) => stroke.removed.add(id));
    const isThicket = models.some(isTree);
    const standing = [...this.editor.document.nodes, ...(isThicket ? [] : stroke.planted)];
    const covers = standing.filter((node) => node.kind === "water" || node.kind === "slab" || isBuildingZone(node)).map(findNodeBox);
    const isTaken = (x: number, z: number) => covers.some((cover) => isPointInBox(cover, x, z));
    const findGround = (x: number, z: number) => (isTaken(x, z) || isTrail(stroke.tiles, x, z) ? null : findGroundHeight(stroke.tiles, x, z));
    const plan = { radius, density, models, group: PLANT_GROUP, findGround, standing, buildings: listBuildings(this.editor.document.nodes) };
    const thicket = isThicket ? plantThicket({ ...plan, dabs: stroke.dabs, seed }, this.editor.makeId) : [];
    if (thicket.length) stroke.planted = thicket;
    else if (!isThicket || !stroke.planted.length) stroke.planted.push(...scatterProps({ ...plan, center, seed: seed * 7919 + stroke.dabs.length }, this.editor.makeId));
  }

  private finishStroke() {
    const { stroke, editor } = this;
    this.stroke = null;
    if (!stroke) return;
    this.dressStroke(stroke);
    const edits = readStroke(stroke);
    const after = [...stroke.changed.values()];
    if (this.id === "terrain") edits.put = [...after, ...followTerrain(editor.document.nodes, this.listTiles(), after)];
    const isDone = editor.commit(this.nameStroke(stroke), edits);
    if (this.isGrowing && !isDone && !editor.state.notice) editor.notify("Тут усе вже таке. Перевірте, де має рости: можливо, під пензлем немає такої землі.");
    if (this.id !== "plants" || this.isGrowing) return;
    if (isDone) editor.setOptions("plants", { seed: editor.state.options.plants.seed + 1 });
    else if (!editor.state.notice) editor.notify(editor.state.options.plants.mode === "erase" ? "Тут немає рослин, які можна прибрати." : "Тут немає вільного рівного місця для рослин.");
  }

  /// Круча дістає уступи, а стежка — нерівний край, щойно мазок скінчено. Наступне «Згладити» їх уже не повертає.
  private dressStroke(stroke: Stroke) {
    const before = this.listTiles();
    const dressed = stroke.isLift ? carveLedges(before, stroke.tiles, this.editor.state.options.terrain.radius) : this.id === "paint" ? trimPath(before, stroke.tiles, this.editor.state.options.paint.paint) : null;
    if (dressed) take(stroke, dressed.filter((tile, index) => tile !== before[index]));
  }

  private nameStroke(stroke: Stroke): string {
    if (this.id === "paint") return "Покриття землі";
    if (this.isGrowing) return nameGrowth(this.editor.state.options.plants.growth);
    if (this.id === "terrain") return `Рельєф: ${SCULPT_NAMES[this.editor.state.options.terrain.mode].toLowerCase()}`;
    return stroke.removed.size ? `Прибрано: ${countPlants(stroke.removed.size)}` : `Посаджено: ${countPlants(stroke.planted.length)}`;
  }

  private buildSlope(): NodeEdits | null {
    const { slopeStart, center } = this;
    if (!slopeStart || !center) return null;
    const { radius, hardness } = this.editor.state.options.terrain;
    return { put: slopeTerrain(this.listTiles(), slopeStart, center, radius, hardness) };
  }

  private placeSlope() {
    const edits = this.buildSlope();
    const { editor } = this;
    this.cancel();
    if (edits?.put?.length) editor.commit("Рельєф: схил", { put: [...edits.put, ...followTerrain(editor.document.nodes, this.listTiles(), edits.put.filter(isTerrain))] });
  }
}

export const nameGrowth = ({ biome, density }: ToolOptions["plants"]["growth"]) => (density === 0 ? "Земля без рослин" : biome === "keep" ? "Густота рослин" : `Рослини: ${GROWTH_NAMES[biome].toLocaleLowerCase("uk")}`);

function take(stroke: Stroke, changed: readonly TerrainNode[]) {
  for (const tile of changed) stroke.changed.set(tile.id, tile);
  stroke.tiles = stroke.tiles.map((tile) => stroke.changed.get(tile.id) ?? tile);
}

const countPlants = (count: number) => countWords(count, "рослину", "рослини", "рослин");
const readStroke = ({ changed, planted, removed }: Stroke): NodeEdits => ({ put: [...changed.values(), ...planted], remove: [...removed] });
