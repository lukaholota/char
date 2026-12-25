import { MathUtils, Vector3 } from "three";
import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { isInsideVolume, STEP_UP_MM } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import type { WorldStage } from "../world-stage";
import type { CameraMode } from "./world-hud-store";

type Held = { right: number; back: number; turn: number };
type Props = { stage: WorldStage; crew: ActorCrew; storageKey: string; onMode(mode: CameraMode): void; onLevel(levelMm: number): void };

const TOP_PITCH = 1.484;
const DEFAULT_PITCH = 0.82;
const HERO_DISTANCE = 15;
const FOCUS_REACH = 8;
/// Герой на краю уваги не має смикати розріз туди-сюди.
const FOCUS_SLACK = 1.3;
const KNEES = 0.3;
const PITCH_STEP = 0.07;
const PITCH_SPARE = 0.05;
const PITCH_HOLD_SECONDS = 0.35;
const STEP_NOISE_MM = 400;
const LEVEL_GAP_MM = 1200;
const LEVEL_RINGS_MM = [0, 1500, 3500];
const SKY_MM = 100_000;
const SAVE_GAP_SECONDS = 1.5;
const LIFT = 0.9;

/// Камера гравця: будь-який ручний жест одразу забирає її в автоматики.
export class WorldNavigator {
  mode: CameraMode = "free";
  private followKey: string | null = null;
  private levelMm = 0;
  private saveIn = SAVE_GAP_SECONDS;
  private savedText = "";
  /// Камера проводжає героя до кінця шляху, якщо той веде за край кадру.
  private isEscorting = false;
  private isFocusNear = false;
  private clearSeconds = 0;

  constructor(private readonly props: Props) {}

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

  lookAt([x, y, z]: Vec3Mm, { distance, yaw, isInstant = false }: { distance?: number; yaw?: number; isInstant?: boolean } = {}) {
    this.props.stage.rig.look({ target: new Vector3(x / 1000, y / 1000 + LIFT, z / 1000), distance, yaw }, isInstant);
    this.setLevel(y);
  }

  goToActor(key: string) {
    const actor = this.props.crew.find(key);
    if (!actor) return;
    if (this.mode === "eyes") this.setMode("free", key);
    this.followKey = key;
    this.lookAt(findSpotMm(actor), { distance: Math.min(HERO_DISTANCE, this.props.stage.rig.want.distance) });
  }

  /// Розріз слухається цього учасника, а кадр зсувається, лише якщо шлях веде за його край.
  attend(key: string, goal: Vec3Mm) {
    this.followKey = key;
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
    if (this.mode === "top" && mode !== "top") rig.look({ pitch: DEFAULT_PITCH });
    this.mode = mode;
    this.followKey = key;
    this.isEscorting = false;
    if (mode === "top") rig.look({ pitch: TOP_PITCH });
    if (mode === "eyes" && actor) rig.look({ yaw: actor.yaw + Math.PI }, true);
    if (mode !== "eyes") rig.watchFrom(null);
    cutaway.isWhole = mode === "eyes";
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
    const isAnchored = this.mode === "follow" || this.mode === "eyes";
    this.props.stage.rig.zoom(factor, towards && !isAnchored ? new Vector3(...towards).divideScalar(1000) : null);
    if (towards && !isAnchored) this.settleHeight();
  }

