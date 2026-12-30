import { isLand, EMPTY_RUNTIME, WORLD_LIMITS, type WaterNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { findRuinTrouble } from "@/rules/world3d/edit/wall-load";
import { isWallWhole, parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { applyEdits, applyStep, buildStep, isSameValue, makeRandomId, sortNodes, type NodeEdits, type WorldStep } from "@/rules/world3d/edit/document";
import { dropBlockedStep, EMPTY_JOURNAL, recordStep, redoStep, undoStep, type Journal } from "@/rules/world3d/edit/journal";
import { findBounds } from "@/rules/world3d/edit/node-box";
import { followLinks } from "@/rules/world3d/edit/follow-links";
import { followLights } from "@/rules/world3d/edit/lights";
import { followRoof } from "@/rules/world3d/edit/roofs";
import { listSnapAnchors, snapPoint, type Snapped } from "@/rules/world3d/edit/snap";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { findSeeingArm } from "@/rules/world3d/camera-height";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { WorldHudState } from "../session/world-hud-store";
import type { WorldSession } from "../session/world-session";
import type { ScreenSpot } from "../session/world-picker";
import { readDraft } from "./draft-client";
import { DraftSync } from "./draft-sync";
import { EditorEye } from "./editor-eye";
import { EditorInk } from "./editor-ink";
import { countWords } from "./editor-names";
import { openSceneView } from "./scene-view";
import { isRoofShown, leaveShown } from "./shown-nodes";
import { fitBetweenPanels, type FreeArea } from "./framing";
import { EditorPointer } from "./editor-pointer";
import { createEditorStore, type EditorState, type EditorStore, type ToolId, type ToolOptions } from "./editor-store";
import type { EditorTool } from "./editor-tool";
import { openTool } from "./tools";
import { AreaTool } from "./tools/area-tool";
import { LinkTool } from "./tools/link-tool";
import { LookTool } from "./tools/look-tool";
import { SampleTool } from "./tools/sample-tool";
import { findHookMate } from "./tools/mount";

const LEVEL_MARGIN_MM = 300;
const FLOOR_REACH_MM = 700;
const NOTICE_MS = 6000;
/// Ділянка, що вміщує кімнату 30×25 футів із запасом на стіни.
const PLOT_RADIUS_M = 7;
/// Частка неба, що сягає закритих кімнат: у грі там темно, а будувати наосліп не можна.
const WORK_LIGHT = 0.5;
/// Під землею гра вже бере повітря печери цілим, а воно майже чорне: до першого ліхтаря його множимо, однаково для скелі й залів. Лампи ставлять у слабшому, щоб бачити їхнє справжнє сяйво.
const CAVE_WORK_LIGHT = { build: 24, lamps: 8 };
export const LOCKED_NOTICE = "Обʼєкт замкнено. Відімкніть його у властивостях або в дереві сцени.";

const OUTSIDE_NOTICE = `Далі світ не тягнеться: межа — ${WORLD_LIMITS.reachMm / 1000} м від центру мапи в кожен бік і ${WORLD_LIMITS.heightMm / 1000} м угору чи вниз.`;
const isBeyondWorld = ([x, y, z]: Vec3Mm) => Math.max(Math.abs(x), Math.abs(z)) > WORLD_LIMITS.reachMm || Math.abs(y) > WORLD_LIMITS.heightMm;

const countOpenings = (node: WorldNode | null | undefined) => (node?.kind === "wall" ? node.openings.length : 0);
/// Новий отвір — теж нова річ, хоча стіна під ним стара.
const listPlaced = ({ changes }: WorldStep) => changes.filter(({ before, after }) => after && (!before || countOpenings(after) > countOpenings(before))).map(({ id }) => id);

/// Документ чернетки на екрані: кожна правка — один крок, який видно одразу, можна скасувати й не можна загубити.
/// Нова сцена з шаблону має лише ґрунт і зону входу.
const isUntouched = (node: WorldNode) => isLand(node) || (node.kind === "zone" && node.use === "entrance");

export class WorldEditor {
  readonly store: EditorStore;
  readonly sync: DraftSync;
  readonly eye: EditorEye;
  readonly makeId = makeRandomId;
  tool: EditorTool;
  private waiting: EditorTool | null = null;
  private readonly ink: EditorInk;
  private readonly pointer: EditorPointer;
  private journal: Journal = EMPTY_JOURNAL;
  private zones: readonly WorldNode[] = [];
  private gesture: NodeEdits | null = null;
  private workArea: HTMLElement | null = null;
  private frame = 0;
  private noticeTimer = 0;
  private readonly gameLight = { deep: 0, air: 0 };
  private shownLight: { deep: number; air: number } | null = null;
  private readonly forgetMode: () => void;

  static async open(session: WorldSession): Promise<WorldEditor> {
    const editor = new WorldEditor(session, await readDraft(session.context.world));
    const { returned, broken } = await editor.sync.recover();
    const story = [
      returned && `Повернули ${countWords(returned, "незбережену правку", "незбережені правки", "незбережених правок")} з минулого разу. Не потрібно — скасуйте.`,
      broken && `${countWords(broken, "правка", "правки", "правок")} з минулого разу пошкоджено, їх не повернути. Перегляньте, чого бракує.`,
    ].filter(Boolean).join(" ");
    if (story) editor.notify(story, broken > 0);
    return editor;
  }

  private constructor(readonly session: WorldSession, first: Awaited<ReturnType<typeof readDraft>>) {
    const { nodes, settings, draftRevision, publishedRevision, versions } = first;
    session.stage.rig.isBuilding = true;
    this.store = createEditorStore({ settings, nodes: sortNodes(nodes.map(({ doc }) => doc)) }, { save: "saved", saveTrouble: null, conflicts: [], settingsConflict: null, draftRevision, publishedRevision, versions });
    this.sync = new DraftSync({
      userId: session.context.readView().myUserId, world: session.context.world, first, readDocument: () => this.document,
      takeMerged: this.takeMerged,
      onStatus: (status) => this.store.setState(status),
    });
    this.eye = new EditorEye(session);
    this.tool = openTool("select", this);
    this.pointer = new EditorPointer(this);
    const drawView = openSceneView(this);
    this.ink = new EditorInk(session, (ink) => {
      if (!this.state.isRehearsing) drawView(ink);
      if (!this.state.isRehearsing || this.state.tool === "measure") this.tool.draw?.(ink);
    });
    session.takeTool(this.pointer);
    this.store.setState({ hint: this.tool.hint });
    this.forgetMode = session.context.hud.subscribe(this.followCamera);
    this.showDocument();
  }

  get state(): EditorState { return this.store.getState(); }
  get document(): WorldDocument { return this.state.document; }
  /// Приховане лише для майстра не ловить ні клік, ні прилипання.
  get shownNodes(): readonly WorldNode[] { return leaveShown(this, this.document.nodes); }
  listSelected = (): WorldNode[] => this.findNodes(this.state.selection);
  findNodes(ids: readonly string[]): WorldNode[] {
    const wanted = new Set(ids);
    return this.document.nodes.filter(({ id }) => wanted.has(id));
  }
  findNode = (id: string | null) => this.document.nodes.find((node) => node.id === id) ?? null;

  /// false — крок не прийнято або він нічого не міняє; тимчасовий вигляд у будь-якому разі прибрано.
  commit(label: string, edits: NodeEdits): boolean {
    const { nodes } = this.document;
    const full = followRoof(nodes, followLinks(nodes, followLights(nodes, edits)), this.makeId);
    const step = this.state.isRehearsing || typeof full === "string" ? null : buildStep(this.document, label, full);
    const trouble = typeof full === "string" ? full : step && this.findTrouble(step);
    if (!step || trouble) {
      this.showGesture(null);
      if (trouble) this.notify(trouble, true);
      return false;
    }
    this.notify(null);
    this.journal = recordStep(this.journal, step);
    this.adopt(applyStep(this.document, step));
    const placed = listPlaced(step);
    if (placed.length) this.store.setState({ placed });
    return true;
  }

  selectPlaced() {
    /// Ліхтар із гаком — одна річ: вибираємо світло, бо яскравість і назва в нього.
    const nodes = this.findNodes(this.state.placed).filter((node, _, { length }) => length !== 2 || node.kind !== "prop" || !findHookMate(this, node));
    const [first] = nodes;
    this.chooseTool("select");
    this.select(nodes.map(({ id }) => id), (nodes.length === 1 && first.kind === "wall" && first.openings.at(-1)?.id) || null);
  }

  undo = () => this.move("past");
  redo = () => this.move("future");

  /// Жест показує справжню геометрію, але без перерахунку світла: він коштує третину секунди на млині.
  showGesture(edits: NodeEdits | null) {
    if (!edits && !this.gesture) return;
    this.gesture = edits && followLights(this.document.nodes, edits);
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      const { stage, sync } = this.session;
      const nodes = this.gesture ? leaveShown(this, applyEdits(this.document, this.gesture).nodes) : this.shownNodes;
      stage.world.show(nodes, sync.snapshot.runtime, this.gesture !== null);
      stage.cutaway.show(nodes, stage.world.findPart, sync.snapshot.runtime);
      this.wake();
    });
  }

  wake = () => this.session.wake();

  notify(text: string | null, isError = false) {
    clearTimeout(this.noticeTimer);
    this.store.setState({ notice: text ? { text, isError } : null });
    if (text) this.noticeTimer = window.setTimeout(() => this.store.setState({ notice: null }), NOTICE_MS);
  }

  select(ids: readonly string[], openingId: string | null = null) {
    const { selection, openingId: known, panel } = this.state;
    if (known === openingId && isSameValue(selection, ids)) return;
    if (this.state.isLinking) this.returnTool();
    this.store.setState({ selection: ids, openingId, ...(ids.length && panel && panel !== "tree" && { panel: "tool" }) });
    this.wake();
  }

  chooseTool(tool: ToolId) {
    const { placed } = this.state;
    this.notify(null);
    if (!this.keepDrawing()) return;
    this.tool.cancel?.();
    this.showGesture(null);
    this.tool = openTool(tool, this);
    const hadRoofs = isRoofShown(this.state);
    if (tool !== this.state.tool) this.store.setState({ left: this.state.selection, roofs: null });
    this.store.setState({ tool, panel: this.state.panel && "tool", hint: this.tool.hint, reading: null, canFinish: false, ...(tool !== "select" && { selection: [], openingId: null }) });
    if (isRoofShown(this.state) === hadRoofs) this.applyWorkView();
    else this.showDocument();
    if (tool === "select" && this.state.placed !== placed) this.selectKept();
  }

  /// Інший інструмент не викидає намальоване. false — добудувати не вийшло: лишаємось, щоб виправити чи скасувати.
  private keepDrawing(): boolean {
    if (!this.tool.isDrawing) return true;
    this.tool.finish?.();
    return !(this.tool.isDrawing && this.state.canFinish && this.state.notice?.isError);
  }

  /// З кімнати беремо самі стіни: тоді висота править усі разом.
  private selectKept() {
    const nodes = this.findNodes(this.state.placed), walls = nodes.filter((node) => node.kind === "wall");
    this.select((walls.length ? walls : nodes).map(({ id }) => id));
  }

  startSampling = () => this.borrow(new SampleTool(this), { isSampling: true });
  startLinking = (sourceId: string) => this.borrow(new LinkTool(this, sourceId), { isLinking: true, canFinish: this.findNode(sourceId)?.kind === "prop" });

  startRedigging = (river: WaterNode) => {
    this.chooseTool("water");
    const tool = new AreaTool(this, "water");
    this.tool = tool;
    tool.redig(river);
    this.store.setState({ hint: tool.hint });
  };

  startLooking = () => this.borrow(new LookTool(this), { isLooking: true });

  /// Піпетка й вказування цілі працюють поверх інструмента в руках: він чекає й повертається.
  private borrow(tool: EditorTool, mode: Partial<EditorState>) {
    if (this.waiting) return;
    this.tool.cancel?.();
    this.waiting = this.tool;
    this.tool = tool;
    this.store.setState({ ...mode, hint: tool.hint });
    this.wake();
  }

  returnTool() {
    if (!this.waiting) return;
    this.tool = this.waiting;
    this.waiting = null;
    this.store.setState({ isSampling: false, isLinking: false, isLooking: false, canFinish: false, hint: this.tool.hint });
    this.wake();
  }

  setOptions<Id extends ToolId>(tool: Id, patch: Partial<ToolOptions[Id]>) {
    const { options } = this.state;
    const hadRoofs = isRoofShown(this.state);
    this.store.setState({ options: { ...options, [tool]: { ...options[tool], ...patch } } });
    if (isRoofShown(this.state) !== hadRoofs) this.showDocument();
    if (this.state.tool === tool) {
      /// Вид сходів міняє сам жест: клік чи проведена лінія.
      if (tool === "stairs" && "kind" in patch) {
        this.tool.cancel?.();
        this.tool = openTool(tool, this);
      }
      this.tool.refresh?.();
      this.store.setState({ hint: this.tool.hint });
      this.wake();
    }
  }

  changeShown(shown: Partial<Pick<EditorState, "hidden" | "isolation" | "roofs">>) {
    this.store.setState(shown);
    this.showDocument();
  }

  /// Обраний рівень тримає і погляд, і площину будівництва.
  chooseLevel(workLevel: string) {
    this.store.setState({ workLevel });
    const { navigator, stage } = this.session;
    const floor = this.findFloor();
    if (navigator.mode !== "top") navigator.setMode(floor === null ? "free" : "level", null);
    navigator.isLevelChosen = floor !== null;
    const { x, z } = stage.rig.want.target;
    if (floor !== null) navigator.lookAt([Math.round(x * 1000), floor, Math.round(z * 1000)]);
    this.applyWorkView();
    this.tool.refresh?.();
  }

  findFloor(): number | null {
    const level = this.document.settings.levels.find(({ id }) => id === this.state.workLevel);
    return level ? level.fromMm + LEVEL_MARGIN_MM : null;
  }

  /// Куди стане нове: на поверхню під курсором або на підлогу обраного рівня, навіть якщо її ще нема.
  findPlace(spot: ScreenSpot, ignored?: ReadonlySet<string>): Vec3Mm | null {
    const floor = this.findFloor();
    if (floor === null) return this.eye.findSurface(spot, ignored) ?? this.eye.findOnPlane(spot, 0);
    const point = this.eye.findOnPlane(spot, floor);
    const surface = point && this.session.stage.space.listSurfaces(point[0], point[2]).filter((entry) => !ignored?.has(entry.supportId) && Math.abs(entry.y - floor) <= FLOOR_REACH_MM).sort((a, b) => b.y - a.y)[0];
    return point && surface ? [point[0], Math.round(surface.y), point[2]] : point;
  }

  snap(point: Vec3Mm, { from, isFree = false, ignored, reachMm }: { from?: Vec3Mm; isFree?: boolean; ignored?: ReadonlySet<string>; reachMm?: number } = {}): Snapped {
    const nodes = ignored ? this.shownNodes.filter(({ id }) => !ignored.has(id)) : this.shownNodes;
    const reach = reachMm ?? Math.min(700, Math.max(120, this.session.stage.rig.now.distance * 14));
    return snapPoint(point, { stepFeet: this.state.stepFeet, anchors: isFree ? [] : listSnapAnchors(nodes, point[1]), reachMm: reach, from, isFree });
  }

  focusOn(nodes: readonly WorldNode[]) {
    const bounds = findBounds(nodes);
    if (!bounds) return;
    const { min, max } = bounds;
    const [x, z] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
    const radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2000;
    this.turnToSee([x, (min[1] + max[1]) / 2, z], radius);
    this.frameBall([x, min[1], z], radius);
  }

  /// Під землею ближню скелю і так зрізано, а над нею камера, що стала в гору, вилітає вгору й губить предмет.
  private turnToSee([x, y, z]: Vec3Mm, radius: number) {
    const { rig, world } = this.session.stage;
    if (world.isUnderground) return;
    const target = { x: x / 1000, y: y / 1000, z: z / 1000 };
    const { yaw, pitch } = findSeeingArm(world.ground.findHeight, { target, yaw: rig.want.yaw, pitch: rig.want.pitch, distance: Math.max(9, radius * 4) }, radius);
    rig.look({ yaw, pitch });
  }

  /// Панелі щойно стали на місце: показуємо ділянку для роботи там, куди майстер уже дивився. Хто вже дивиться всередину дому, лишається там: відліт повернув би дах.
  startWork(workArea: HTMLElement) {
    if (!this.workArea && this.document.nodes.every(isUntouched)) this.chooseTool("room");
    this.workArea = workArea;
    const { navigator, stage } = this.session;
    const [x, z] = [stage.rig.want.target.x * 1000, stage.rig.want.target.z * 1000];
    if (navigator.mode !== "top") navigator.setMode("free", null);
    const isInsideHall = this.session.context.hud.getState().isLookingIn && !!navigator.findCenteredHall();
    if (isInsideHall) return this.wake();
    this.frameBall([x, findGroundHeight(this.document.nodes.filter((node) => node.kind === "terrain"), x, z) ?? 0, z], PLOT_RADIUS_M);
  }

  /// Просвіт між панелями в пікселях полотна.
  findFreeArea(): FreeArea {
    const { host, readSize } = this.session.context;
    const [whole, free] = [host.getBoundingClientRect(), this.workArea?.getBoundingClientRect()];
    return free?.width && free.height ? { left: free.left - whole.left, top: free.top - whole.top, width: free.width, height: free.height } : { left: 0, top: 0, ...readSize() };
  }

  private frameBall([x, y, z]: Vec3Mm, radius: number) {
    const { stage: { rig }, context: { host }, navigator } = this.session;
    const screen = { width: host.clientWidth, height: host.clientHeight };
    const area = this.findFreeArea();
    if (!area.width || !area.height) return navigator.lookAt([Math.round(x), Math.round(y), Math.round(z)], { distance: radius * 3.2 });
    const { target, distance } = fitBetweenPanels([x / 1000, y / 1000, z / 1000], radius, { ...rig.want, fov: rig.camera.fov, screen, area });
    navigator.lookAt([Math.round(target[0] * 1000), Math.round(y), Math.round(target[2] * 1000)], { distance });
    this.wake();
  }

  rehearse(isRehearsing: boolean) {
    if (isRehearsing && !this.keepDrawing()) return;
    this.store.setState({ isRehearsing, selection: [], openingId: null });
    this.chooseTool(isRehearsing ? "measure" : "select");
    if (isRehearsing) this.setOptions("measure", { mode: "route" });
    this.showDocument();
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.noticeTimer);
    this.tool.cancel?.();
    cancelAnimationFrame(this.frame);
    this.pointer.dispose();
    this.session.stage.rig.isBuilding = false;
    this.session.stage.isCaveShown = null;
    this.ink.dispose();
    this.sync.stop();
    this.session.takeTool(null);
    this.forgetMode();
    this.session.stage.shared.uDeep.value = this.gameLight.deep;
    this.session.stage.scene.environmentIntensity = this.gameLight.air;
    this.session.stage.cutaway.isWhole = false;
    this.session.stage.cutaway.show([], this.session.stage.world.findPart);
    this.session.showPreview(null);
  }

  /// Ні гравець, ні герой не мають бачити того, що редактор показує лише для зручності.
  isWorking = () => !this.state.isRehearsing && this.session.context.hud.getState().cameraMode !== "eyes";

  private followCamera = (now: WorldHudState, before: WorldHudState) => {
    const hasChangedEyes = (now.cameraMode === "eyes") !== (before.cameraMode === "eyes");
    if (hasChangedEyes && (this.document.settings.isUnderground || !isRoofShown(this.state))) this.showDocument();
    else this.applyWorkView();
  };

  /// «Усі поверхи» — здалеку будівля ціла, зблизька кімната відкривається, як у грі, крім інструментів даху; обраний поверх — розріз. Під землею навскіс розріз завжди: інакше ближча скеля затуляє печеру.
  private applyWorkView = () => {
    const { stage, context } = this.session;
    const { shared: { uDeep }, scene, cutaway } = stage;
    const { cameraMode, isLookingIn } = context.hud.getState();
    const isOpenedUpClose = isLookingIn && this.state.tool !== "roof" && this.state.tool !== "building";
    const { isUnderground } = this.document.settings;
    if (uDeep.value !== this.shownLight?.deep) this.gameLight.deep = uDeep.value;
    if (scene.environmentIntensity !== this.shownLight?.air) this.gameLight.air = scene.environmentIntensity;
    const isWorking = this.isWorking();
    /// Гора над печерою — це її дах: з пензлем «Печера» чи без «Дахів» видно, що всередині.
    stage.isCaveShown = isWorking ? this.state.tool === "cave" || !isRoofShown(this.state) : null;
    cutaway.isWhole = cameraMode === "eyes" || (isWorking && this.findFloor() === null && !isOpenedUpClose && (!isUnderground || cameraMode === "top"));
    const { deep, air } = isWorking ? this.findWorkLight(isUnderground) : { deep: 0, air: 1 };
    uDeep.value = Math.max(this.gameLight.deep, deep);
    scene.environmentIntensity = this.gameLight.air * air;
    this.shownLight = { deep: uDeep.value, air: scene.environmentIntensity };
    this.wake();
  };

  private findWorkLight(isUnderground: boolean): { deep: number; air: number } {
    const isPlacingLamps = this.state.tool === "light";
    if (isUnderground) return { deep: 1, air: isPlacingLamps ? CAVE_WORK_LIGHT.lamps : CAVE_WORK_LIGHT.build };
    return { deep: isPlacingLamps ? 0 : WORK_LIGHT, air: 1 };
  }

  private adopt(document: WorldDocument) {
    this.gesture = null;
    this.replace(document);
    this.sync.touch();
  }

  private replace(document: WorldDocument) {
    const known = new Set(document.nodes.map(({ id }) => id));
    const { selection, openingId } = this.state;
    const kept = selection.filter((id) => known.has(id));
    const placed = this.state.placed.filter((id) => known.has(id));
    const hasOpening = kept.length === 1 && document.nodes.some((node) => node.id === kept[0] && node.kind === "wall" && node.openings.some(({ id }) => id === openingId));
    this.store.setState({
      document, placed, selection: kept.length === selection.length ? selection : kept, openingId: hasOpening ? openingId : null, problems: null,
      undo: this.journal.past.at(-1)?.label ?? null, redo: this.journal.future[0]?.label ?? null,
    });
    this.showDocument();
  }

  private takeMerged = (document: WorldDocument, changed: readonly string[], stepLabel?: string) => {
    if (changed.length) this.tool.cancel?.();
    this.gesture = null;
    const kept = new Set(document.nodes.map(({ id }) => id));
    const step = stepLabel ? buildStep(this.document, stepLabel, { put: document.nodes, remove: this.document.nodes.filter(({ id }) => !kept.has(id)).map(({ id }) => id), settings: document.settings }) : null;
    if (step) this.journal = recordStep(this.journal, step);
    this.replace(document);
  };

  private move(from: "past" | "future") {
    if (this.state.isRehearsing) return;
    if (this.tool.cancel?.()) return;
    this.notify(null);
    const moved = (from === "past" ? undoStep : redoStep)(this.journal, this.document);
    this.journal = moved.blocked.length ? dropBlockedStep(this.journal, from) : moved.journal;
    if (moved.blocked.length) this.notify("Відтоді це змінили в іншій вкладці або інший майстер, тож крок не чіпаємо. Наступне скасування візьме попередній.", true);
    if (moved.step) this.adopt(moved.document);
    else this.replace(this.document);
  }

  private findTrouble(step: WorldStep): string | null {
    const added = step.changes.filter(({ before, after }) => !before && after).length - step.changes.filter(({ after }) => !after).length;
    if (this.document.nodes.length + added > WORLD_LIMITS.nodes) return `У сцені вже ${this.document.nodes.length} обʼєктів, а межа — ${WORLD_LIMITS.nodes}. Обʼєднайте дрібне або винесіть частину в іншу сцену.`;
    if (step.changes.some(({ before, after }) => before?.isLocked && (!after || after.isLocked))) return LOCKED_NOTICE;
    if (step.settings && step.settings.after.levels.length > WORLD_LIMITS.levels) return `У світі вже ${WORLD_LIMITS.levels} поверхів — це межа. Приберіть зайвий у «Світі» або будуйте на наявному.`;
    const ruinTrouble = findRuinTrouble(this.document, step);
    if (ruinTrouble) return ruinTrouble;
    if (step.changes.some(({ after }) => after?.kind === "wall" && !isWallWhole(after))) return "Отвори не вміщуються в таку стіну. Спершу зменште, посуньте або приберіть зайвий отвір.";
    if (step.changes.some(({ after }) => after && isBeyondWorld(after.at))) return OUTSIDE_NOTICE;
    const isBroken = step.changes.some(({ after }) => after && !parseWorldNode(after)) || (step.settings && !parseWorldSettings(step.settings.after));
    return isBroken ? "Такий розмір або місце вийшли за межі світу. Спробуйте менше значення." : null;
  }

  private showDocument() {
    const { state: { document, isRehearsing }, shownNodes: nodes } = this;
    const shown = isRehearsing ? projectWorldForPlayer(document, EMPTY_RUNTIME).document : nodes === document.nodes ? document : { ...document, nodes: [...nodes] };
    const zones = shown.nodes.filter((node) => node.kind === "zone" && node.use === "interior");
    const { stage } = this.session;
    /// Розріз памʼятає, до якої будівлі належить стіна, і сам не помічає, що будівля щойно зʼявилася.
    if (!isSameValue(zones, this.zones)) stage.cutaway.show([], stage.world.findPart);
    this.zones = zones;
    this.session.showPreview(shown);
    this.applyWorkView();
  }
}
