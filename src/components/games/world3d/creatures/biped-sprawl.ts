import { MathUtils, Quaternion, Vector3 } from "three";
import { readTurn, type CreatureRig, type LegChain } from "./creature-rig";

/// Лежачи на спині: зсув кістки від батьківської та розтяг тіла навколо неї. Поперек опускається до землі, живіт осідає вбік, потилиця дістає опори.
const SLUMP: Record<string, { shift: readonly [number, number, number]; size?: readonly [number, number, number] }> = {
  loin: { shift: [0.03, 0, -0.11], size: [1.15, 1, 0.9] },
  spine: { shift: [-0.012, 0, 0.035], size: [1.09, 1, 0.92] },
  chest: { shift: [-0.018, 0, 0.04] },
  neck: { shift: [0, 0, -0.13] },
  head: { shift: [0, 0, -0.13] },
};
/// Ліва нога зігнута й відкинута коліном назовні, права майже пряма. Метри моделі від кульшового суглоба та градуси.
const LEGS = [
  { out: 0.3, down: 0.44, splay: 62, fold: 20 },
  { out: 0.2, down: 0.63, splay: 40, fold: 30 },
] as const;
const ANKLE_HIGH = 0.13;

export function slumpBody(rig: CreatureRig, limp: number) {
  for (const [name, { shift, size = [1, 1, 1] }] of Object.entries(SLUMP)) {
    const bone = rig.find(name);
    if (bone < 0) continue;
    rig.shifts[bone].set(...shift).multiplyScalar(limp);
    rig.sizes[bone].set(1, 1, 1).lerp(new Vector3(...size), limp);
  }
}

/// Кладе щиколотку на підлогу: goal стає місцем носка, а повертаються згин стопи й виворіт ноги.
export function sprawlLeg(rig: CreatureRig, leg: LegChain, at: number, goal: Vector3, limp: number, floor: number): { fold: number; splay: number } {
  const { out, down, splay, fold } = LEGS[at % 2];
  const side = Math.sign(leg.home.x);
  const body = rig.turns[leg.parent];
  const ankle = new Vector3(side * out, -down, 0).applyQuaternion(body).add(rig.spots[leg.upper]).setY(floor + ANKLE_HIGH);
  const foot = body.clone().multiply(readTurn(fold, side * splay, 0, new Quaternion()));
  goal.lerp(ankle.add(leg.restDistal.clone().applyQuaternion(foot)), limp);
  return { fold: fold * limp, splay: side * splay * MathUtils.smoothstep(limp, 0, 1) };
}
