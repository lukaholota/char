import { findExhaustionPart } from "@/rules/exhaustion";
import type { Ruleset } from "@/rules/spell-buffs";
import type { WorldMoveMode } from "./path";
import type { WorldNode } from "./nodes";
import { buildSpiral, findSpiralStep, isSpiral } from "./spiral";
import { findDistanceMm, rotateFlat, toMm, type Vec3Mm } from "./units";

export type ActorSpeeds = { walk: number; fly: number; climb: number; swim: number };
const HELPLESS_CONDITIONS = ["paralyzed", "petrified", "stunned", "unconscious"];
export const ACTIONLESS_CONDITIONS = ["incapacitated", ...HELPLESS_CONDITIONS];
const STILL_CONDITIONS = ["grappled", "restrained", ...HELPLESS_CONDITIONS];

/// Недієздатний ходити може, а діяти — ні; решта цих станів забирає й те, й те.
export const canAct = (conditions: readonly string[]) => !conditions.some((condition) => ACTIONLESS_CONDITIONS.includes(condition));

/// Виснаження сповільнює кожну швидкість, а не саму ходьбу.
export function slowByExhaustion(speeds: ActorSpeeds, level: number, ruleset: Ruleset): ActorSpeeds {
  const { speedBonus = 0, speedMultiplier = 1, isSpeedZero = false } = findExhaustionPart(level, ruleset) ?? {};
  const slow = (feet: number) => (isSpeedZero ? 0 : Math.max(0, Math.floor((feet + speedBonus) * speedMultiplier)));
  return { walk: slow(speeds.walk), fly: slow(speeds.fly), climb: slow(speeds.climb), swim: slow(speeds.swim) };
}

/// Власна швидкість лазіння чи плавання має власну межу, навіть меншу за ходьбу; без неї рух коштує вдвічі, а межа — від ходьби.
export function findMoveBudgetMm(speeds: ActorSpeeds, mode: WorldMoveMode, conditions: readonly string[]): number {
  if (conditions.some((condition) => STILL_CONDITIONS.includes(condition))) return 0;
  if (mode === "fly") return toMm(speeds.fly);
  return toMm((mode === "climb" || mode === "swim" ? speeds[mode] : 0) || speeds.walk);
}

export type BudgetChange = "dash" | "stand";
export type TurnSpend = { spentMm: number; dashes: number };
export const FRESH_TURN: TurnSpend = { spentMm: 0, dashes: 0 };
type Mover = { speeds: ActorSpeeds; conditions: readonly string[]; spend: TurnSpend; isInTurn: boolean };

/// «Ривок» додає ще одну швидкість того режиму, яким рухаються, а не самої ходьби.
export const addDashes = (budgetMm: number, dashes: number) => budgetMm * (1 + dashes);

/// Витрата після «Ривка» чи підведення; null — руху бракує. Однаково в обох редакціях: підвестися коштує половину швидкості ходьби
/// без ривка, а платити можна й рухом від нього; з нульовою швидкістю не вийде ні те, ні те.
export function findSpendAfterChange(change: BudgetChange, { speeds, conditions, spend, isInTurn }: Mover): TurnSpend | null {
  const walkMm = findMoveBudgetMm(speeds, "walk", conditions);
  if (change === "dash") return walkMm || (["fly", "swim", "climb"] as const).some((mode) => findMoveBudgetMm(speeds, mode, conditions) > 0) ? { ...spend, dashes: spend.dashes + 1 } : null;
  if (!walkMm) return null;
  const spentMm = spend.spentMm + (isInTurn ? Math.floor(walkMm / 2) : 0);
  return spentMm > addDashes(walkMm, spend.dashes) ? null : { ...spend, spentMm };
}

export const buildTurnKey = (round: number, combatantId: number) => `${round}:${combatantId}`;

const PACE_MM_PER_SECOND: Record<WorldMoveMode, number> = { walk: 3600, fly: 6000, climb: 1800, swim: 2200, jump: 4200 };
const CRAWL_MM_PER_SECOND = 1300;
const DURATION_RANGE_MS = [250, 9000] as const;
export function findMoveDurationMs(lengthMm: number, mode: WorldMoveMode, conditions: readonly string[] = []): number {
  const pace = mode === "walk" && conditions.includes("prone") ? CRAWL_MM_PER_SECOND : PACE_MM_PER_SECOND[mode];
  return Math.round(Math.min(DURATION_RANGE_MS[1], Math.max(DURATION_RANGE_MS[0], (lengthMm / pace) * 1000)));
}

/// Гвинтом ідуть утричі повільніше: інакше за один крок тіло повертало б на три сходинки.
const SPIRAL_DRAG = 3;
/// Далі по висоті — вже інший виток.
const SPIRAL_REACH_MM = 300;
type Trail = { points: readonly Vec3Mm[]; mode: WorldMoveMode };

/// У скільки разів довше за рівний іде кожен відрізок шляху. Відстань і витрату руху це не міняє.
export function findLegDrags({ points, mode }: Trail, nodes: readonly WorldNode[]): number[] {
  const spirals = mode === "walk" ? nodes.flatMap((node) => (node.kind === "stairs" && isSpiral(node) ? [{ node, spiral: buildSpiral(node) }] : [])) : [];
  const isWinding = (from: Vec3Mm, to: Vec3Mm) => spirals.some(({ node, spiral }) => {
    const spot = rotateFlat((from[0] + to[0]) / 2 - node.at[0], (from[2] + to[2]) / 2 - node.at[2], -node.yaw);
    const y = (from[1] + to[1]) / 2 - node.at[1];
    const step = findSpiralStep(spiral, [spot.x, y, spot.z]);
    return step !== null && step.index < spiral.steps.length && Math.abs(step.top - y) < SPIRAL_REACH_MM;
  });
  return points.slice(1).map((to, index) => (isWinding(points[index], to) ? SPIRAL_DRAG : 1));
}

/// На скільки шлях для годинника довший, ніж для лінійки.
export const findDragMm = (trail: Trail, nodes: readonly WorldNode[]) =>
  findLegDrags(trail, nodes).reduce((sum, drag, index) => sum + (drag - 1) * findDistanceMm(trail.points[index], trail.points[index + 1]), 0);

/// Загін рушає по одному, від найближчого до мети: інакше у дверях фігурки пройшли б одна крізь одну.
const GROUP_GAP_MS = 350;
/// Гвинтом розрив росте разом із часом ходи, тож відстань між фігурками та сама.
export const findGroupGapMs = (paths: readonly Pick<Trail, "points">[], nodes: readonly WorldNode[]) =>
  GROUP_GAP_MS * Math.max(1, ...paths.flatMap(({ points }) => findLegDrags({ points, mode: "walk" }, nodes)));

/// 0° дивиться вздовж +Z, додатний кут веде до +X.
export function findFacing(from: readonly [number, number, number], to: readonly [number, number, number], previous: number): number {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  if (Math.hypot(dx, dz) < 1) return previous;
  return (Math.round((Math.atan2(dx, dz) * 180) / Math.PI) + 360) % 360;
}
