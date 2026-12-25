import type { SlabNode, TerrainNode, WorldNode } from "@/rules/world3d/nodes";
import { buildRoom } from "@/rules/world3d/edit/building";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { findNodeBox, isPointInBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import { cutSlab } from "@/rules/world3d/edit/openings";
import { toFlat, type FlatPoint } from "@/rules/world3d/edit/outline";
import { levelTerrain } from "@/rules/world3d/edit/terrain-brush";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { nameFreeGroup } from "../editor-actions";
import { formatExactFeet, KIND_NAMES } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { drawAim, findAim, findMarks, findScreenCenter, isOnTerrain, isTerrain } from "./aim";
import { findMiddle, PathDraft } from "./path-draft";

export type AreaToolId = "room" | "slab" | "water" | "cut" | "zone" | "block";

const LEAST_SIDE: Record<AreaToolId, number> = { room: 1500, slab: 300, water: 500, cut: 500, zone: 600, block: 100 };
const FLOOR_LIFT_MM = 60;
const ZONE_BELOW_MM = 300;
const WATER_BELOW_BANK_MM = 150;
const RIM_POINTS = 40;
const LABELS: Record<AreaToolId, string> = { room: "Кімната", slab: "Перекриття", water: "Вода", cut: "Виїмка", zone: "Зона", block: "Блок" };
const RECT_HINT = "Протягніть від кута до кута або натисніть два кути.";

/// Усе, що малюють прямокутником: кімната, перекриття, вода, виїмка, зона, блок.
export class AreaTool implements EditorTool {
  private readonly path: PathDraft;
  private corner: Vec3Mm | null = null;

  constructor(private readonly editor: WorldEditor, private readonly id: AreaToolId) {
    this.path = new PathDraft(editor);
  }

  get hint() {
    if (this.isFree) return "Натискайте кути кімнати; натисніть перший кут або «Готово», щоб замкнути стіни.";
    if (this.isHole) return `${RECT_HINT} Проріз зʼявиться в перекритті під курсором.`;
    return RECT_HINT;
  }

  hover = (spot: ScreenSpot | null, grip: Grip) => {
    if (this.isFree) return this.path.follow(spot, grip);
    this.path.aim = spot && findAim(this.editor, spot, { ...grip, isShift: false }, this.corner ?? undefined);
    this.show();
  };

  tap = (spot: ScreenSpot, grip: Grip) => {
    if (this.isFree) {
      const outcome = this.path.tap(spot, grip);
      if (outcome === "closed" || outcome === "done") this.finish();
      return;
    }
    this.hover(spot, grip);
    const point = this.path.aim?.point;
    if (!point) return;
    if (this.corner) this.place(this.corner, point);
    else this.start(point);
  };

  dragStart = (spot: ScreenSpot, grip: Grip) => {
    if (this.isFree) return false;
    if (!this.corner) {
      this.hover(spot, grip);
      if (!this.path.aim) return false;
      this.start(this.path.aim.point);
    }
    return true;
  };

  dragMove = this.hover;

  dragEnd = (spot: ScreenSpot, grip: Grip) => {
    this.hover(spot, grip);
    if (this.corner && this.path.aim) this.place(this.corner, this.path.aim.point);
  };

  press = (event: KeyboardEvent) => event.code === "Backspace" && this.path.back();

  /// Той самий прямокутник числами: від початого кута або посередині екрана.
  addByNumbers(widthMm: number, depthMm: number) {
    const center = findScreenCenter(this.editor);
    const from: Vec3Mm = this.corner ?? this.editor.snap([center[0] - widthMm / 2, center[1], center[2] - depthMm / 2]).point;
    this.place(from, [from[0] + Math.round(widthMm), from[1], from[2] + Math.round(depthMm)]);
  }

  finish = () => {
    if (!this.isFree) return;
    const { path, editor } = this;
    if (path.points.length < 3) return editor.notify("Для кімнати потрібні щонайменше три кути.", true);
    const problem = path.findProblem(true);
    if (problem) return editor.notify(problem.text, true);
    const [outline, y] = [path.points.map(toFlat), path.points[0][1]];
    this.cancel();
    this.commit(this.buildRoom(outline, outline[0], y, true));
  };

  cancel = () => {
    const had = this.corner !== null;
    this.corner = null;
    this.path.aim = null;
    this.editor.showGesture(null);
    return this.path.clear() || had;
  };

  refresh = () => (this.isFree ? this.editor.showGesture(null) : this.show());

  draw = (ink: EditorInk) => {
    if (this.isFree) return this.path.draw(ink, true);
    const { corner, path: { aim } } = this;
    if (aim) drawAim(ink, this.editor, aim);
    if (!corner || !aim) return;
    const corners = listCorners(corner, aim.point).map(([x, z]): Vec3Mm => [x, corner[1], z]);
    ink.line(corners, { isClosed: true, fill: "rgba(196,181,253,0.14)", color: this.isTooSmall(corner, aim.point) ? INK.bad : INK.main });
    ink.label(findMiddle(corners[0], corners[1]), formatExactFeet(Math.abs(aim.point[0] - corner[0])));
    ink.label(findMiddle(corners[1], corners[2]), formatExactFeet(Math.abs(aim.point[2] - corner[2])));
  };

  private get isFree() { return this.id === "room" && this.editor.state.options.room.shape === "free"; }
  private get isHole() { return this.id === "slab" && this.editor.state.options.slab.mode === "hole"; }
  private isTooSmall = (from: Vec3Mm, to: Vec3Mm) => Math.min(Math.abs(to[0] - from[0]), Math.abs(to[2] - from[2])) < LEAST_SIDE[this.id];

  private start(point: Vec3Mm) {
    this.corner = point;
    this.editor.wake();
  }

  private show() {
    const { corner, path: { aim } } = this;
    this.editor.showGesture(corner && aim && !this.isTooSmall(corner, aim.point) ? this.build(corner, aim.point, false) : null);
  }

  private place(from: Vec3Mm, to: Vec3Mm) {
    const { editor } = this;
    if (this.isTooSmall(from, to)) return editor.notify(`Замало місця: кожен бік має бути не менший за ${formatExactFeet(LEAST_SIDE[this.id])}.`, true);
    const edits = this.build(from, to, true);
    this.cancel();
    if (!edits) return editor.notify("Тут немає перекриття, у якому можна зробити проріз, або прорізи перетинаються.", true);
    this.commit(edits);
  }

  private commit(edits: NodeEdits) {
    const { editor } = this;
    const label = this.isHole ? "Проріз" : LABELS[this.id];
    if (!editor.commit(label, edits)) return;
    const group = this.id === "room" ? edits.put?.find((node) => node.kind === "zone")?.group : null;
    if (group) editor.setOptions("building", { group });
  }

  private build(from: Vec3Mm, to: Vec3Mm, isFinal: boolean): NodeEdits | null {
    const outline = listCorners(from, to);
    if (this.id === "room") return this.buildRoom(outline, toFlat(from), from[1], isFinal);
    const [width, depth] = [Math.abs(to[0] - from[0]), Math.abs(to[2] - from[2])];
    const center: Vec3Mm = [Math.round((from[0] + to[0]) / 2), from[1], Math.round((from[2] + to[2]) / 2)];
    if (this.isHole) return this.buildHole(center, width, depth);
    const node = this.buildNode(center, width, depth);
    const isPit = isFinal && this.id === "water" && this.editor.state.options.water.isDug;
    return { put: [node, ...(isPit ? this.digPit(outline, from[1], width, depth) : [])] };
  }

  private buildNode([x, y, z]: Vec3Mm, width: number, depth: number): WorldNode {
    const { options, workLevel } = this.editor.state;
    const base = { id: this.editor.makeId(this.id === "room" ? "zone" : this.id), yaw: 0, ...(this.id !== "zone" && this.id !== "cut" && findMarks(this.editor, [x, y, z])) };
    switch (this.id) {
      case "slab": {
        const { mode, material, thickness } = options.slab;
        const top = workLevel !== "auto" ? y : y + (isOnTerrain(this.editor, [x, y, z]) ? FLOOR_LIFT_MM : thickness);
        return { ...base, kind: "slab", at: [x, top, z], size: [width, thickness, depth], material, holes: [], ...(mode === "round" && { isRound: true }) };
      }
      case "water": return { ...base, kind: "water", at: [x, options.water.isDug ? y - WATER_BELOW_BANK_MM : y + FLOOR_LIFT_MM, z], size: [width, options.water.depth, depth], style: options.water.style };
      case "cut": return { ...base, kind: "cut", at: [x, y - options.cut.depth, z], size: [width, options.cut.depth + ZONE_BELOW_MM, depth], name: KIND_NAMES.cut };
      case "block": return { ...base, kind: "block", at: [x, y, z], size: [width, options.block.height, depth], material: options.block.material, shape: options.block.shape };
      default: {
        const { use, height, name } = options.zone;
        return { ...base, kind: "zone", at: [x, y - ZONE_BELOW_MM, z], size: [width, height + ZONE_BELOW_MM, depth], use, ...(name.trim() && { name: name.trim().slice(0, 80) }) };
      }
    }
  }

  private buildRoom(outline: readonly FlatPoint[], from: FlatPoint, y: number, isFinal: boolean): NodeEdits {
    const { editor } = this;
    const { options: { room, wall }, document } = editor.state;
    const { bulge: _, ...walls } = wall;
    const name = room.name.trim() || "Будівля";
    const edits = buildRoom(document, { outline, y, walls, floor: room.floor === "none" ? null : room.floor, name, group: nameFreeGroup(editor)(name) }, editor.makeId);
    const isRaisedOnGround = room.isLevelled && isFinal && isOnTerrain(editor, [from[0], y, from[1]]);
    return isRaisedOnGround ? { ...edits, put: [...(edits.put ?? []), ...levelTerrain(this.listTiles(), outline, y)] } : edits;
  }

  private buildHole(center: Vec3Mm, width: number, depth: number): NodeEdits | null {
    const box: NodeBox = { center, size: [width, 1, depth], yaw: 0 };
    const under = this.editor.shownNodes.filter((node): node is SlabNode => node.kind === "slab" && Math.abs(node.at[1] - center[1]) < 500 && isPointInBox(findNodeBox(node), center[0], center[2]));
    const cut = under.sort((a, b) => b.at[1] - a.at[1]).map((slab) => cutSlab(slab, box)).find((slab) => slab !== null);
    return cut ? { put: [cut] } : null;
  }

  /// Береги сходять до дна всередині контуру, тож вода не висить над схилом. Русло річки пряме, а ставок, болото й лава лежать овалом.
  private digPit(outline: readonly FlatPoint[], y: number, width: number, depth: number) {
    const bank = Math.min(width / 3, depth / 3, 1500);
    const [center, inner] = [[(outline[0][0] + outline[2][0]) / 2, (outline[0][1] + outline[2][1]) / 2], [1 - (bank * 2) / width, 1 - (bank * 2) / depth]];
    const { style, depth: deep } = this.editor.state.options.water;
    const isStraight = style === "river" || style === "fall";
    const rim = isStraight ? outline : Array.from({ length: RIM_POINTS }, (_, index): FlatPoint => {
      const angle = (index / RIM_POINTS) * Math.PI * 2;
      return [center[0] + (Math.cos(angle) * width) / 2, center[1] + (Math.sin(angle) * depth) / 2];
    });
    const bottom = rim.map(([x, z]): FlatPoint => [center[0] + (x - center[0]) * inner[0], center[1] + (z - center[1]) * inner[1]]);
    const tiles = this.listTiles();
    const banks = isStraight ? tiles : raiseBanks(tiles, outline, y, bank);
    const dug = levelTerrain(banks, bottom, y - WATER_BELOW_BANK_MM - deep, 0, bank);
    return banks.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile).filter((tile) => !tiles.includes(tile));
  }

  private listTiles = () => this.editor.document.nodes.filter(isTerrain);
}

/// Вода прямокутна, а ставок овальний: роги ховає берег, тож нижчу землю під ними підсипаємо, а вищу не чіпаємо.
const raiseBanks = (tiles: readonly TerrainNode[], outline: readonly FlatPoint[], y: number, fade: number) => {
  const level = levelTerrain(tiles, outline, y, 0, fade);
  return tiles.map((tile) => {
    const flat = level.find(({ id }) => id === tile.id);
    return flat?.heights.some((height, index) => height > tile.heights[index]) ? { ...tile, heights: tile.heights.map((height, index) => Math.max(height, flat.heights[index])) } : tile;
  });
};

const listCorners = ([ax, , az]: Vec3Mm, [bx, , bz]: Vec3Mm): FlatPoint[] => {
  const [left, right, near, far] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)];
  return [[left, near], [right, near], [right, far], [left, far]];
};
