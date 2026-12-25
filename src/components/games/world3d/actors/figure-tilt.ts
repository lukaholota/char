import { MathUtils, type Object3D } from "three";
import type { ActName } from "../motion/hero-motion";
import { LEANS, PRONE_FALL } from "./portrait-figure";

const FALL_ANGLE = Math.PI / 2;
const FALL_RATE = 2.6;

/// Рухи моделі, що сама рухатися не вміє: нахил замість удару, перевал замість кроку, а падає вона цілою.
export class FigureTilt {
  private lean: { angle: number; seconds: number; contact: number; at: number } | null = null;
  private stride = 0;
  private fall = 0;
  private isDown = false;
  private isProne = false;

  /// Довгий звір лягає на бік, людина — долілиць.
  constructor(private readonly tip: Object3D, private readonly size: { width: number; height: number; depth: number }, private readonly isCalm: boolean) {}

  get isLying() { return this.isDown; }

  update(speed: number, seconds: number) {
    this.fall += MathUtils.clamp(this.restingFall - this.fall, -seconds * FALL_RATE, seconds * FALL_RATE);
    const { width, height, depth } = this.size;
    const isSideways = depth > height;
    const drop = this.fall * this.fall * FALL_ANGLE;
    const step = this.readStep(speed, seconds);
    this.tip.rotation.set(this.readLean(seconds) + (isSideways ? 0 : drop), 0, step * 0.055 + (isSideways ? drop : 0));
    this.tip.position.y = Math.abs(step) * 0.045 + (Math.sin(drop) * (isSideways ? width : depth)) / 2;
  }

  play(act: ActName): number {
    const lean = LEANS[act];
    if (!lean || this.isDown) return 0;
    this.lean = { ...lean, at: 0 };
    return lean.contact;
  }

  setDown(isDown: boolean, isInstant: boolean) {
    this.isDown = isDown;
    if (isDown) this.lean = null;
    if (isInstant) this.fall = this.restingFall;
  }

  setProne(isProne: boolean, isInstant: boolean) {
    this.isProne = isProne;
    if (isInstant) this.fall = this.restingFall;
  }

  private get restingFall() {
    return this.isDown ? 1 : this.isProne ? PRONE_FALL : 0;
  }

  private readLean(seconds: number): number {
    if (!this.lean) return 0;
    this.lean.at += seconds;
    const { at, contact, angle, seconds: whole } = this.lean;
    if (at >= whole) this.lean = null;
    return angle * MathUtils.smoothstep(at < contact ? at / contact : Math.max(0, 1 - (at - contact) / (whole - contact)), 0, 1);
  }

  private readStep(speed: number, seconds: number): number {
    this.stride = this.isCalm || speed < 0.05 || this.isDown ? 0 : this.stride + seconds * Math.min(9, 4 + speed * 1.4);
    return Math.sin(this.stride);
  }
}
