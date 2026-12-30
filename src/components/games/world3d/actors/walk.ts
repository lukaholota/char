import { MathUtils, Vector3 } from "three";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldActorMove } from "@/rules/world3d/protocol";
import { findLegDrags } from "@/rules/world3d/turn";

/// Крутіше за це тіло лізе: лазінням — усюди, де не встояти, пішки — лише драбиною чи уступом.
const STEEP = { climb: 1.05, walk: 1.6 };
/// Заради нижчого уступу герой не розвертається.
const LONG_DESCENT = 1;
const TURNS_AHEAD = 0.3;
/// Плавець лежить і довший за своє місце: перед поворотом і кінцем шляху він випростується, щоб не зайти в стіну.
const LYING = { speed: 1.6, seconds: 0.55 };
/// Гвинтові сходи правила ведуть ламаною від сходинки до сходинки: тіло йде серединою відрізка на reach метрів у кожен бік, а повертається на lead секунд раніше, бо поворот його наздоганяє.
const WINDING = { reach: 0.35, lead: 0.14, rate: 8 };
const SAMPLES = [-1, -0.5, 0, 0.5, 1];

/// Прохід уже підтвердженим шляхом: сервер дав точки й тривалість, клієнт лише плавно їх проходить.
export class Walk {
  private readonly points: Vector3[];
  private readonly reaches: number[] = [0];
  /// Той самий шлях для годинника: повільні відрізки в ньому довші.
  private readonly drags: number[];
  private readonly clock: number[] = [0];
  /// Куди дивиться тіло на спуску: лицем до схилу, задом наперед, як на драбині.
  private readonly slopes: (Vector3 | null)[];
  private at: number;
  private reach = 0;
  private segment = 1;
  /// Наскільки тіло зараз кружляє гвинтом.
  winding = 0;

  constructor(private readonly move: WorldActorMove, nodes: readonly WorldNode[] = []) {
    this.points = move.points.map(([x, y, z]) => new Vector3(x / 1000, y / 1000, z / 1000));
    this.points.slice(1).forEach((point, index) => this.reaches.push(this.reaches[index] + point.distanceTo(this.points[index])));
    this.drags = findLegDrags(move, nodes);
    this.drags.forEach((drag, index) => this.clock.push(this.clock[index] + drag * (this.reaches[index + 1] - this.reaches[index])));
    this.slopes = this.findDescents();
    this.at = move.ageMs / 1000;
  }

  get speed() {
    return this.clock[this.clock.length - 1] / Math.max(0.001, this.move.durationMs / 1000) / (this.drags[this.segment - 1] ?? 1);
  }

  get length() {
    return this.reaches[this.reaches.length - 1];
  }

  get ageMs() {
    return this.at * 1000;
  }

  get leftMs() {
    return Math.max(0, this.move.durationMs - this.ageMs);
  }

  get start() {
    return this.move.points[0];
  }

  /// Загін рушає по черзі: сервер дає відʼємну давність тому, хто ще чекає.
  get isWaiting() {
    return this.at < 0;
  }

  /// false — шлях пройдено.
  step(seconds: number, spot: Vector3, heading: Vector3, isWinding = false): boolean {
    this.at += seconds;
    if (this.isWaiting) {
      spot.copy(this.points[0]);
      heading.set(0, 0, 0);
      return true;
    }
    const share = Math.min(1, (this.at * 1000) / this.move.durationMs);
    const reach = (this.reach = this.findReach(share * this.clock[this.clock.length - 1]));
    const index = (this.segment = this.locate(reach, spot));
    const [from, to] = this.findSegment(index);
    if (this.move.mode === "jump") spot.y += Math.sin(share * Math.PI) * Math.min(2.4, 0.3 + this.length * 0.18);
    const ahead = this.reaches.findIndex((value) => value >= reach + TURNS_AHEAD);
    const slope = this.slopes[index] ?? this.slopes[ahead];
    if (slope) heading.copy(slope);
    else heading.subVectors(to, from);
    this.winding = MathUtils.clamp(this.winding + (isWinding ? 1 : -1) * WINDING.rate * seconds, 0, 1);
    if (this.winding) this.roundOff(reach, spot, heading);
    return share < 1;
  }

