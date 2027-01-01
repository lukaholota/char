import { Vector3 } from "three";
import type { AreaCast } from "@/lib/components/game/area-cast";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { listEntranceSpots } from "@/rules/world3d/inspect";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { WorldDocument } from "@/rules/world3d/nodes";
import { isInsideVolume } from "@/rules/world3d/space";
import { listLootThings } from "@/rules/world3d/loot";
import { listWorldThings, type WorldThing } from "@/rules/world3d/things";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { GameSessionView } from "@/server/db/game-sessions";
import { readNewcomer, rememberGpuLoss, type WorldRef } from "../../world-client";
import { noteWorldAction, noteWorldFailure, noteWorldRoute, noteWorldShown } from "../../world-usage";
import { ActorCrew, toVec3Mm } from "../actors/actor-crew";
import { forgetHeroAssets, loadHeroAssets } from "../actors/hero-figure";
import { listWorldPeople } from "../actors/people";
import type { Graphics } from "../graphics-presets";
import { WorldStage } from "../world-stage";
import { openSound } from "../sound/open-sound";
import { openExtensions } from "./extensions";
import { WorldAim } from "./world-aim";
import type { PointerTool, WorldBase, WorldContext, WorldExtension } from "./world-extension";
import { WorldHands } from "./world-hands";
import type { WorldHudStore } from "./world-hud-store";
import { findCaster, findOwnHeroKey } from "./find-caster";
import { LateEffects } from "./late-effects";
import type { Thrift } from "./frame-budget";
import { WorldInput } from "./world-input";
import { WorldLoop } from "./world-loop";
import { findSpotMm, WorldNavigator } from "./world-navigator";
import { WorldPicker, type ScreenSpot } from "./world-picker";
import { WorldSync } from "./world-sync";

export type SessionProps = {
  host: HTMLElement; overlay: HTMLElement; view: GameSessionView; world: WorldRef; snapshot: WorldSnapshot; hud: WorldHudStore; graphics: Graphics; isAuto: boolean; onFail(message: string): void;
  /// Світ перебудовано під іншу графіку: людина в ньому вже була, тож героїв наново не вводимо.
  isReturning?: boolean;
};

const START_YAW = 0.55;
const START_ASIDE = 0.35;
const OFF_MIDDLE_MM = 6000;
const START_DISTANCE = 17;
const LIGHT_LOST = "Відеокарта закрила світ — таке буває, коли памʼяті обмаль. Стан сцени збережено, увійдіть знову.";
const NO_WEBGL = "Цей пристрій або браузер не може показати 3D-світ. Решта кімнати працює як завжди.";

/// Звук, люди й шейдери разом тримали б сторінку понад пів секунди: кожен крок іде окремо.
const letPageBreathe = () => new Promise((resolve) => setTimeout(resolve));

/// Один вхід у світ: складає сцену, людей, камеру й керування, а на виході прибирає все до останньої текстури.
export class WorldSession {
  readonly hands: WorldHands;
  readonly navigator: WorldNavigator;
  readonly aim: WorldAim;
  readonly crew: ActorCrew;
  readonly sync: WorldSync;
  private readonly base: WorldBase;
  /// Складається за кілька кроків у openParts, до першого показу сцени.
  context!: WorldContext;
  private readonly effects: LateEffects;
  private readonly input: WorldInput;
  private readonly picker: WorldPicker;
  private readonly resizing: ResizeObserver;
  private readonly offTargets: () => void;
  private extensions: WorldExtension[] = [];
  private readonly parts: { dispose(): void }[] = [];
  private tool: PointerTool | null = null;
  private preview: WorldDocument | null = null;
  private loop: WorldLoop | null = null;
  private view: GameSessionView;
  private things: readonly WorldThing[] = [];
  private fixtures: readonly WorldThing[] = [];
  private size = { width: 1, height: 1 };
  private scale = 1;
  private shownKey: unknown = "";
  private isDisposed = false;
  private hasAskedEnter = false;
  private readonly wind = new Vector3();