  /// Наступна опора над чи під точкою погляду; дах і галерея однаково доступні.
  stepLevel(direction: 1 | -1) {
    const { target } = this.props.stage.rig.want;
    const current = this.levelMm;
    const heights = LEVEL_RINGS_MM.flatMap((ring) => [[ring, 0], [-ring, 0], [0, ring], [0, -ring]]).flatMap(([x, z]) => this.listLevels(target.x * 1000 + x, target.z * 1000 + z));
    this.isEscorting = false;
    const next = heights.filter((height) => (height - current) * direction > LEVEL_GAP_MM).sort((left, right) => (left - right) * direction)[0];
    if (next === undefined) return;
    if (this.mode !== "top") this.setMode("level", null);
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
      this.takeOver();
      const speed = Math.max(4, rig.now.distance * 0.75) * seconds;
      rig.slide(held.right * speed, held.back * speed);
      this.settleHeight();
    }
    const actor = crew.find(this.followKey);
    if (this.mode === "follow" && actor) this.follow(actor, seconds);
    if (this.isEscorting) this.escort(actor, seconds);
    if (this.mode === "eyes" && actor) this.lookFromEyes(actor, seconds);
    else if (this.mode === "eyes") this.setMode("free", null);
    stage.focus = this.findFocus(actor);
    this.keepAboveGround(seconds);
    this.remember(seconds);
    return Boolean(held.turn || held.right || held.back) || rig.isMoving || stage.cutaway.isMoving;
  }

  private takeOver() {
    if (this.mode === "follow") this.setMode("free", null);
    this.followKey = null;
    this.isEscorting = false;
  }

  private follow(actor: CrewActor, seconds: number) {
    const { want } = this.props.stage.rig;
    want.target.set(actor.spot.x, MathUtils.lerp(want.target.y, actor.spot.y + LIFT, findShare(seconds, 7)), actor.spot.z);
    this.setLevel(actor.spot.y * 1000, actor.walk ? STEP_NOISE_MM : 50);
  }

  private escort(actor: CrewActor | null, seconds: number) {
    this.isEscorting = !!actor?.walk;
    if (!actor) return;
    const { want } = this.props.stage.rig;
    want.target.lerp(actor.spot.clone().setY(actor.spot.y + LIFT), this.isEscorting ? findShare(seconds, 5) : 1);
    this.setLevel(actor.spot.y * 1000, this.isEscorting ? STEP_NOISE_MM : 50);
  }

  /// Схил чи край ями не має ховати ціль: камера піднімається одразу, а опускається, коли прохід видно вже певний час.
  private keepAboveGround(seconds: number) {
    const { rig } = this.props.stage;
    const pitch = this.mode === "eyes" ? 0 : this.findClearPitch();
    this.clearSeconds = pitch < rig.clearPitch ? this.clearSeconds + seconds : 0;
    if (pitch > rig.clearPitch || this.clearSeconds > PITCH_HOLD_SECONDS) rig.clearPitch = pitch;
  }

  private findClearPitch(): number {
    const { rig, space } = this.props.stage;
    const { target, pitch } = rig.want;
    const from: Vec3Mm = [target.x * 1000, (target.y - LIFT + KNEES) * 1000, target.z * 1000];
    const isClear = (angle: number) => {
      const { x, y, z } = rig.findPosition(rig.want, angle);
      return !space.findRayHit(from, [x * 1000, y * 1000, z * 1000], () => -Infinity);
    };
    let angle = pitch;
    while (angle < TOP_PITCH && !isClear(angle - PITCH_SPARE)) angle += PITCH_STEP;
    return angle === pitch ? 0 : Math.min(angle, TOP_PITCH);
  }

  private lookFromEyes(actor: CrewActor, seconds: number) {
    const [x, y, z] = findEyePoint(findSpotMm(actor), findActorBody(actor.view.size));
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
    this.isFocusNear = this.mode !== "level" && !!actor && Math.hypot(actor.spot.x - target.x, actor.spot.z - target.z) < reach;
    return actor && this.isFocusNear ? this.leaveAttic(findSpotMm(actor)) : [target.x * 1000, this.levelMm + 100, target.z * 1000];
  }

  private listLevels(x: number, z: number): number[] {
    return this.props.stage.space.listSurfaces(x, z).map(({ y }) => this.leaveAttic([x, y, z])[1]);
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
    const { target } = this.props.stage.rig.want;
    const surfaces = this.listLevels(target.x * 1000, target.z * 1000);
    const near = surfaces.filter((height) => Math.abs(height - this.levelMm) < LEVEL_GAP_MM).sort((left, right) => Math.abs(left - this.levelMm) - Math.abs(right - this.levelMm))[0];
    /// Одразу за стіною погребу його підлога ще поряд. Коли рівня нема вже й довкола, погляд виходить нагору.
    const isLevelLost = () => !LEVEL_RINGS_MM.flatMap((ring) => [[ring, 0], [-ring, 0], [0, ring], [0, -ring]])
      .some(([x, z]) => this.listLevels(target.x * 1000 + x, target.z * 1000 + z).some((level) => Math.abs(level - this.levelMm) < LEVEL_GAP_MM));
    const below = surfaces.filter((candidate) => candidate < this.levelMm).sort((left, right) => right - left)[0];
    const height = near ?? below ?? (surfaces.length && isLevelLost() ? Math.min(...surfaces) : undefined);
    if (height === undefined) return;
    target.y = height / 1000 + LIFT;
    this.setLevel(height);
  }

  private setLevel(levelMm: number, noiseMm = 50) {
    if (Math.abs(levelMm - this.levelMm) < noiseMm) return;
    this.levelMm = Math.round(levelMm);
    this.props.onLevel(this.levelMm);
  }

  private remember(seconds: number) {
    this.saveIn -= seconds;
    if (this.saveIn > 0 || this.mode === "eyes") return;
    this.saveIn = SAVE_GAP_SECONDS;
    const { target, yaw, pitch, distance } = this.props.stage.rig.want;
    const text = JSON.stringify([target.x, target.y, target.z, yaw, pitch, distance].map((value) => Math.round(value * 1000) / 1000));
    if (text === this.savedText) return;
    this.savedText = text;
    try {
      localStorage.setItem(this.props.storageKey, text);
    } catch {
      /// Приватний режим: погляд живе до виходу зі сцени.
    }
  }
}

export const findSpotMm = ({ spot }: CrewActor): Vec3Mm => [Math.round(spot.x * 1000), Math.round(spot.y * 1000), Math.round(spot.z * 1000)];
/// Частка шляху за кадр: однакова плавність і на 30, і на 120 кадрах.
const findShare = (seconds: number, rate: number) => 1 - Math.exp(-seconds * rate);