  private roundOff(reach: number, spot: Vector3, heading: Vector3) {
    const far = Math.min(WINDING.reach * this.winding, reach, this.length - reach);
    const points = SAMPLES.map((side) => this.findPoint(reach + side * far));
    spot.copy(points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(SAMPLES.length));
    const ahead = reach + this.speed * WINDING.lead * this.winding;
    heading.subVectors(this.findPoint(ahead + WINDING.reach), this.findPoint(Math.min(ahead, this.length) - WINDING.reach));
  }

  private findPoint(reach: number) {
    const point = new Vector3();
    this.locate(MathUtils.clamp(reach, 0, this.length), point);
    return point;
  }

  /// Швидкість, за якою плавець лягає: що менше прямого шляху попереду, то вона нижча.
  get swimSpeed() {
    const [from, to] = this.findSegment(this.segment);
    const flat = measureFlat(from, to);
    if (flat < 0.01) return 0;
    const [here, ahead] = [new Vector3(), new Vector3()];
    this.locate(this.reach, here);
    this.locate(Math.min(this.length, this.reach + this.speed * LYING.seconds), ahead);
    const room = ((ahead.x - here.x) * (to.x - from.x) + (ahead.z - here.z) * (to.z - from.z)) / flat;
    return MathUtils.clamp((room * LYING.speed) / (this.speed * LYING.seconds), 0, this.speed);
  }

  private findSegment(index: number) {
    return [this.points[index - 1] ?? this.points[0], this.points[index] ?? this.points[0]] as const;
  }

  private findReach(time: number) {
    const index = Math.max(1, this.clock.findIndex((value) => value >= time - 1e-6));
    return Math.min(this.length, this.reaches[index - 1] + (time - this.clock[index - 1]) / (this.drags[index - 1] ?? 1));
  }

  /// Ставить точку на шлях і віддає номер її відрізка.
  private locate(reach: number, into: Vector3) {
    const index = Math.max(1, this.reaches.findIndex((value) => value >= reach - 1e-6));
    const part = (reach - (this.reaches[index - 1] ?? 0)) / Math.max(1e-6, (this.reaches[index] ?? 0) - (this.reaches[index - 1] ?? 0));
    into.lerpVectors(...this.findSegment(index), MathUtils.clamp(part, 0, 1));
    return index;
  }

  /// Для кожного відрізка — напрямок обличчя, якщо він належить довгому крутому спуску.
  private findDescents() {
    const { points } = this;
    const slopes: (Vector3 | null)[] = points.map(() => null);
    const steep = this.move.mode === "climb" ? STEEP.climb : this.move.mode === "walk" ? STEEP.walk : Infinity;
    const isDescent = (at: number) => at < points.length && points[at - 1].y - points[at].y > Math.max(1e-3, steep * measureFlat(points[at - 1], points[at]));
    for (let start = 1, end = 1; start < points.length; start = end = Math.max(end, start + 1)) {
      while (isDescent(end)) end += 1;
      if (end === start || points[start - 1].y - points[end - 1].y < LONG_DESCENT) continue;
      for (let at = start; at < end; at += 1) {
        const isSheer = measureFlat(points[at - 1], points[at]) < 0.01;
        slopes[at] = isSheer ? (slopes[at - 1] ?? (at > 1 ? new Vector3().subVectors(points[at - 2], points[at - 1]) : null)) : new Vector3().subVectors(points[at - 1], points[at]);
      }
    }
    return slopes;
  }
}

const measureFlat = (from: Vector3, to: Vector3) => Math.hypot(to.x - from.x, to.z - from.z);

export const isWalkAlive = (move: WorldActorMove | null): move is WorldActorMove => !!move && move.points.length > 1 && move.ageMs < move.durationMs;