  /// null — вхід скасовано, поки світ готувався; усе вже створене прибрано.
  static async open(props: SessionProps, isCurrent: () => boolean): Promise<WorldSession | null> {
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    props.host.prepend(canvas);
    let stage: WorldStage;
    try {
      stage = new WorldStage(canvas, props.graphics);
    } catch {
      canvas.remove();
      noteWorldFailure("no_webgl");
      props.onFail(NO_WEBGL);
      return null;
    }
    let session: WorldSession | null = null;
    const { document: world, runtime } = props.snapshot;
    try {
      if (await stage.prepare(isCurrent, world ? { document: world, runtime } : undefined)) {
        /// Втрату під час підготовки ще нікому було почути: без цього гравець побачив би чорне полотно.
        if (stage.renderer.getContext().isContextLost()) reportGpuLoss(props);
        else {
          session = new WorldSession(props, canvas, stage);
          await letPageBreathe();
          if (await session.openParts(isCurrent)) {
            session.fillScene();
            await session.effects.loadStanding();
            await letPageBreathe();
            await stage.settle();
          }
          if (isCurrent()) {
            session.start();
            return session;
          }
        }
      }
    } catch (error) {
      if (isCurrent()) {
        reportFailure(error);
        noteWorldFailure("assembly");
        props.onFail("Світ не вдалося зібрати. Спробуйте ще раз.");
      }
    }
    if (session) session.dispose();
    else {
      stage.dispose();
      canvas.remove();
    }
    return null;
  }

