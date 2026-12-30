import type { PropNode, SlabNode, TerrainNode, WaterNode, WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import { buildRoom } from "@/rules/world3d/edit/building";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { planFall } from "@/rules/world3d/edit/fall-course";
import { findNodeBox, isPointInBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import { cutSlab } from "@/rules/world3d/edit/openings";
import { toFlat, type FlatPoint } from "@/rules/world3d/edit/outline";
import { digPond, findShoreLevel, listCoveredPonds, measureDeepest, strewPondRocks, type PondPlan } from "@/rules/world3d/edit/pond";
import { digCourse, planRiver, type RiverCourse } from "@/rules/world3d/edit/river-course";
import { fillRiver, findRiverMarks, finishRedig, type Redig } from "@/rules/world3d/edit/river-redig";
import { dressRiverSource, RIVER_GROUP } from "@/rules/world3d/edit/river-source";
import { traceRiverBanks } from "@/rules/world3d/edit/riverbed";
import { findGroundHeight, findTopGround, levelTerrain } from "@/rules/world3d/edit/terrain-brush";
import { trimBuilding } from "@/rules/world3d/edit/trim";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { nameFreeGroup } from "../editor-actions";
import { formatExactFeet, KIND_NAMES, ZONE_NAMES } from "../editor-names";
import { INK, type EditorInk } from "../editor-ink";
import type { EditorTool, Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";
import { drawAim, findAim, findMarks, findScreenCenter, isOnBuilt, isOnTerrain, isTerrain } from "./aim";
import { labelAtHand, PathDraft } from "./path-draft";

export type AreaToolId = "room" | "slab" | "water" | "cut" | "zone" | "block";

const LEAST_SIDE: Record<AreaToolId, number> = { room: 1500, slab: 300, water: 500, cut: 500, zone: 600, block: 100 };
const FLOOR_LIFT_MM = 60;
const FALL_THICK_MM = 500;
const MOST_BED_MM = 1500;
/// Менше за цю частку обраної глибини майстер помітить, тож кажемо йому справжню.
const HONEST_DEPTH = 0.85;
const ZONE_BELOW_MM = 300;
const [LEAST_BANK_MM, MOST_BANK_MM] = [50, 10_000];
const LABELS: Record<AreaToolId, string> = { room: "Кімната", slab: "Перекриття", water: "Рідина", cut: "Виїмка", zone: "Зона", block: "Блок" };
const RIVER_CUT = "Річка не тече вгору, тож лягла лише там, де земля сходить донизу. Щоб провести її крізь пагорб, спершу прокопайте його пензлем «Опустити».";
const DRY_FALL = "Водоспаду тут нізвідки або нікуди падати. Проведіть річку через край урвища мазком «Річка», і він зʼявиться сам.";
const LEFT_BRIDGE = "Міст над старим руслом лишився на місці: він замкнений, стоїть не на берегах, або нове русло його не перетинає.";
const REDIG_HINT = "Перекопуєте русло: проведіть нову лінію, і вона замінить стару. Передумали — натисніть Escape або візьміть інший інструмент.";
const RECT_HINT = "Протягніть від кута до кута.";

/// Усе, що малюють прямокутником: кімната, перекриття, вода, виїмка, зона, блок.
export class AreaTool implements EditorTool {
  private readonly path: PathDraft;
  private corner: Vec3Mm | null = null;
  private warning: string | null = null;
  /// Береги майбутнього русла: сама вода лежить нижче за ще не вибрану землю, і її не видно.
  private banks: Vec3Mm[][] = [];
  /// Звідки веде портал чи спуск: чекає, поки обведуть, куди.
  private first: ZoneNode | null = null;
  /// Старе русло, яке заступить наступний мазок.
  private old: Redig | null = null;

  constructor(private readonly editor: WorldEditor, private readonly id: AreaToolId) {
    this.path = new PathDraft(editor);
  }

  get hint() {
    if (this.isFree) return "Натискайте кути кімнати. Перший кут замкне стіни.";
    if (this.isHole) return `${RECT_HINT} Проріз зʼявиться в перекритті під курсором.`;
    if (this.first) return "Тепер обведіть, куди веде: протягніть або натисніть два кути. Escape — почати спочатку.";
    if (this.old) return REDIG_HINT;
    return this.isPair ? `${RECT_HINT} Спершу обведіть, звідки, потім — куди.` : RECT_HINT;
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

  /// Малюють протягуванням: клік потрібен лише для другого кута чи наступної точки.
  yieldsClick = () => !this.isFree && !this.corner && !this.first;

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

  /// Нова лінія бере глибину й рівень старої: майстер змінює шлях, а не воду.
  redig(river: WaterNode) {
    const old = fillRiver(this.editor.document.nodes, river);
    const ground = findGroundHeight(old.filled, river.at[0], river.at[2]);
    this.editor.setOptions("water", { style: "river", isDug: true, depth: river.size[1], ...(ground !== null && { bank: Math.min(MOST_BANK_MM, Math.max(LEAST_BANK_MM, Math.round(ground - river.at[1]))) }) });
    this.old = old;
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
    const had = this.corner ?? this.first ?? this.old;
    if (!this.corner) this.first = this.old = null;
    this.dropCorner();
    return this.path.clear() || had !== null;
  };

  refresh = () => {
    if (this.first?.use !== this.editor.state.options.zone.use) this.first = null;
    const { style, isDug } = this.editor.state.options.water;
    if (style !== "river" || !isDug) this.old = null;
    if (this.isFree) this.editor.showGesture(null);
    else this.show();
  };

  draw = (ink: EditorInk) => {
    if (this.isFree) return this.path.draw(ink, true);
    const { corner, first, path: { aim } } = this;
    if (first) {
      const box = findNodeBox(first);
      ink.box(box);
      ink.label(box.center, "Звідки");
      if (aim) ink.line([box.center, aim.point], { color: INK.good, dash: [8, 6] });
    }
    if (aim) drawAim(ink, this.editor, aim);
    if (!corner || !aim) return;
    const corners = listCorners(corner, aim.point).map(([x, z]): Vec3Mm => [x, corner[1], z]);
    ink.line(corners, { isClosed: true, fill: "rgba(196,181,253,0.14)", color: this.isTooSmall(corner, aim.point) ? INK.bad : INK.main });
    for (const bank of this.banks) ink.line(bank, { color: INK.bright });
    const deep = this.id === "cut" ? `, глибина ${formatExactFeet(this.editor.state.options.cut.depth)}` : "";
    labelAtHand(ink, this.editor, aim.point, `${formatExactFeet(Math.abs(aim.point[0] - corner[0]))} × ${formatExactFeet(Math.abs(aim.point[2] - corner[2]))}${deep}`);
  };

  get isDrawing() { return this.corner !== null || this.path.points.length > 0; }
  private get isFree() { return this.id === "room" && this.editor.state.options.room.shape === "free"; }
  private get isHole() { return this.id === "slab" && this.editor.state.options.slab.mode === "hole"; }
  private get isPair() { return this.id === "zone" && ["portal", "descent"].includes(this.editor.state.options.zone.use); }
  private isTooSmall = (from: Vec3Mm, to: Vec3Mm) => Math.min(Math.abs(to[0] - from[0]), Math.abs(to[2] - from[2])) < LEAST_SIDE[this.id];

  private start(point: Vec3Mm) {
    this.corner = point;
    this.editor.wake();
  }

  private dropCorner() {
    this.corner = null;
    this.path.aim = null;
    this.editor.showGesture(this.first && { put: [this.first] });
    this.editor.store.setState({ hint: this.hint });
  }

  private show() {
    this.banks = [];
    const { corner, path: { aim } } = this;
    this.editor.showGesture(corner && aim && !this.isTooSmall(corner, aim.point) ? this.build(corner, aim.point, false) : this.first && { put: [this.first] });
  }

  private place(from: Vec3Mm, to: Vec3Mm) {
    const { editor } = this;
    if (this.isTooSmall(from, to)) return editor.notify(`Замало місця: кожен бік має бути не менший за ${formatExactFeet(LEAST_SIDE[this.id])}.`, true);
    this.warning = null;
    const edits = this.build(from, to, true);
    const start = this.isPair && !this.first ? edits?.put?.find((node) => node.kind === "zone") : null;
    const label = this.isHole ? "Проріз" : this.first ? ZONE_NAMES[this.first.use] : this.old ? "Нове русло" : LABELS[this.id];
    this.first = start ?? null;
    this.dropCorner();
    if (start) return;
    if (!edits) return editor.notify("Тут немає перекриття, у якому можна зробити проріз, або прорізи перетинаються.", true);
    this.commit(edits, label);
  }

  private commit(edits: NodeEdits, label = LABELS[this.id]) {
    const { editor } = this;
    if (!editor.commit(label, edits)) return;
    if (this.old) {
      this.old = null;
      editor.store.setState({ hint: this.hint });
    }
    if (this.warning) editor.notify(this.warning);
    /// Зони без вибору не видно зовсім: у неї немає власної моделі.
    if (this.id === "zone") return editor.selectPlaced();
    const group = this.id === "room" ? edits.put?.find((node) => node.kind === "zone")?.group : null;
    if (group) editor.setOptions("building", { group });
  }

  private build(from: Vec3Mm, to: Vec3Mm, isFinal: boolean): NodeEdits | null {
    const outline = listCorners(from, to);
    if (this.id === "room") return this.buildRoom(outline, toFlat(from), from[1], isFinal);
    const [width, depth] = [Math.abs(to[0] - from[0]), Math.abs(to[2] - from[2])];
    const center: Vec3Mm = [Math.round((from[0] + to[0]) / 2), from[1], Math.round((from[2] + to[2]) / 2)];
    if (this.isHole) return this.buildHole(center, width, depth);
    const { isDug, style, bank: above } = this.editor.state.options.water;
    if (this.id === "water" && style === "river") return this.buildRiver(from, to, isFinal);
    if (this.id === "water" && style === "fall" && isDug) {
      const fall = this.buildFall(toFlat(center), [width, depth], isFinal);
      if (fall) return fall;
      this.warning = DRY_FALL;
    }
    const isPit = this.id === "water" && isDug;
    const isShoreFound = isPit && style !== "fall" && this.editor.state.workLevel === "auto";
    const area = { center: toFlat(center), size: [width, depth] as FlatPoint };
    const waters = isPit && style !== "fall" ? this.listWaters() : [];
    const level = isShoreFound ? findShoreLevel(this.listTiles(), waters, { ...area, y: from[1], above }) : from[1];
    const node = this.buildNode([center[0], level, center[2]], width, depth);
    if (this.first && node.kind === "zone") return { put: joinZones(this.first, node) };
    return { put: [node, ...(isPit && isFinal ? this.digPit(outline, level, width, depth) : [])], ...(isShoreFound && { remove: listCoveredPonds(waters, area) }) };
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
      case "water": {
        const { style, isDug, depth: deep, bank } = options.water;
        return { ...base, kind: "water", at: [x, isDug ? y - bank : y + FLOOR_LIFT_MM, z], size: [width, deep, depth], style };
      }
      case "cut": {
        /// На схилі яма починається від найвищої землі: інакше вище за перший кут лишався б дерн.
        const rise = findTopGround(this.editor.document.nodes.filter(isTerrain), [x, y, z], width, depth) - y;
        return { ...base, kind: "cut", at: [x, y - options.cut.depth, z], size: [width, options.cut.depth + rise + ZONE_BELOW_MM, depth], name: KIND_NAMES.cut };
      }
      case "block": return { ...base, kind: "block", at: [x, y, z], size: [width, options.block.height, depth], material: options.block.material, shape: options.block.shape };
      default: {
        const { use, height, name, scene } = options.zone;
        return { ...base, kind: "zone", at: [x, y - ZONE_BELOW_MM, z], size: [width, height + ZONE_BELOW_MM, depth], use, ...(name.trim() && { name: name.trim().slice(0, 80) }), ...(use === "exit" && scene !== null && { target: { scene } }) };
      }
    }
  }

  private buildRoom(outline: readonly FlatPoint[], from: FlatPoint, y: number, isFinal: boolean): NodeEdits {
    const { editor } = this;
    const { options: { room, wall }, document } = editor.state;
    const { bulge: _, ...walls } = wall;
    const name = room.name.trim() || "Будівля";
    const edits = buildRoom(document, { outline, y, walls, floor: room.floor === "none" ? null : room.floor, name, group: nameFreeGroup(editor)(name) }, editor.makeId);
    /// Кут прилипає до сітки й на схилі висить над землею: тому питаємо, чи під ним не споруда, а не чи він точно на землі.
    const isOnLand = isOnTerrain(editor, [from[0], y, from[1]]) || (editor.state.workLevel === "auto" && !isOnBuilt(editor, [from[0], y, from[1]]));
    const isRaisedOnGround = room.isLevelled && isFinal && isOnLand;
    if (!isRaisedOnGround) return edits;
    const tiles = this.listTiles();
    const level = levelTerrain(tiles, outline, y);
    const dressed = trimBuilding(tiles.map((tile) => level.find(({ id }) => id === tile.id) ?? tile), outline);
    return { ...edits, put: [...(edits.put ?? []), ...dressed.filter((tile, index) => tile !== tiles[index])] };
  }

  /// Річка тече туди, куди її вели; через урвище вона сама стає водоспадом.
  private buildRiver(from: Vec3Mm, to: Vec3Mm, isFinal: boolean): NodeEdits {
    const { isDug, depth: deep, bank, swing } = this.editor.state.options.water;
    const old = this.findOld();
    const tiles = old?.filled ?? (isDug ? this.listTiles() : []);
    const course = planRiver(tiles, old ? old.rest.filter(({ style }) => style !== "fall") : isDug ? this.listWaters() : [], { from: toFlat(from), to: toFlat(to), y: from[1], above: isDug ? bank : -FLOOR_LIFT_MM, deep, ...(isDug && { swing, isUneven: true }) });
    if (isDug) this.banks = course.reaches.flatMap((reach) => traceRiverBanks(reach).map((bankLine) => bankLine.map(([x, z]): Vec3Mm => [x, reach.surface + bank, z])));
    if (course.isCut) this.warning = RIVER_CUT;
    const dug = isFinal && isDug ? digCourse(tiles, course) : null;
    if (!old) return { put: [...this.layRiver(tiles, dug, course, this.layWaters(course, deep)), ...(dug ?? [])] };
    const { put, remove, left } = finishRedig(old, course, dug);
    if (left.length) this.warning = [this.warning, LEFT_BRIDGE].filter(Boolean).join(" ");
    return { put: [...this.layRiver(tiles, dug, course, this.layWaters(course, deep, findRiverMarks(old.river)), remove), ...put], remove };
  }

  /// Вода й каміння, під яким вона починається, — одна група: разом вибираються й разом зникають.
  private layRiver(tiles: readonly TerrainNode[], dug: readonly TerrainNode[] | null, course: RiverCourse, waters: WaterNode[], removed: readonly string[] = []): WorldNode[] {
    if (!dug) return waters;
    const { document: { nodes, settings }, makeId } = this.editor;
    const { group = nameFreeGroup(this.editor)(RIVER_GROUP), level, isSecret } = waters[0];
    const land = tiles.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile);
    const source = dressRiverSource(land, nodes.filter(({ id }) => !removed.includes(id)), course, settings.isUnderground, makeId, { group, ...(level && { level }), ...(isSecret && { isSecret }) });
    return source.length ? [...waters.map((water) => ({ group, ...water })), ...source] : waters;
  }

  /// Поки проводять лінію, світ могли змінити, а стару річку прибрати.
  private findOld(): Redig | null {
    const { nodes } = this.editor.document;
    if (!this.old || this.old.nodes === nodes) return this.old;
    const river = nodes.find((node): node is WaterNode => node.kind === "water" && node.id === this.old?.river[0].id);
    this.old = river ? fillRiver(nodes, river) : null;
    return this.old;
  }

  /// Водоспад сам дотягує річку до урвища; висота в налаштуваннях йому не потрібна.
  private buildFall(center: FlatPoint, size: FlatPoint, isFinal: boolean): NodeEdits | null {
    const { depth, bank: above } = this.editor.state.options.water;
    const [tiles, deep] = [this.listTiles(), Math.min(depth, MOST_BED_MM)];
    const course = planFall(tiles, this.listWaters(), { center, size, deep, above });
    return course && this.layCourse(tiles, course, deep, isFinal);
  }

  private layCourse(tiles: TerrainNode[], course: RiverCourse, deep: number, isFinal: boolean): NodeEdits {
    return { put: [...this.layWaters(course, deep), ...(isFinal ? digCourse(tiles, course) : [])] };
  }

  private layWaters({ reaches, falls, yaw }: RiverCourse, deep: number, marks?: Partial<WaterNode>): WaterNode[] {
    const lay = ([x, z]: FlatPoint, y: number, size: Vec3Mm, style: WaterNode["style"]): WaterNode => ({ id: this.editor.makeId("water"), kind: "water", at: [x, y, z], yaw, size, style, ...(marks ?? findMarks(this.editor, [x, y, z])) });
    const put = reaches.map(({ center, size, surface }) => lay(center, surface, yaw % 180 ? [size[1], deep, size[0]] : [size[0], deep, size[1]], "river"));
    put.push(...falls.map(({ center, bottom, width, height }) => lay(center, bottom, [width, height, FALL_THICK_MM], "fall")));
    return put;
  }

  private buildHole(center: Vec3Mm, width: number, depth: number): NodeEdits | null {
    const box: NodeBox = { center, size: [width, 1, depth], yaw: 0 };
    const under = this.editor.shownNodes.filter((node): node is SlabNode => node.kind === "slab" && Math.abs(node.at[1] - center[1]) < 500 && isPointInBox(findNodeBox(node), center[0], center[2]));
    const cut = under.sort((a, b) => b.at[1] - a.at[1]).map((slab) => cutSlab(slab, box)).find((slab) => slab !== null);
    return cut ? { put: [cut] } : null;
  }

  /// Береги сходять до дна всередині обведеного, тож вода не висить над схилом. Чаша під водоспадом пряма, решта води лежить нерівно.
  private digPit(outline: readonly FlatPoint[], y: number, width: number, depth: number): WorldNode[] {
    const { style, depth: deep, bank: above } = this.editor.state.options.water;
    const [left, near] = outline[0];
    const center: FlatPoint = [left + width / 2, near + depth / 2];
    const tiles = this.listTiles();
    if (style !== "fall" && style !== "river") {
      const plan: PondPlan = { center, size: [width, depth], y, above, deep, style, isInCave: this.editor.document.settings.isUnderground };
      const dug = digPond(tiles, plan);
      const real = measureDeepest(dug, plan);
      if (real < deep * HONEST_DEPTH) this.warning = `Найглибше місце — ${formatExactFeet(Math.max(0, real))}, бо берег пологий. Щоб було глибше, обведіть ширше.`;
      return plan.isInCave ? [...dug, ...strewPondRocks(tiles.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile), this.listBoulders(), plan, this.editor.makeId)] : dug;
    }
    const bank = Math.min(width / 3, depth / 3, 1500);
    const bottom = outline.map(([x, z]): FlatPoint => [center[0] + (x - center[0]) * (1 - (bank * 2) / width), center[1] + (z - center[1]) * (1 - (bank * 2) / depth)]);
    return levelTerrain(tiles, bottom, y - above - deep, 0, bank);
  }

  private listBoulders = () => this.editor.document.nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "boulder");
  private listTiles = () => this.editor.document.nodes.filter(isTerrain);
  private listWaters = () => this.editor.document.nodes.filter((node): node is WaterNode => node.kind === "water" && node.style !== "fall");
}

/// Портал працює в обидва боки, тож його другий бік — теж портал. Зі спуску не повертаються: там лише місце прибуття.
function joinZones(first: ZoneNode, { name: _, ...second }: ZoneNode): ZoneNode[] {
  const title = (first.name ?? ZONE_NAMES[first.use]).slice(0, 60);
  const end: ZoneNode = first.use === "portal" ? { ...second, name: `${title}: другий бік` } : { ...second, use: "note", name: `${title}: місце прибуття` };
  return [{ ...first, target: { zone: end.id } }, end];
}

const listCorners = ([ax, , az]: Vec3Mm, [bx, , bz]: Vec3Mm): FlatPoint[] => {
  const [left, right, near, far] = [Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz)];
  return [[left, near], [right, near], [right, far], [left, far]];
};
