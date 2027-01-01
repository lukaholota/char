import { toast } from "sonner";
import { MathUtils, Vector3 } from "three";
import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { buildGroundCover, findClearView, findDeadZone, findNextLevel, findPitView, findRiseSpeed, findSmoothHeight, findSmoothRadius, LEVEL_GAP_MM, OPEN_VIEW } from "@/rules/world3d/camera-height";
import { findAimHeight, findBodyFrame } from "@/rules/world3d/camera-frame";
import { CAMERA_DISTANCE, findPanSpeed, findZoomedTilt } from "@/rules/world3d/camera-moves";
import { isInsideVolume, STEP_UP_MM } from "@/rules/world3d/space";
import { WORLD_LIMITS, type WorldNode, type WorldUnderlay, type ZoneNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import { centreInFreeArea, findFreeArea } from "../actors/label-walls";
import { isInCut } from "../build-terrain";
import type { CameraRig } from "../camera-rig";
import type { WorldStage } from "../world-stage";
import { readWholeBuildings } from "../../world-client";
import { findOpenYaw } from "./open-side";
import type { CameraMode } from "./world-hud-store";

type Held = { right: number; back: number; turn: number; rise?: number };
export type HeldLook = { yaw: number; pitch: number; distance: number };
type Props = { stage: WorldStage; crew: ActorCrew; storageKey: string; overlay?: HTMLElement; onMode(mode: CameraMode): void; onLevel(levelMm: number): void; onLookIn?(isLookingIn: boolean): void };

const TOP_PITCH = 1.484;
const DEFAULT_PITCH = 0.82;
/// Майже згори, але стіни ще мають висоту.
const OVERVIEW_PITCH = 1.25;
/// Місце на край мапи, ближчий до камери, і на верх стін.
const OVERVIEW_SPARE = 1.15;
const FOCUS_REACH = 8;
/// Герой на краю уваги не має смикати розріз туди-сюди.
const FOCUS_SLACK = 1.3;
const KNEES = 0.3;
/// Герой ближче за це до точки погляду — його камера й тримає на видноті.
const HERO_NEAR = 2;
const COMPANY_MM = 2600;
const STEP_NOISE_MM = 400;
const LEVEL_RINGS_MM = [0, 1500, 3500];
const SKY_MM = 100_000;
const SAVE_GAP_SECONDS = 1.5;
/// Зблизька майстер зазирає і в порожній дім; закривається той трохи далі, щоб дах не миготів на межі.
const [LOOK_IN_METERS, LOOK_OUT_METERS] = [20, 25];
/// Підлога на ґанку чи підклітті, на яку камера підіймається з двору; перекриття над аркою вище.
const PORCH_MM = 3000;
const LIFT = 0.9;

/// Камера гравця: будь-який ручний жест одразу забирає її в автоматики.
export class WorldNavigator {
  mode: CameraMode = "free";
  followKey: string | null = null;
  /// Нахил, до якого камера повернеться зі «Згори».
  pitchBeforeTop = DEFAULT_PITCH;
  /// Погляд, до якого камера повернеться з «Очима героя».
  lookBeforeEyes: HeldLook | null = null;
  /// Людина сама обрала поверх: будівля відкривається й порожня.
  isLevelChosen = false;
  /// Перемикач «Не прибирати дахи й стіни» з «Вигляду».
  keepsBuildings = readWholeBuildings();
  private levelMm = 0;
  /// Наскільки гравець сам нахилив камеру проти звичного для цієї відстані.
  private tilt = 0;
  /// Постать узято в кадр кнопкою, і людина його ще не зрушила.
  private isFramed = false;
  /// Картка обраної істоти відкривається вже після дотику: наступний кадр рахує вільне місце наново.
  private isFrameLate = false;
  private saveIn = SAVE_GAP_SECONDS;
  private savedText = "";
  /// До першого кадру камера ще типова: такий погляд затер би збережений.
  private isShown = false;
  private readonly off = new AbortController();
  /// Камера проводжає героя до кінця шляху, якщо той веде за край кадру.
  private isEscorting = false;
  private enteredHall: string | null = null;
  private isFocusNear = false;
  private isLookingIn = false;
  /// Рівень, на якому погляд лежить над відкритою землею чи водою, а не на поверсі, сходах чи містку.
  private groundLevelMm: number | null = null;
  private covered: readonly WorldNode[] = [];
  private groundCover: CameraRig["findGroundCover"] = null;

  constructor(private readonly props: Props) {
    const { signal } = this.off;
    const { rig } = props.stage;
    rig.onEdge = () => toast.info(rig.isBuilding ? "Край мапи. Поставте тут щось — і камера піде далі." : "Край мапи: далі камера не виїжджає.", { id: "world-edge" });
    window.addEventListener("pagehide", this.saveLook, { signal });
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && this.saveLook(), { signal });
  }

  dispose() {
    this.off.abort();
    this.saveLook();
  }

  /// false — для цієї сцени ще нема запамʼятованого погляду.
  restore(): boolean {
    try {
      const saved = JSON.parse(localStorage.getItem(this.props.storageKey) ?? "null") as number[] | null;
      if (!Array.isArray(saved) || saved.length !== 6 || !saved.every(Number.isFinite)) return false;
      const [x, y, z, yaw, pitch, distance] = saved;
      this.props.stage.rig.look({ target: new Vector3(x, y, z), yaw, pitch, distance }, true);
      this.setLevel((y - LIFT) * 1000);
      return true;
    } catch {
      return false;
    }
  }

  lookAt([x, y, z]: Vec3Mm, { distance, yaw, pitch, aim = LIFT, isInstant = false }: { distance?: number; yaw?: number; pitch?: number; aim?: number; isInstant?: boolean } = {}) {
    const { rig } = this.props.stage;
    rig.look({ target: new Vector3(x / 1000, y / 1000 + aim, z / 1000), distance, yaw, pitch: pitch ?? (distance === undefined ? rig.arm.pitch : this.leanTo(distance)) }, isInstant);
    this.setLevel(y);
  }

  /// Нахил для нової відстані: далі — вище й крутіше, ближче — нижче й пологіше, а власний нахил гравця лишається. «Згори» він чекає на вихід.
  private leanTo(distance: number): number {
    const { want } = this.props.stage.rig;
    const isTop = this.mode === "top";
    const next = findZoomedTilt({ pitch: isTop ? this.pitchBeforeTop : want.pitch, tilt: this.tilt }, want.distance, MathUtils.clamp(distance, CAMERA_DISTANCE.min, CAMERA_DISTANCE.max));
    this.tilt = next.tilt;
    if (!isTop) return next.pitch;
    this.pitchBeforeTop = next.pitch;
    return want.pitch;
  }

  /// Біля стіни печери бажаний бік може лежати за скелею: півкадру забрав би її зріз, тож камера стає туди, звідки видно найбільше підлоги.
  lookFromOpenSide(at: Vec3Mm, { distance, yaw, pitch = this.leanTo(distance), aim = LIFT, isInstant }: { distance: number; yaw: number; pitch?: number; aim?: number; isInstant?: boolean }) {
    const { rig, world, nodes, cutaway } = this.props.stage;
    const target = new Vector3(at[0] / 1000, at[1] / 1000 + aim, at[2] / 1000);
    const isRockCut = world.isUnderground && !cutaway.isWhole && this.mode !== "top";
    const openYaw = isRockCut ? findOpenYaw({ nodes, ground: world.ground, aspect: rig.camera.aspect }, at, { target, yaw, pitch, distance }) : yaw;
    this.lookAt(at, { distance, yaw: openYaw, pitch, aim, isInstant });
  }

  /// Уся мапа згори, північ угорі: так майстер бачить щойно створену сцену так само, як її картинку.
  lookOver({ center: [x, z], size: [width, depth], y }: WorldUnderlay) {
    const { rig } = this.props.stage;
    const reach = Math.tan(MathUtils.degToRad(rig.camera.fov / 2));
    const distance = (Math.max(depth, width / rig.camera.aspect) / 2000 / reach) * OVERVIEW_SPARE;
    rig.look({ target: new Vector3(x / 1000, y / 1000 + LIFT, z / 1000), distance, yaw: 0, pitch: OVERVIEW_PITCH }, true);
    this.setLevel(y);
  }

  goToActor(key: string) {
    const actor = this.props.crew.find(key);
    if (!actor) return;
    if (this.mode === "eyes" || this.mode === "level") this.setMode("free", key);
    this.followKey = key;
    this.isLevelChosen = false;
    this.isEscorting = false;
    this.frameActor(actor);
    this.isFrameLate = !!this.props.overlay;
  }

  /// Уся постать, від миші до дракона, стоїть посеред незакритої частини кадру.
  private frameActor(actor: CrewActor) {
    const { stage, overlay } = this.props;
    const { rig } = stage;
    const { yaw, distance } = rig.want;
    const { radius, height } = measureBody(actor);
    const lens = { fov: rig.camera.fov, aspect: rig.camera.aspect, free: this.findFreeShare() };
    const isTop = this.mode === "top";
    const reach = findBodyFrame({ radius, height }, { pitch: rig.arm.pitch, distance }, lens, isTop).distance;
    const frame = findBodyFrame({ radius, height }, { pitch: this.leanTo(reach), distance }, lens, isTop);
    this.lookFromOpenSide(findSpotMm(actor), { ...frame, yaw, aim: findAimHeight(height) });
    this.isFramed = true;
    if (overlay) centreInFreeArea({ stage, overlay });
  }

  private findFreeShare(): { width: number; height: number } {
    const { overlay } = this.props;
    if (!overlay?.clientWidth || !overlay.clientHeight) return { width: 1, height: 1 };
    const { left, right, top, bottom } = findFreeArea(overlay);
    return { width: (right - left) / overlay.clientWidth, height: (bottom - top) / overlay.clientHeight };
  }

  /// Розріз слухається цього учасника, а кадр зсувається, лише якщо шлях веде за його край.
  attend(key: string, goal: Vec3Mm) {
    this.followKey = key;
    this.isLevelChosen = false;
    this.isFramed = false;
    const { target, distance } = this.props.stage.rig.want;
    if (this.mode === "level") this.setMode("free", key);
    const isFar = Math.hypot(goal[0] / 1000 - target.x, goal[2] / 1000 - target.z, (goal[1] / 1000 + LIFT - target.y) * 2) > distance * 0.42;
    if (this.mode !== "free" || !isFar) return;
    this.isEscorting = !!this.props.crew.find(key)?.walk;
    if (!this.isEscorting) this.lookAt(goal);
  }

  setMode(mode: CameraMode, key: string | null) {
    const { rig, cutaway } = this.props.stage;
    const actor = this.props.crew.find(key);
    if ((mode === "eyes" || mode === "follow") && !actor) return;
    if (this.mode === "top" && mode !== "top") rig.look({ pitch: this.pitchBeforeTop });
    if (this.mode === "eyes" && mode !== "eyes" && this.lookBeforeEyes) rig.look({ ...this.lookBeforeEyes, target: rig.want.target.clone().setY(rig.want.target.y + LIFT) }, true);
    if (this.mode !== "eyes" && mode === "eyes") this.lookBeforeEyes = { yaw: rig.want.yaw, pitch: rig.want.pitch, distance: rig.want.distance };
    /// Сцена, відкрита вже згори, іншого нахилу не знає.
    if (this.mode !== "top" && mode === "top") this.pitchBeforeTop = rig.want.pitch < TOP_PITCH ? rig.want.pitch : DEFAULT_PITCH;
    this.mode = mode;
    this.followKey = key;
    this.isEscorting = false;
    if (mode === "top") rig.look({ pitch: TOP_PITCH });
    if (mode === "eyes" && actor) rig.look({ yaw: actor.yaw + Math.PI }, true);
    if (mode !== "eyes") rig.watchFrom(null);
    cutaway.isWhole = mode === "eyes";
    this.isLevelChosen = mode === "level";
    this.props.crew.hiddenKey = mode === "eyes" ? key : null;
    this.props.onMode(mode);
  }

  pan(deltaX: number, deltaY: number, viewHeight: number) {
    if (this.mode === "eyes") return this.turn(deltaX * 0.004, -deltaY * 0.004);
    this.takeOver();
    this.props.stage.rig.pan(deltaX, deltaY, viewHeight);
    this.settleHeight();
  }

  turn(deltaYaw: number, deltaPitch: number) {
    if (this.mode === "top" && Math.abs(deltaPitch) > 0.004) this.setMode("free", this.followKey);
    this.props.stage.rig.turn(deltaYaw, this.mode === "top" ? 0 : deltaPitch);
  }

  zoom(factor: number, towards: Vec3Mm | null) {
    if (this.mode === "eyes") return;
    const goal = towards && this.mode !== "follow" ? towards : null;
    if (factor >= 1) this.enteredHall = null;
    else if (goal && this.zoomIntoHall(factor, goal)) return;
    this.pull(factor, goal && new Vector3(...goal).divideScalar(1000));
    if (goal) this.settleHeight();
  }

  private pull(factor: number, towards?: Vector3 | null) {
    const { rig } = this.props.stage;
    rig.zoom(factor, towards, this.leanTo(rig.want.distance * factor));
  }

  /// Точка на даху вища за погляд, тож наближення «в неї» садило майстрову камеру в двір поруч: натомість летимо в середину будинку й не вилітаємо з нього.
  private zoomIntoHall(factor: number, towards: Vec3Mm): boolean {
    const { rig, world, cutaway, isMaster } = this.props.stage;
    if (!isMaster || world.isUnderground) return false;
    const centered = this.findCenteredHall();
    const pointed = cutaway.findHallAt(towards, this.levelMm);
    if (pointed && pointed.id !== centered?.id) {
      this.isEscorting = false;
      this.lookAt(pointed.at, { distance: rig.want.distance * factor });
      this.enteredHall = pointed.id;
      return true;
    }
    if (!centered) return false;
    const isOpen = rig.want.distance < LOOK_IN_METERS;
    const isHeld = pointed ? !isOpen : isOpen || centered.id === this.enteredHall;
    if (!isHeld) return false;
    this.pull(factor);
    return true;
  }

  findCenteredHall() {
    const { rig, cutaway } = this.props.stage;
    const { x, z } = rig.want.target;
    return cutaway.findHallAt([x * 1000, this.levelMm, z * 1000], this.levelMm);
  }

  /// Майстер клацнув по даху, а вести нікого: це прохання заглянути всередину.
  lookInto(point: Vec3Mm): boolean {
    const { rig, world, cutaway, isMaster } = this.props.stage;
    const isAnchored = this.mode === "follow" || this.mode === "eyes";
    if (!isMaster || world.isUnderground || isAnchored || rig.want.distance < LOOK_IN_METERS) return false;
    const hall = cutaway.findHallAt(point, this.levelMm);
    if (!hall) return false;
    this.isEscorting = false;
    this.lookAt(hall.at, { distance: LOOK_IN_METERS * 0.7 });
    this.enteredHall = hall.id;
    return true;
  }

  /// Наступна опора над чи під точкою погляду; дах і галерея однаково доступні. Без опори вище камера все одно піднімається.
  stepLevel(direction: 1 | -1) {
    const { target } = this.props.stage.rig.want;
    const current = this.levelMm;
    const heights = this.listLevelsAround(target.x * 1000, target.z * 1000);
    this.isEscorting = false;
    const next = findNextLevel(heights, current, direction, WORLD_LIMITS.heightMm);
    if (next === undefined) {
      if (direction > 0) warnOfCeiling();
      return;
    }
    if (this.mode !== "top") this.setMode("level", null);
    this.isLevelChosen = true;
    this.followKey = null;
    this.props.stage.rig.look({ target: target.clone().setY(next / 1000 + LIFT) });
    this.setLevel(next);
  }

  /// true — камера ще рухається.
  update(seconds: number, held: Held): boolean {
    const { stage, crew } = this.props;
    const { rig } = stage;
    if (held.turn) this.turn(held.turn * seconds * 1.7, 0);
    if ((held.right || held.back) && this.mode !== "eyes") {
      this.move(held.right, held.back, seconds);
    }
    if (held.rise && this.mode !== "eyes") {
      const by = held.rise * findRiseSpeed(rig.now.distance) * seconds;
      if (!this.rise(by)) this.sink(-by);
    }
    if (this.isFrameLate) {
      this.isFrameLate = false;
      const framed = this.isFramed ? crew.find(this.followKey) : null;
      if (framed) this.frameActor(framed);
    }
    const actor = crew.find(this.followKey);
    if (this.mode === "follow" && actor) this.follow(actor, seconds);
    if (this.isEscorting) this.escort(actor, seconds);
    if (this.mode === "eyes" && actor) this.lookFromEyes(actor, seconds);
    else if (this.mode === "eyes") this.setMode("free", null);
    const isLookingIn = stage.isMaster && !stage.world.isUnderground && rig.now.distance < (this.isLookingIn ? LOOK_OUT_METERS : LOOK_IN_METERS);
    if (isLookingIn !== this.isLookingIn) {
      this.isLookingIn = isLookingIn;
      this.props.onLookIn?.(isLookingIn);
    }
    stage.focus = this.findFocus(actor);
    stage.isFocusVacant = !this.isFocusNear && !this.isAnyoneNear(stage.focus);
    const isLeftToCamera = !this.isLevelChosen && !stage.world.isUnderground;
    stage.isBuildingOccupied = isLeftToCamera && !this.isFocusNear ? this.isOccupied : undefined;
    stage.leaders = this.listLeaderSpots();
    stage.cutaway.isKept = isLeftToCamera && this.keepsBuildings;
    this.keepAboveGround(actor);
    this.isShown = true;
    this.remember(seconds);
    return Boolean(held.turn || held.right || held.back || held.rise) || rig.isMoving || stage.cutaway.isMoving;
  }

  /// Рух іде по землі, куди б униз не дивилася камера; лише погляд понад обрій веде ще й угору.
  private move(right: number, back: number, seconds: number) {
    const { rig } = this.props.stage;
    this.takeOver();
    const step = (findPanSpeed(rig.now.distance) * seconds) / Math.hypot(right, back);
    const climb = this.mode === "top" ? 0 : Math.max(0, -rig.want.pitch);
    rig.slide(right * step, back * step * Math.cos(climb));
    if (climb && back) this.rise(-back * step * Math.sin(climb));
    this.settleHeight();
  }

  /// false — нижче вже підлога.
  private rise(by: number): boolean {
    const { rig, cutaway } = this.props.stage;
    const { target } = rig.want;
    const [floor, ceiling] = [by < 0 ? this.findFloor(target) + LIFT : -Infinity, WORLD_LIMITS.heightMm / 1000 + LIFT];
    if (by < 0 && target.y <= floor + 0.01) return false;
    if (target.y < ceiling && target.y + by >= ceiling) warnOfCeiling();
    if (this.mode !== "top" && this.mode !== "level") this.setMode("level", null);
    this.isLevelChosen = true;
    this.followKey = null;
    this.isEscorting = false;
    rig.riseSpeed = Infinity;
    target.y = MathUtils.clamp(target.y + by, floor, ceiling);
    this.setLevel((target.y - LIFT) * 1000);
    /// На землі камера знову йде за рельєфом, а в домі лишається на обраному поверсі.
    if (target.y === floor && this.mode === "level" && !cutaway.findHallAt([target.x * 1000, this.levelMm, target.z * 1000], this.levelMm)) this.setMode("free", null);
    return true;
  }

  /// Ціль уже на підлозі, тож сідає сама камера: рівно вниз, з дедалі пологішим поглядом.
  private sink(by: number) {
    const { rig } = this.props.stage;
    const { pitch, distance } = rig.arm;
    const next = Math.max(CAMERA_DISTANCE.min, distance * (1 - by / (Math.sin(pitch) * distance)));
    if (next >= distance) return;
    rig.look({ distance: next, pitch: this.leanTo(next) });
    rig.slide(0, distance * Math.cos(pitch) - next * Math.cos(rig.arm.pitch));
    this.settleHeight();
  }

  private findFloor({ x, y, z }: Vector3): number {
    const here = this.listLevels(x * 1000, z * 1000);
    const levels = here.length ? here : this.listLevelsAround(x * 1000, z * 1000);
    return levels.length ? Math.min(...levels) / 1000 : Math.min(0, y - LIFT);
  }

  private takeOver() {
    this.isFramed = false;
    if (this.mode === "follow") this.setMode("free", null);
    this.followKey = null;
    this.isEscorting = false;
  }

  private follow(actor: CrewActor, seconds: number) {
    const { rig } = this.props.stage;
    const { want } = rig;
    rig.riseSpeed = Infinity;
    want.target.set(actor.spot.x, MathUtils.lerp(want.target.y, actor.spot.y + findAim(actor), findShare(seconds, 7)), actor.spot.z);
    this.setLevel(actor.spot.y * 1000, actor.walk ? STEP_NOISE_MM : 50);
  }

  private escort(actor: CrewActor | null, seconds: number) {
    this.isEscorting = !!actor?.walk;
    if (!actor) return;
    const { rig } = this.props.stage;
    const { want } = rig;
    rig.riseSpeed = Infinity;
    want.target.lerp(actor.spot.clone().setY(actor.spot.y + findAim(actor)), this.isEscorting ? findShare(seconds, 5) : 1);
    this.setLevel(actor.spot.y * 1000, this.isEscorting ? STEP_NOISE_MM : 50);
  }

  /// Рельєф між камерою й ціллю піднімає весь погляд або підводить камеру ближче.
  private keepAboveGround(actor: CrewActor | null) {
    const { rig, world } = this.props.stage;
    if (this.mode === "eyes") return void (rig.clear = OPEN_VIEW);
    const findTop = world.isUnderground ? this.cutRock() : this.findOpenGround;
    rig.findGroundCover = world.isUnderground ? findTop : this.coverGround();
    const { x, y, z } = rig.want.target;
    const isHeroHeld = !!actor && (this.isFramed || actor.spot.distanceTo(rig.want.target) < HERO_NEAR);
    const knees = (this.isFramed && actor ? actor.spot.y : y - LIFT) + KNEES;
    const height = world.ground.findHeight(x, z);
    const isInPit = height !== null && knees < height && this.findPit(x, z, height) !== null;
    if (isInPit) return void (rig.clear = findPitView(findTop, rig.arm, knees));
    /// Плавця видно з поверхні: вода над ним не скеля.
    rig.clear = findClearView(findTop, rig.arm, isHeroHeld ? Math.max(knees, findTop(x, z) ?? -Infinity) : null);
  }

  /// Під землею ближню скелю зрізає RockCut: камера стоїть над тим, що від неї лишилося.
  private cutRock() {
    const { rig, rock, focus, world: { ground }, cutaway } = this.props.stage;
    const { x, y, z } = rig.want.target;
    rock.update(focus ?? [x * 1000, y * 1000, z * 1000], rig.findPosition(rig.want, rig.arm.pitch), ground, cutaway.isWhole);
    return (besideX: number, besideZ: number): number | null => {
      const height = ground.findHeight(besideX, besideZ);
      return height === null ? null : rock.findTop(besideX, besideZ, height);
    };
  }

  private coverGround() {
    const { ground } = this.props.stage.world;
    const nodes = [...ground.terrains, ...ground.waters];
    if (nodes.length === this.covered.length && nodes.every((node, index) => node === this.covered[index])) return this.groundCover;
    this.covered = nodes;
    return (this.groundCover = ground.edge && buildGroundCover(ground.edge, Math.min(...ground.terrains.map(({ cell }) => cell)) / 1000, this.findGround));
  }

  /// Земля або вода над нею, метри.
  private readonly findGround = (x: number, z: number, height = this.props.stage.world.ground.findHeight(x, z)): number | null =>
    height === null ? null : Math.max(height, (this.props.stage.space.findWaterTop([x * 1000, height * 1000, z * 1000]) ?? -Infinity) / 1000);

  /// Дно виїмки, що відкриває землю над собою.
  private findPit(x: number, z: number, height = this.props.stage.world.ground.findHeight(x, z)): number | null {
    const pit = height === null ? undefined : this.props.stage.world.ground.cuts.find((cut) => isInCut([cut], x, height, z));
    return pit ? pit.at[1] / 1000 : null;
  }

  /// Те, що справді затуляє погляд: земля без виїмок.
  private readonly findOpenGround = (x: number, z: number): number | null => {
    const height = this.props.stage.world.ground.findHeight(x, z);
    return this.findPit(x, z, height) ?? this.findGround(x, z, height);
  };

  private lookFromEyes(actor: CrewActor, seconds: number) {
    const [x, y, z] = findEyePoint(findSpotMm(actor), findActorBody(actor.view.size), actor.person.conditions.includes("prone"));
    const eyes = new Vector3(x, y, z).divideScalar(1000);
    const { position } = this.props.stage.rig.camera;
    /// Сходинки не мають трясти погляд, а телепорт і зміна поверху — не мають тягнути його крізь стелю.
    if (actor.walk && position.distanceTo(eyes) < 1) eyes.y = MathUtils.lerp(position.y, eyes.y, findShare(seconds, 10));
    this.props.stage.rig.watchFrom(eyes);
    this.props.stage.rig.want.target.copy(actor.spot);
  }

  /// Розріз іде за учасником, поки той у кадрі, інакше — за рівнем, на який дивиться людина.
  private findFocus(actor: CrewActor | null): Vec3Mm {
    const { target, distance } = this.props.stage.rig.now;
    const reach = Math.max(FOCUS_REACH, distance * 0.6) * (this.isFocusNear ? FOCUS_SLACK : 1);
    const spot: Vec3Mm = [target.x * 1000, this.levelMm + 100, target.z * 1000];
    this.isFocusNear = this.mode !== "level" && !!actor && Math.hypot(actor.spot.x - target.x, actor.spot.z - target.z) < reach && !this.isInOtherRoom(spot, actor);
    return actor && this.isFocusNear ? this.leaveAttic(findSpotMm(actor)) : spot;
  }

  /// Обрана фігура лишилася надворі чи в сусідній хаті, а майстер уже зазирає сюди.
  private isInOtherRoom(at: Vec3Mm, actor: CrewActor): boolean {
    if (!this.isLookingIn || this.mode !== "free") return false;
    const rooms = this.props.stage.space.zones.filter((zone) => zone.use === "interior" && isInsideVolume(zone, at));
    return rooms.length > 0 && !rooms.some((zone) => isInsideVolume(zone, findSpotMm(actor)));
  }

  /// Кого гравець не бачить, того не враховуємо: інакше зріз виказав би схованого.
  private isAnyoneNear([x, y, z]: Vec3Mm): boolean {
    return this.props.crew.list().some((actor) => {
      const spot = findSpotMm(actor);
      return Math.hypot(spot[0] - x, spot[2] - z) < COMPANY_MM && Math.abs(spot[1] - y) < COMPANY_MM && !this.props.stage.cutaway.veil?.(spot);
    });
  }

  private listLeaderSpots(): Vec3Mm[] {
    const { stage, crew } = this.props;
    return crew.listLeaders(stage.rig.camera).map(findSpotMm).filter((spot) => !stage.cutaway.veil?.(spot)).map((spot) => this.leaveAttic(spot));
  }

  private readonly isOccupied = (building: ZoneNode) => this.isLookingIn || this.props.crew.list().some((actor) => {
    const spot = findSpotMm(actor);
    return isInsideVolume(building, spot) && !this.props.stage.cutaway.veil?.(spot);
  });

  private listLevels(x: number, z: number): number[] {
    return this.props.stage.space.listSurfaces(x, z).map(({ y }) => this.leaveAttic([x, y, z])[1]);
  }

  private listLevelsAround(x: number, z: number): number[] {
    return LEVEL_RINGS_MM.flatMap((ring) => [[ring, 0], [-ring, 0], [0, ring], [0, -ring]]).flatMap(([byX, byZ]) => this.listLevels(x + byX, z + byZ));
  }

  /// Схил даху нижчий за верх горища, тож розріз мав би того, хто на ньому, за того, хто всередині, і ховав дах під ногами. Навіс у печері чи залі лишається всередині: над ним є стеля.
  private leaveAttic(at: Vec3Mm): Vec3Mm {
    const [x, y, z] = at;
    const { space, nodes } = this.props.stage;
    const attics = space.zones.filter((zone) => zone.use === "interior" && isInsideVolume(zone, at));
    const supportId = attics.length ? space.findSurfaceNear(at)?.supportId : undefined;
    if (!supportId || nodes.find(({ id }) => id === supportId)?.kind !== "roof") return at;
    /// Промінь рівно під гребенем проходить між схилами, а склепіння печери не є опорою, тож питаємо обох.
    const isCovered = space.listSurfaces(x, z).some((surface) => surface.y > y + STEP_UP_MM) || !!space.findRayHit([x, y + STEP_UP_MM, z], [x, y + SKY_MM, z]);
    if (isCovered) return at;
    return [x, Math.max(...attics.map((zone) => zone.at[1] + zone.size[1] + 1)), z];
  }

  private settleHeight() {
    if (this.mode === "level") return;
    const { rig, space, world } = this.props.stage;
    const { target, distance } = rig.want;
    const surfaces = this.listLevels(target.x * 1000, target.z * 1000);
    const near = this.findPorchFloor(target, surfaces) ?? surfaces.filter((height) => Math.abs(height - this.levelMm) < LEVEL_GAP_MM).sort((left, right) => Math.abs(left - this.levelMm) - Math.abs(right - this.levelMm))[0];
    /// Одразу за стіною погребу його підлога ще поряд. Коли рівня нема вже й довкола, погляд виходить нагору.
    const isLevelLost = () => !this.listLevelsAround(target.x * 1000, target.z * 1000).some((level) => Math.abs(level - this.levelMm) < LEVEL_GAP_MM);
    const below = surfaces.filter((candidate) => candidate < this.levelMm).sort((left, right) => right - left)[0];
    /// На кручі опори нема, але земля під поглядом та сама.
    const cliff = this.groundLevelMm === this.levelMm && this.findPit(target.x, target.z) === null ? this.findGround(target.x, target.z) : null;
    const height = near ?? (cliff === null ? undefined : cliff * 1000) ?? below ?? (surfaces.length && isLevelLost() ? Math.min(...surfaces) : undefined);
    if (height === undefined) return;
    const isOnGround = !world.isUnderground && (near === undefined && cliff !== null || space.listSurfaces(target.x * 1000, target.z * 1000).some(({ y, supportId }) => y === height && [...world.ground.terrains, ...world.ground.waters].some(({ id }) => id === supportId)));
    target.y = (isOnGround ? this.findCalmHeight(target, distance) : height / 1000) + LIFT;
    rig.riseSpeed = findRiseSpeed(distance);
    this.setLevel(height);
    this.groundLevelMm = isOnGround ? this.levelMm : null;
  }

  private findPorchFloor({ x, z }: Vector3, surfaces: readonly number[]): number | undefined {
    if (!this.isLookingIn) return undefined;
    const rooms = this.props.stage.space.zones.filter((zone) => zone.use === "interior");
    const isIndoors = (height: number) => rooms.some((zone) => isInsideVolume(zone, [x * 1000, height + 100, z * 1000]));
    if (isIndoors(this.levelMm)) return undefined;
    return surfaces.filter((height) => height > this.levelMm && height < this.levelMm + PORCH_MM && isIndoors(height)).sort((left, right) => left - right)[0];
  }

  /// Горбки висоти не міняють, а урвище міняє її поступово.
  private findCalmHeight({ x, y, z }: Vector3, distance: number): number {
    const [goal, slack] = [findSmoothHeight(this.findGround, x, z, findSmoothRadius(distance)) ?? y - LIFT, findDeadZone(distance)];
    return MathUtils.clamp(y - LIFT, goal - slack, goal + slack);
  }

  private setLevel(levelMm: number, noiseMm = 50) {
    if (Math.abs(levelMm - this.levelMm) < noiseMm) return;
    this.levelMm = Math.round(levelMm);
    this.props.onLevel(this.levelMm);
  }

  private remember(seconds: number) {
    this.saveIn -= seconds;
    if (this.saveIn > 0) return;
    this.saveIn = SAVE_GAP_SECONDS;
    this.saveLook();
  }

  private readonly saveLook = () => {
    if (!this.isShown || this.mode === "eyes") return;
    const { target, yaw, pitch, distance } = this.props.stage.rig.want;
    /// Погляд на середину дракона висить вище за поверх, на якому той стоїть.
    const y = Math.abs((target.y - LIFT) * 1000 - this.levelMm) < LEVEL_GAP_MM ? target.y : this.levelMm / 1000 + LIFT;
    const text = JSON.stringify([target.x, y, target.z, yaw, pitch, distance].map((value) => Math.round(value * 1000) / 1000));
    if (text === this.savedText) return;
    this.savedText = text;
    try {
      localStorage.setItem(this.props.storageKey, text);
    } catch {
      /// Приватний режим: погляд живе до виходу зі сцени.
    }
  };
}

export const findSpotMm = ({ spot }: CrewActor): Vec3Mm => [Math.round(spot.x * 1000), Math.round(spot.y * 1000), Math.round(spot.z * 1000)];
const findAim = (actor: CrewActor) => findAimHeight(measureBody(actor).height);
const warnOfCeiling = () => toast.info(`Вище камера не піднімається: межа світу — ${WORLD_LIMITS.heightMm / 1000} м.`, { id: "world-ceiling" });

/// Справжня модель буває вища за клітинку свого розміру, а фігурка, що ще вантажиться, — нижча.
function measureBody({ figure, view }: CrewActor): { radius: number; height: number } {
  const { radius, height } = findActorBody(view.size);
  return { radius: radius / 1000, height: Math.max(figure?.height ?? 0, height / 1000) };
}

/// Частка шляху за кадр: однакова плавність і на 30, і на 120 кадрах.
const findShare = (seconds: number, rate: number) => 1 - Math.exp(-seconds * rate);
