import type { PathRequest, WorldMoveMode } from "../path";
import { findMoveBudgetMm, type ActorSpeeds } from "../turn";

type Mover = { speeds: ActorSpeeds; strength: number; conditions: readonly string[] };
export type MoveAbility = Required<Pick<PathRequest, "ownSpeeds" | "strength" | "isCrawling">> & { budgetMm: number };

/// Чи вміє учасник так рухатись і на яких умовах; null — режим йому недоступний, хоч би що просив клієнт.
/// Однаково в обох редакціях: літає лише той, хто має швидкість польоту, лежачи не злетіти, не стрибнути й не полізти, а сушею лише повзуть.
export function findMoveAbility({ speeds, strength, conditions }: Mover, mode: WorldMoveMode): MoveAbility | null {
  const isCrawling = conditions.includes("prone");
  if (isCrawling && (mode === "fly" || mode === "jump" || mode === "climb")) return null;
  const budgetMm = findMoveBudgetMm(speeds, mode, conditions);
  if (budgetMm <= 0) return null;
  return { budgetMm, strength, isCrawling, ownSpeeds: (["climb", "swim"] as const).filter((own) => speeds[own] > 0) };
}
