import { createDice } from "./edit/scatter";
import type { WallNode } from "./nodes";

/// from, to — від середини стіни; top — від її низу. Усе в цілих міліметрах.
export type WallStep = { from: number; to: number; top: number };

/// Нижче — вже не стіна, а лаз: руїна не дає нового проходу.
export const LOWEST_STEP_MM = 1500;
const LINTEL_MM = 300;
const STEP_WIDTH = { least: 400, spread: 1200 };
const LEVELS = [1, 0.84, 0.68, 0.53];

type SteppedWall = Pick<WallNode, "size" | "openings"> & Partial<Pick<WallNode, "id" | "top" | "gable">>;

/// Щаблі зруйнованого верху — одне джерело для картинки, ходи, огляду й укриття. Рахуємо вниз від висоти стіни, тож габарит вузла не міняється.
export function listWallSteps(wall: SteppedWall): WallStep[] {
  const [length, height] = wall.size;
  const [left, right] = [-length / 2, length / 2];
  if (wall.top !== "broken" || wall.gable || height <= LOWEST_STEP_MM) return [{ from: left, to: right, top: height }];
  const roll = createDice(hashId(wall.id ?? ""));
  const edges = [left, ...splitLength(length, roll).map((edge) => Math.round(edge + left)), right];
  const levels = pickLevels(edges.length - 1, roll);
  return joinEqual(levels.map((level, index) => {
    const [from, to] = [edges[index], edges[index + 1]];
    const lintels = wall.openings.filter(({ at, width }) => at + width / 2 > from && at - width / 2 < to).map(({ sill, height: high }) => sill + high + LINTEL_MM);
    return { from, to, top: Math.min(height, Math.max(LOWEST_STEP_MM, Math.round(height * LEVELS[level] - roll() * height * 0.06 * Math.sign(level)), ...lintels)) };
  }));
}

export const findStepTop = (steps: readonly WallStep[], x: number) => (steps.find(({ to }) => x <= to) ?? steps[steps.length - 1]).top;

function splitLength(length: number, roll: () => number): number[] {
  const edges: number[] = [];
  const findNext = (from: number) => from + STEP_WIDTH.least + roll() * STEP_WIDTH.spread;
  for (let edge = findNext(0); edge < length - STEP_WIDTH.least; edge = findNext(edge)) edges.push(edge);
  return edges;
}

/// Один щабель лишається повної висоти: видно, якою стіна була.
function pickLevels(count: number, roll: () => number): number[] {
  const whole = Math.floor(roll() * count);
  const levels = Array.from({ length: count }, () => 0);
  for (const way of [1, -1])
    for (let index = whole + way; index >= 0 && index < count; index += way) {
      const others = [1, 2, 3].filter((level) => level !== levels[index - way]);
      levels[index] = others[Math.floor(roll() * others.length)];
    }
  return levels;
}

const joinEqual = (steps: readonly WallStep[]) =>
  steps.reduce<WallStep[]>((joined, step) => {
    const last = joined[joined.length - 1];
    if (last?.top === step.top) last.to = step.to;
    else joined.push({ ...step });
    return joined;
  }, []);

export const hashId = (id: string) => [...id].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619) >>> 0, 2166136261);
