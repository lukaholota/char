import { PerspectiveCamera, Vector3 } from "three";
import { findRiseSpeed, OPEN_VIEW, PAN_LIMIT, type Arm, type ClearView } from "@/rules/world3d/camera-height";
import { CAMERA_DISTANCE, findZoomedTarget, ORBIT_PITCH } from "@/rules/world3d/camera-moves";
import { SHAKE_SECONDS } from "@/rules/world3d/combat/impacts";

/// Дивитися вгору камера не опускається під ціль: нижче за штангу повертається лише погляд.
const HIGHEST_LOOK = -1.2;
const EASE_RATE = 14;
/// Кроки коліщати зливаються в один рух.
const ZOOM_EASE_RATE = 10;
/// Рельєф відсуває камеру спокійніше, ніж рука.
const CLEAR_RATE = 6;
/// Скелю камера обходить швидше, ніж іде за пагорбом: інакше герой губиться довше за чверть секунди.
const CLEAR_HURRY = 1.35;
const ABOVE_GROUND = 0.6;
/// Найбільший поштовх як частка відстані до цілі погляду: на екрані він однаковий зблизька й здалеку.
const SHAKE_REACH = 0.008;

export type Outlook = { target: Vector3; yaw: number; pitch: number; distance: number };

/// Камера на уявній штанзі: рука веде бажаний стан, а кадр мʼяко його наздоганяє.
export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 1, 0.12, 420);
  readonly now: Outlook = { target: new Vector3(), yaw: 0.6, pitch: 0.82, distance: 24 };
  readonly want: Outlook = { target: new Vector3(), yaw: 0.6, pitch: 0.82, distance: 24 };
  isCalm = false;
  isMoving = false;
  /// Рельєф лише піднімає погляд цілком або підводить камеру ближче: нахил і поворот належать гравцеві.
  clear: ClearView = OPEN_VIEW;
  /// Найшвидше, що ціль іде за землею, м/с; політ до обраного місця межі не має.
  riseSpeed = Infinity;
  /// Нижче за цю висоту над точкою мапи камера не стоїть.
  findGroundCover: ((x: number, z: number) => number | null) | null = null;
  /// Наскільки далеко від центру мапи ходить погляд, м: росте разом зі світом.
  reach = PAN_LIMIT;
  /// У будівнику повідомлення про край каже, як його відсунути.
  isBuilding = false;
  onEdge: ((reach: number) => void) | null = null;
  private isAtEdge = false;
  private eased: ClearView = OPEN_VIEW;
  private easeRate = EASE_RATE;
  private isPlacedAnew = true;
  /// «Очима героя»: камера стоїть у точці очей і лише повертається.
  private eyes: { at: Vector3; pitch: number } | null = null;
  private shaking: { strength: number; at: number } | null = null;

  get isInEyes() { return this.eyes !== null; }

  /// Де стоїть камера: за погляду вгору штанга лишається на найнижчому нахилі.
  get arm(): Arm { return { ...this.want, pitch: Math.max(this.want.pitch, ORBIT_PITCH.min) }; }

  watchFrom(at: Vector3 | null) {
    this.eyes = at ? { at: at.clone(), pitch: this.eyes?.pitch ?? -0.08 } : null;
    this.resize(this.camera.aspect);
  }

  look(outlook: Partial<Outlook>, isInstant = false) {
    if (outlook.target) this.want.target.copy(outlook.target);
    if (outlook.target) this.riseSpeed = Infinity;
    this.easeRate = EASE_RATE;
    this.want.yaw = outlook.yaw ?? this.want.yaw;
    this.want.pitch = clamp(outlook.pitch ?? this.want.pitch, HIGHEST_LOOK, ORBIT_PITCH.max);
    this.want.distance = clamp(outlook.distance ?? this.want.distance, CAMERA_DISTANCE.min, CAMERA_DISTANCE.max);
    if (!isInstant) return;
    this.isPlacedAnew = true;
    this.now.target.copy(this.want.target);
    Object.assign(this.now, { yaw: this.want.yaw, pitch: this.want.pitch, distance: this.want.distance });
  }

  /// Світ рухається рівно за пальцем: піксель на екрані — та сама точка землі. outlook — погляд, якому належать ці пікселі.
  pan(deltaX: number, deltaY: number, viewHeight: number, outlook = this.now) {
    const metersPerPixel = (2 * outlook.distance * Math.tan((this.camera.fov * Math.PI) / 360)) / viewHeight;
    this.slide(-deltaX * metersPerPixel, (-deltaY * metersPerPixel) / Math.max(0.35, Math.sin(outlook.pitch)), outlook.yaw);
  }

  slide(right: number, back: number, yaw = this.now.yaw) {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    this.moveTarget(right * cos + back * sin, back * cos - right * sin);
  }

  /// Ціль, що вже за краєм (герой пішов далі), назад не смикається, але й не тікає.
  private moveTarget(byX: number, byZ: number) {
    const { target } = this.want;
    const [reachX, reachZ] = [target.x, target.z].map((side) => Math.max(this.reach, Math.abs(side)));
    const [x, z] = [target.x + byX, target.z + byZ];
    target.x = clamp(x, -reachX, reachX);
    target.z = clamp(z, -reachZ, reachZ);
    const isStopped = target.x !== x || target.z !== z;
    if (isStopped && !this.isAtEdge) this.onEdge?.(this.reach);
    this.isAtEdge = isStopped;
  }

  turn(deltaYaw: number, deltaPitch: number) {
    if (this.eyes) this.eyes.pitch = clamp(this.eyes.pitch - deltaPitch, -1.3, 1.3);
    if (this.eyes) return this.look({ yaw: this.want.yaw + deltaYaw });
    this.look({ yaw: this.want.yaw + deltaYaw, pitch: this.want.pitch + deltaPitch });
  }

  /// towards — точка під курсором: вона лишається під ним, хоч би як змінилися відстань і нахил.
  zoom(factor: number, towards?: Vector3 | null, pitch = this.want.pitch) {
    const { arm } = this;
    const from = { ...arm, target: this.want.target.clone() };
    this.look({ distance: from.distance * factor, pitch });
    this.easeRate = ZOOM_EASE_RATE;
    if (!towards) return;
    const { x, z } = findZoomedTarget(from, this.arm, towards);
    this.moveTarget(x - from.target.x, z - from.target.z);
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.fov = this.eyes ? 68 : aspect < 0.8 ? 54 : 42;
    this.camera.updateProjectionMatrix();
  }

  findPosition({ target, yaw, distance }: Outlook, pitch: number): Vector3 {
    const flat = Math.cos(pitch) * distance;
    return new Vector3(target.x + Math.sin(yaw) * flat, target.y + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * flat);
  }

  shake(strength: number) {
    if (strength <= 0 || this.isCalm) return;
    /// Кілька цілей одного удару: лишається найсильніший поштовх.
    const alongside = this.shaking?.at === 0 ? this.shaking.strength : 0;
    this.shaking = { strength: Math.max(strength, alongside), at: 0 };
  }

  update(seconds: number) {
    const share = this.isCalm ? 1 : 1 - Math.exp(-seconds * this.easeRate);
    const { now, want } = this;
    this.easeClear(seconds);
    const [distance, pitch] = [want.distance * this.eased.share, this.findWantedPitch()];
    const { y } = now.target;
    now.target.lerp(want.target, share);
    if (!this.isCalm && this.riseSpeed < Infinity) now.target.y = clamp(now.target.y, y - this.riseSpeed * seconds, y + this.riseSpeed * seconds);
    now.yaw += (want.yaw - now.yaw) * share;
    now.pitch += (pitch - now.pitch) * share;
    now.distance += (distance - now.distance) * share;
    const isClearing = Math.abs(this.eased.lift - this.clear.lift) + Math.abs(this.eased.share - this.clear.share) > 1e-3;
    this.isMoving = isClearing || now.target.distanceToSquared(want.target) > 1e-5 || Math.abs(now.yaw - want.yaw) + Math.abs(now.pitch - pitch) > 1e-4 || Math.abs(now.distance - distance) > 1e-3;
    if (this.eyes) this.standInEyes(this.eyes);
    else this.place(this.camera, now, this.eased.lift);
    this.tremble(seconds);
  }

  /// Зсув лягає поверх щойно поставленої камери, тож сам зникає й нікуди її не відносить.
  private tremble(seconds: number) {
    const { shaking } = this;
    if (!shaking) return;
    if (shaking.at >= SHAKE_SECONDS) {
      this.shaking = null;
      return;
    }
    const reach = shaking.strength * SHAKE_REACH * (this.eyes ? 1 : this.now.distance) * (1 - shaking.at / SHAKE_SECONDS);
    this.camera.translateX(Math.cos(shaking.at * 190) * reach);
    this.camera.translateY(Math.sin(shaking.at * 150) * reach);
    this.camera.updateMatrixWorld();
    shaking.at += seconds;
    this.isMoving = true;
  }

  /// Там, де камера спиниться, а не де вона зараз.
  placeAhead(camera: PerspectiveCamera) {
    const { want, clear } = this;
    this.place(camera, { ...want, distance: want.distance * clear.share, pitch: this.findWantedPitch() }, clear.lift);
  }

  private findWantedPitch = () => (this.clear.pitch > 0 ? Math.max(this.want.pitch, this.clear.pitch) : this.want.pitch);

  private place(camera: PerspectiveCamera, outlook: Outlook, lift: number) {
    const { yaw, pitch } = outlook;
    const { x, y, z } = this.findPosition(outlook, Math.max(pitch, ORBIT_PITCH.min));
    const raised = Math.max(lift, (this.findGroundCover?.(x, z) ?? -Infinity) + ABOVE_GROUND - y);
    camera.position.set(x, y + raised, z);
    camera.lookAt(x - Math.sin(yaw) * Math.cos(pitch), y + raised - Math.sin(pitch), z - Math.cos(yaw) * Math.cos(pitch));
    camera.updateMatrixWorld();
  }

  private easeClear(seconds: number) {
    const share = this.isCalm || this.isPlacedAnew ? 1 : 1 - Math.exp(-seconds * CLEAR_RATE);
    const most = share === 1 ? Infinity : findRiseSpeed(this.now.distance) * CLEAR_HURRY * seconds;
    const { eased, clear } = this;
    this.isPlacedAnew = false;
    this.eased = { ...clear, lift: eased.lift + clamp((clear.lift - eased.lift) * share, -most, most), share: eased.share + (clear.share - eased.share) * share };
  }

  private standInEyes({ at, pitch }: { at: Vector3; pitch: number }) {
    this.camera.position.copy(at);
    this.camera.lookAt(at.x - Math.sin(this.now.yaw) * Math.cos(pitch), at.y + Math.sin(pitch), at.z - Math.cos(this.now.yaw) * Math.cos(pitch));
    this.camera.updateMatrixWorld();
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
