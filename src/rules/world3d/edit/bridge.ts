import type { BridgeNode } from "../nodes";
import { roundVec, type Vec3Mm } from "../units";

export type BridgePlan = { from: Vec3Mm; to: Vec3Mm; width: number; style: BridgeNode["style"]; rise: number };

const THICKNESS = { stone: 700, planks: 220, rope: 140 } as const;
export const BRIDGE_OVERLAP_MM = 250;
const LEAST_LENGTH_MM = 600;

/// Міст сам знаходить нахил між берегами; кінці трохи заходять на опору, щоб нога не потрапила в щілину.
export function buildBridge({ from, to, width, style, rise }: BridgePlan, id: string): BridgeNode | null {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const length = Math.hypot(dx, dz);
  if (length < LEAST_LENGTH_MM) return null;
  const drop = Math.round(to[1] - from[1]);
  return {
    id, kind: "bridge", at: roundVec([(from[0] + to[0]) / 2, from[1], (from[2] + to[2]) / 2]), yaw: Math.round(((Math.atan2(dx, dz) * 180) / Math.PI) * 100) / 100 + 0,
    size: [width, THICKNESS[style], Math.round(length + BRIDGE_OVERLAP_MM * 2)], style, rise, name: "Міст", ...(drop && { drop }),
  };
}
