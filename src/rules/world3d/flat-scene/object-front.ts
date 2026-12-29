import type { WallNode } from "../nodes";
import { findGap, placeOnPlan, type Footprint } from "./footprint";

/// Картинки сейфів, на яких дверцят не видно: у решти вони внизу.
const HIDDEN_FRONT = /^safe-(large|medium-.*-b\d)/;
const NEAR_WALL_MM = 600;
const CLEARLY_NEARER_MM = 100;
const NEARLY_SQUARE = 1.05;

/// На скільки градусів повернути річ, щоб найближча стіна була в неї за спиною. 0 — стоїть як намальована.
export function findTurnFromWall(slug: string, footprint: Footprint, walls: readonly WallNode[]): number {
  if (!HIDDEN_FRONT.test(slug)) return 0;
  const { at, yaw, w, d } = footprint;
  const blocks = walls.map((wall): Footprint => ({ at: [wall.at[0], wall.at[2]], yaw: wall.yaw, w: wall.size[0], d: wall.size[2] }));
  const findBackGap = (turn: number) => Math.min(...blocks.map((block) => findGap(block, placeOnPlan({ at, yaw: yaw + turn }, 0, -d / 2))));
  const turns = Math.max(w / d, d / w) < NEARLY_SQUARE ? [0, 180, 90, 270] : [0, 180];
  const best = turns.reduce((kept, turn) => (findBackGap(turn) < findBackGap(kept) - CLEARLY_NEARER_MM ? turn : kept));
  return findBackGap(best) < NEAR_WALL_MM ? best : 0;
}