  private constructor(private readonly props: SessionProps, private readonly canvas: HTMLCanvasElement, readonly stage: WorldStage) {
    const { host, overlay, view, world, hud } = props;
    this.view = view;
    stage.isMaster = view.myRole === "GM";
    this.hasAskedEnter = props.isReturning ?? false;
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.crew = new ActorCrew({ stage, overlay, isCalm, isEconomy: props.graphics.profile === "economy", wake: () => this.wake() });
    this.sync = new WorldSync({
      ref: world, first: props.snapshot,
      onSnapshot: (snapshot, document) => this.show(snapshot, document),
      onTrouble: (trouble) => hud.setState({ trouble }),
      onMoved: noteWorldRoute,
      onClosed: (message) => { noteWorldFailure("closed"); props.onFail(message); },
    });
    this.navigator = new WorldNavigator({
      stage, crew: this.crew, overlay, storageKey: `world3d:look:${view.myUserId}:${world.sceneId}`,
      onMode: (cameraMode) => hud.setState({ cameraMode }), onLevel: (levelMm) => hud.setState({ levelMm }), onLookIn: (isLookingIn) => hud.setState({ isLookingIn }),
    });
    this.picker = new WorldPicker(stage, this.crew, () => this.things);
    this.aim = new WorldAim({ stage, sceneId: world.sceneId, listActors: this.crew.list, readScene: () => ({ zones: hud.getState().zones, turnKey: this.sync.snapshot.turn?.key ?? null, isGm: this.view.myRole === "GM" }), onCard: (aim) => { hud.setState({ aim }); this.paintTargets(); } });
    this.hands = new WorldHands({
      stage, crew: this.crew, picker: this.picker, navigator: this.navigator, aim: this.aim, sync: this.sync, hud, host, overlay, isCalm,
      findOwnKey: this.findOwnKey, listThings: () => this.things, readSize: () => this.size,
      readNewcomer: (key, signal) => readNewcomer(world, key, signal), dressHeroes: () => this.dressHeroes(), wake: () => this.wake(),
    });
    this.input = new WorldInput(host, this.buildHandlers());
    this.base = {
      stage, crew: this.crew, navigator: this.navigator, picker: this.picker, sync: this.sync, hud, host, overlay, world, quality: props.view.world?.hasFullEffects === false ? "light" : stage.quality, isCalm,
      readView: () => this.view, readSize: () => this.size, findOwnKey: this.findOwnKey, wake: this.wake,
    };
    this.effects = new LateEffects(this.base);
    this.offTargets = useMapTargetingStore.subscribe(() => this.paintTargets());
    this.resizing = new ResizeObserver(() => this.fit());
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      if (this.isDisposed) return;
      reportGpuLoss(props);
    });
  }

  showPeople(view: GameSessionView) {
    this.view = view;
    this.crew.showPeople(listWorldPeople(view));
    this.extensions.forEach((extension) => extension.showPeople?.(view));
    this.hands.refresh();
    this.wake();
  }

  refresh = () => void this.sync.refresh();
  wake = () => this.loop?.wake();
  limitFrames = (fps: number | null) => this.loop?.limitFrames(fps);

  /// Поки інструмент узято, дотики й клавіші спершу бачить редактор.
  takeTool(tool: PointerTool | null) {
    this.tool = tool;
    if (tool) this.hands.dropPlan();
    this.wake();
  }

  /// Майстер бачить свою чернетку замість опублікованого світу; null повертає гру.
  showPreview(document: WorldDocument | null) {
    this.preview = document;
    this.show(this.sync.snapshot, this.sync.document);
  }

  startCast(cast: AreaCast) {
    const caster = findCaster(cast.roll, this.crew, () => this.crew.find(this.findOwnKey()) ?? this.hands.findMover());
    this.hands.dropPlan();
    this.base.host.focus({ preventScroll: true });
    this.aim.start(cast, caster, this.findFirstPoint(cast, caster ? findSpotMm(caster) : null, caster?.yaw ?? 0));
    this.wake();
  }

  findOwnKey = (): string | null => findOwnHeroKey(this.view, (key) => this.crew.find(key) !== null);

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.loop?.stop();
    this.sync.stop();
    this.offTargets();
    this.resizing.disconnect();
    this.input.dispose();
    this.parts.forEach((part) => part.dispose());
    this.navigator.dispose();
    this.hands.dispose();
    this.aim.dispose();
    this.crew.dispose();
    forgetHeroAssets();
    this.stage.dispose();
    this.canvas.remove();
  }

  private async openParts(isCurrent: () => boolean): Promise<boolean> {
    if (!isCurrent()) return false;
    this.parts.unshift(this.effects);
    const sound = openSound(this.base);
    this.parts.unshift(sound);
    await letPageBreathe();
    if (!isCurrent()) return false;
    this.context = { ...this.base, effects: this.effects, sound };
    this.extensions = openExtensions(this.context);
    this.parts.unshift(...this.extensions);
    await letPageBreathe();
    return isCurrent();
  }

  private fillScene() {
    this.resizing.observe(this.props.host);
    this.fit();
    this.show(this.sync.snapshot, this.sync.document);
    this.lookAround();
  }

  private start() {
    this.draw(0.016);
    this.loop = new WorldLoop({ canSave: this.props.isAuto, fps: this.props.graphics.fps, draw: this.draw, isNeverIdle: () => this.stage.isPrecipitating, onScale: this.adapt, onReturn: this.comeBack });
    this.props.hud.setState({ phase: "ready" });
    noteWorldShown(this.props.graphics.profile);
    requestAnimationFrame(() => setTimeout(this.bringRest));
  }

  /// Перший кадр уже на екрані: веземо те, без чого він обійшовся.
  private readonly bringRest = () => {
    if (this.isDisposed) return;
    void this.effects.load();
    void this.stage.contacts?.bringPrints();
  };

  private show(snapshot: WorldSnapshot, document: WorldDocument) {
    if (this.isDisposed) return;
    const { hud } = this.props;
    const shown = this.preview ?? document;
    const shownKey = this.preview ?? `${snapshot.geometryKey}:${JSON.stringify(snapshot.runtime)}`;
    if (shownKey !== this.shownKey) {
      this.shownKey = shownKey;
      this.stage.show(shown, snapshot.runtime);
      this.fixtures = listWorldThings(shown.nodes, snapshot.runtime);
    }
    this.things = [...listLootThings(shown.nodes, snapshot.loot.items), ...this.fixtures];
    this.crew.show(snapshot.actors, listWorldPeople(this.view), snapshot.turn?.key ?? null);
    hud.setState({ actors: snapshot.actors, turn: snapshot.turn, loot: snapshot.loot, nodes: document.nodes, runtime: snapshot.runtime });
    this.extensions.forEach((extension) => extension.showWorld?.(snapshot, shown));
    this.hands.refresh();
    this.dressHeroes();
    this.enterOnce(snapshot);
    this.wake();
  }

  /// Герой чи загін сам стає біля входу під час першого відвідування.
  private enterOnce(snapshot: WorldSnapshot) {
    if (this.hasAskedEnter || this.view.isArchived) return;
    this.hasAskedEnter = true;
    const own = this.view.members.find((member) => member.userId === this.view.myUserId && member.role === "PLAYER");
    const isMissing = this.view.myRole === "GM" ? !snapshot.actors.some(({ key }) => key.startsWith("hero:")) : own !== undefined && !snapshot.actors.some(({ key }) => key === `hero:${own.heroId}`);
    if (!isMissing) return;
    void this.sync.order({ kind: "enter" }).then(async (reply) => {
      if (!reply?.ok) return;
      await this.sync.refresh();
      if (!this.isDisposed) this.lookAround();
    });
  }

  private lookAround() {
    if (this.navigator.restore()) return;
    const { underlay } = this.sync.document.settings;
    if (underlay && this.view.myRole === "GM") return this.navigator.lookOver(underlay);
    const key = this.findOwnKey() ?? this.crew.list()[0]?.key ?? null;
    const actor = this.crew.find(key);
    const entrance = this.stage.space.zones.find((zone) => zone.use === "entrance");
    /// Зона входу може починатися під землею; дивитися треба на підлогу, на яку стає загін.
    const at: Vec3Mm = actor ? findSpotMm(actor) : ((entrance && listEntranceSpots(entrance, this.stage.space, 1)[0]) ?? entrance?.at ?? [0, 0, 0]);
    this.navigator.lookFromOpenSide(at, { distance: START_DISTANCE, yaw: this.findFirstYaw(at), isInstant: true });
  }

  /// Перший кадр показує, куди йти: найбільша будівля стоїть за героєм, трохи збоку.
  private findFirstYaw([x, , z]: Vec3Mm): number {
    const [landmark] = this.stage.space.zones.filter((zone) => zone.use === "interior" && !isInsideVolume(zone, [x, zone.at[1] + 1, z])).sort((left, right) => right.size[0] * right.size[2] - left.size[0] * left.size[2]);
    /// Без будівлі чи зали загін на краю мапи дивиться в її середину, а не повз.
    const [aimX, , aimZ] = landmark?.at ?? [0, 0, 0];
    return landmark || Math.hypot(x, z) > OFF_MIDDLE_MM ? Math.atan2(x - aimX, z - aimZ) + START_ASIDE : START_YAW;
  }

  /// Легкі фігурки видно одразу; повна модель тихо приходить на зміну після першого кадру.
  private dressHeroes() {
    if (!this.crew.needsHeroAssets()) return;
    loadHeroAssets(this.stage.quality).then((assets) => {
      if (this.isDisposed) return;
      this.crew.giveHeroAssets(assets);
      this.wake();
    }).catch(() => undefined);
  }

  private readonly comeBack = () => {
    this.stage.refreshShadows();
    this.refresh();
  };

  private readonly adapt = (scale: number, thrift: Thrift) => {
    this.stage.save(thrift);
    this.scale = scale;
    this.fit();
  };

  private readonly draw = (seconds: number): boolean => {
    const { stage } = this;
    const isCameraMoving = this.navigator.update(seconds, this.input.readHeld());
    stage.rig.update(seconds);
    this.wind.set(stage.shared.uWind.value.x, 0, stage.shared.uWind.value.y);
    this.hands.update(seconds, this.wind);
    const isCrewMoving = this.crew.update(seconds, stage.rig.camera, stage.rig.now.pitch, this.size, this.wind);
    this.aim.update(seconds);
    const { target, yaw } = stage.rig.now;
    this.context.sound.setListener(target, yaw);
    const isEffectMoving = this.context.effects.update(seconds);
    const isExtraMoving = this.extensions.filter((extension) => extension.update?.(seconds)).length > 0;
    stage.render(seconds);
    return isCameraMoving || isCrewMoving || isExtraMoving || isEffectMoving || this.aim.cast !== null || this.hands.isHolding();
  };

  private fit() {
    const { clientWidth, clientHeight } = this.props.host;
    if (!clientWidth || !clientHeight) return;
    this.size = { width: clientWidth, height: clientHeight };
    const isErased = this.stage.resize(clientWidth, clientHeight, devicePixelRatio, this.scale);
    /// Новий розмір стирає полотно вже після кадру: без негайного малювання воно блимне чорним.
    if (isErased && this.loop) this.stage.render(0);
    this.wake();
  }

  private paintTargets() {
    const { targeting } = useMapTargetingStore.getState();
    const picks = targeting?.picks ?? [];
    const isPicked = (key: string) => {
      const target = this.crew.find(key)?.person.target;
      return !!target && picks.some((pick) => ("persId" in pick ? "persId" in target && pick.persId === target.persId : "creatureId" in target && pick.creatureId === target.creatureId));
    };
    const targetKeys = this.aim.cast ? this.aim.listChosen().map(({ key }) => key) : this.crew.list().map(({ key }) => key).filter(isPicked);
    this.crew.mark({ targetKeys: new Set(targetKeys) });
    this.wake();
  }

  /// Конус і лінія спершу дивляться туди, куди й той, хто чаклує; куля стає там, де зараз погляд.
  private findFirstPoint({ area }: AreaCast, from: Vec3Mm | null, yaw: number): Vec3Mm {
    if (from && (area.shape === "cone" || area.shape === "line")) return [Math.round(from[0] + Math.sin(yaw) * 4000), from[1] + 1000, Math.round(from[2] + Math.cos(yaw) * 4000)];
    return this.picker.findPoint({ x: this.size.width / 2, y: this.size.height / 2 }, this.size) ?? toVec3Mm(this.stage.rig.now.target);
  }

  private buildHandlers() {
    const { hands, navigator, picker } = this;
    const waking = <Args extends unknown[], Result>(act: (...args: Args) => Result) => (...args: Args) => { this.wake(); return act(...args); };
    return {
      tap: waking((spot: ScreenSpot) => { noteWorldAction(); if (!this.tool?.tap(spot)) hands.tap(spot); }),
      menu: waking((spot: ScreenSpot) => { if (!this.tool?.menu(spot)) hands.menu(spot); }),
      hover: waking((spot: ScreenSpot | null) => { if (!this.tool?.hover(spot)) hands.hover(spot); }),
      toolKey: waking((event: KeyboardEvent) => this.tool?.press(event.code, event) ?? false),
      dragStart: waking((spot: ScreenSpot) => this.tool?.dragStart(spot) ?? false),
      dragMove: waking((spot: ScreenSpot) => this.tool?.dragMove(spot)),
      dragEnd: waking((spot: ScreenSpot | null) => this.tool?.dragEnd(spot)),
      pan: waking((deltaX: number, deltaY: number) => { noteWorldAction(); navigator.pan(deltaX, deltaY, this.size.height); }),
      turn: waking((deltaX: number, deltaY: number) => { noteWorldAction(); navigator.turn(deltaX, deltaY); }),
      zoom: waking((factor: number, spot: { x: number; y: number }) => navigator.zoom(factor, picker.findGround(spot, this.size))),
      cycle: waking((step: number) => hands.cycle(step)),
      findClaim: waking((code: string) => (this.tool ? null : hands.findClaim(code))),
      wake: this.wake,
      press: waking((code: string, event: KeyboardEvent) => { noteWorldAction(); return hands.press(code, event); }),
    };
  }
}

function reportFailure(error: unknown) {
  console.error("world3d: не вдалося зібрати сцену", error);
}

function reportGpuLoss({ onFail }: SessionProps) {
  noteWorldFailure("gpu_lost");
  rememberGpuLoss();
  onFail(LIGHT_LOST);
}
