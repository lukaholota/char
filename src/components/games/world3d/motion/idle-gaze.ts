import { Vector3 } from "three";
import type { Stand } from "./foot-planter";

const FAR = 4;
const HOLD_SECONDS = [2.6, 7.5] as const;
/// Від середини: вбік, вище й нижче очей, радіани.
const ASIDE = [0.22, 0.55] as const;
const HEIGHT = [-0.05, 0.07] as const;

/// Коли дивитися ні на кого, погляд блукає: то на один бік, то на другий, а найчастіше просто вперед.
export class IdleGaze {
  private dice: number;
  private aside: number;
  private height = 0;
  private left: number;

  constructor(seed: number) {
    this.dice = (Math.abs(Math.floor(seed * 6151)) % 2147483646) + 1;
    for (let mixed = 0; mixed < 3; mixed += 1) this.roll([0, 1]);
    this.aside = this.roll([0, 1]) < 0.5 ? -1 : 1;
    this.left = 0;
  }

  wander(head: Vector3, { spot, yaw }: Stand, seconds: number): Vector3 {
    this.left -= seconds;
    if (this.left <= 0) this.pickSpot();
    const way = yaw + this.aside;
    return new Vector3(Math.sin(way) * FAR, head.y + Math.tan(this.height) * FAR, Math.cos(way) * FAR).add(spot);
  }

  private pickSpot() {
    this.left = this.roll(HOLD_SECONDS);
    this.aside = this.roll([0, 1]) < 0.4 ? 0 : -Math.sign(this.aside || 1) * this.roll(ASIDE);
    this.height = this.roll(HEIGHT);
  }

  private roll([low, high]: readonly [number, number]): number {
    this.dice = (this.dice * 16807) % 2147483647;
    return low + (this.dice / 2147483647) * (high - low);
  }
}
