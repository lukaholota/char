import { PerspectiveCamera, Vector3 } from "three";

/// 15–85°: нижче камера лягає на землю, вище губиться, де верх кадру.
const PITCH = { min: 0.262, max: 1.484 };
const DISTANCE = { min: 3.2, max: 78 };
const PAN_LIMIT = 90;
const EASE_RATE = 14;

export type Outlook = { target: Vector3; yaw: number; pitch: number; distance: number };

/// Камера на уявній штанзі: рука веде бажаний стан, а кадр мʼяко його наздоганяє.
export class CameraRig {
  readonly camera = new PerspectiveCamera(42, 1, 0.12, 420);
  readonly now: Outlook = { target: new Vector3(), yaw: 0.6, pitch: 0.82, distance: 24 };
  readonly want: Outlook = { target: new Vector3(), yaw: 0.6, pitch: 0.82, distance: 24 };
  isCalm = false;
  isMoving = false;
  /// Найменший нахил, за якого земля не стає між камерою й ціллю; бажаний нахил людини при цьому не псується.
  clearPitch: number = PITCH.min;
  /// «Очима героя»: камера стоїть у точці очей і лише повертається.
  private eyes: { at: Vector3; pitch: number } | null = null;

  get isInEyes() { return this.eyes !== null; }

  watchFrom(at: Vector3 | null) {
    this.eyes = at ? { at: at.clone(), pitch: this.eyes?.pitch ?? -0.08 } : null;
    this.resize(this.camera.aspect);
  }

  look(outlook: Partial<Outlook>, isInstant = false) {
    if (outlook.target) this.want.target.copy(outlook.target);
    this.want.yaw = outlook.yaw ?? this.want.yaw;
    this.want.pitch = clamp(outlook.pitch ?? this.want.pitch, PITCH.min, PITCH.max);
    this.want.distance = clamp(outlook.distance ?? this.want.distance, DISTANCE.min, DISTANCE.max);
    if (!isInstant) return;
    this.now.target.copy(this.want.target);
    Object.assign(this.now, { yaw: this.want.yaw, pitch: this.want.pitch, distance: this.want.distance });
  }

  /// Світ рухається рівно за пальцем: піксель на екрані — та сама точка землі.
  pan(deltaX: number, deltaY: number, viewHeight: number) {
    const metersPerPixel = (2 * this.now.distance * Math.tan((this.camera.fov * Math.PI) / 360)) / viewHeight;
    this.slide(-deltaX * metersPerPixel, (-deltaY * metersPerPixel) / Math.max(0.35, Math.sin(this.now.pitch)));
  }

  slide(right: number, back: number) {
    const [sin, cos] = [Math.sin(this.now.yaw), Math.cos(this.now.yaw)];
    this.want.target.x = clamp(this.want.target.x + right * cos + back * sin, -PAN_LIMIT, PAN_LIMIT);
    this.want.target.z = clamp(this.want.target.z - right * sin + back * cos, -PAN_LIMIT, PAN_LIMIT);
  }

  turn(deltaYaw: number, deltaPitch: number) {
    if (this.eyes) this.eyes.pitch = clamp(this.eyes.pitch - deltaPitch, -1.3, 1.3);
    if (this.eyes) return this.look({ yaw: this.want.yaw + deltaYaw });
    this.look({ yaw: this.want.yaw + deltaYaw, pitch: this.want.pitch + deltaPitch });
  }

  zoom(factor: number, towards?: Vector3 | null) {
    const before = this.want.distance;
    this.look({ distance: before * factor });
    if (!towards) return;
    const share = 1 - this.want.distance / before;
    this.want.target.x += (towards.x - this.want.target.x) * share;
    this.want.target.z += (towards.z - this.want.target.z) * share;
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

  update(seconds: number) {
    const share = this.isCalm ? 1 : 1 - Math.exp(-seconds * EASE_RATE);
    const { now, want } = this;
    const pitch = Math.max(want.pitch, this.clearPitch);
    now.target.lerp(want.target, share);
    now.yaw += (want.yaw - now.yaw) * share;
    now.pitch += (pitch - now.pitch) * share;
    now.distance += (want.distance - now.distance) * share;
    this.isMoving = now.target.distanceToSquared(want.target) > 1e-5 || Math.abs(now.yaw - want.yaw) + Math.abs(now.pitch - pitch) > 1e-4 || Math.abs(now.distance - want.distance) > 1e-3;
    if (this.eyes) return this.standInEyes(this.eyes);
    this.camera.position.copy(this.findPosition(now, now.pitch));
    this.camera.lookAt(now.target);
    this.camera.updateMatrixWorld();
  }

  private standInEyes({ at, pitch }: { at: Vector3; pitch: number }) {
    this.camera.position.copy(at);
    this.camera.lookAt(at.x - Math.sin(this.now.yaw) * Math.cos(pitch), at.y + Math.sin(pitch), at.z - Math.cos(this.now.yaw) * Math.cos(pitch));
    this.camera.updateMatrixWorld();
  }
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
