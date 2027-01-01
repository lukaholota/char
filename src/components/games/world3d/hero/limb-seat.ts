import { Vector3 } from "three";
import type { BodyGirth } from "../motion/body-girth";
import type { Cage } from "./cage";
import type { SwayBone } from "./tailored-parts";

/// Корінь руки лишається ледь під одягом, щоб плече виходило з нього без щілини.
const SUNKEN = 0.01;
/// Корінь зміщується ще й уперед, інакше на кремезному тілі рука ховається за черевом.
const AHEAD = 0.2;

export type LimbSeat = (spots: Float32Array, rests: ArrayLike<number>) => Float32Array;

/// На кремезному тілі друга пара рук виїжджає на поверхню одягу й лишається цілою: клітка тіла згинала б її за черевом.
/// share — наскільки тіло кремезне, від 0 до 1.
export function seatLimbs(bones: readonly SwayBone[], cage: Cage, clothed: BodyGirth, size: number, share: number): LimbSeat {
  const arms = bones.filter((_, at) => at % 2 === 0).map(({ head }) => {
    const ahead = new Vector3().fromArray(cage.push(Float32Array.from(head)));
    ahead.z += AHEAD;
    return { head, root: (clothed.settle(ahead, -SUNKEN) ?? ahead).toArray() };
  });
  return (spots, rests) => {
    for (let at = 0; at < spots.length; at += 1) {
      const axis = at % 3;
      const { head, root } = arms.find(({ head: [x] }) => x! * rests[at - axis]! > 0) ?? arms[0]!;
      spots[at] += ((rests[at]! - head[axis]!) * size + root[axis]! - spots[at]!) * share;
    }
    return spots;
  };
}
