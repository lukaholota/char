import type { Color, Vector3 } from "three";
import type { ReachMap } from "../spell-field";
import type { EffectSpirits } from "./effect-spirits";
import { findSpiritKind } from "./spirit-shapes";

const RIDES = { near: 0.52, far: 0.78, meters: 1.5 };
const SPIRIT_HALF = 0.95;
const NEAREST = 0.9;
const LOOK_AHEAD = [-0.3, -0.1, 0.1, 0.3, 0.55];
const between = (roll: () => number, low: number, high: number) => low + (high - low) * roll();

type Rider = { id: number; orbit: number; free: number; speed: number; start: number; height: number; seed: number; tilt: number; bornAt: number };
type Ride = { feet: Vector3; radius: number; count: number; bornAt: number; staggers: number; lasts: number; roll: () => number; core: Color; edge: Color; isStill: boolean; slot?: number; isFell?: boolean };

/// Коло духів довкола одного героя: іде за ним, притискається перед стіною й розходиться, коли чари спадають.
export class SpiritRiders {
  private readonly riders: Rider[];
  private before: number;
  private readonly isStill: boolean;

  constructor(private readonly spirits: EffectSpirits, { feet, radius, count, bornAt, staggers, lasts, roll, core, edge, isStill, slot, isFell }: Ride) {
    [this.before, this.isStill] = [bornAt, isStill];
    this.riders = Array.from({ length: count }, (_, index) => {
      const isNear = index % 3 === 0;
      const lane = radius * (isNear ? RIDES.near : RIDES.far);
      const mates = isNear ? Math.ceil(count / 3) : count - Math.ceil(count / 3);
      const orbit = lane * between(roll, 0.94, 1.04);
      const speed = ((isNear ? -1 : 1) * RIDES.meters) / lane;
      const start = (((isNear ? index / 3 : index - Math.ceil(index / 3)) + roll() * 0.25) / mates) * Math.PI * 2;
      const rider = { orbit, free: orbit, speed, start, height: between(roll, 0.92, 1.12), seed: roll(), tilt: between(roll, 0.05, 0.3), bornAt: bornAt + index * staggers };
      const id = spirits.raise({ place: [feet.x, feet.y, feet.z, rider.bornAt], path: [orbit, speed, start, between(roll, 0.15, 0.55)], look: [lasts - index * staggers, rider.height, rider.seed, rider.tilt], kind: findSpiritKind(index, isFell) }, core, edge, slot === undefined ? undefined : slot + index);
      return { ...rider, id };
    });
  }

  moveTo({ x, y, z }: Vector3) {
    this.riders.forEach(({ id }) => this.spirits.move(id, "iPlace", x, y, z));
  }

  /// Перед стіною дух притискається до заклинача, а не йде крізь неї.
  keepClear(reach: ReachMap, now: number) {
    const ease = now <= this.before ? 1 : 1 - Math.exp((this.before - now) * 5);
    this.before = Math.max(this.before, now);
    for (const rider of this.riders) {
      const { id, orbit, speed, start, bornAt } = rider;
      const turn = start + (this.isStill ? 0 : speed * Math.max(0, now - bornAt));
      const free = Math.min(...LOOK_AHEAD.map((ahead) => { const at = turn + ahead * Math.sign(speed); return reach.read([Math.cos(at), 0, Math.sin(at)]); })) - SPIRIT_HALF;
      rider.free += (Math.max(NEAREST, Math.min(orbit, free)) - rider.free) * ease;
      this.spirits.move(id, "iPath", rider.free, speed, start);
    }
  }

  leave(now: number, seconds: number) {
    this.riders.forEach(({ id, bornAt, height, seed }) => this.spirits.move(id, "iLook", Math.max(0.01, now - bornAt + seconds), height, seed));
  }
}
