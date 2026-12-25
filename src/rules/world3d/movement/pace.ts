import type { PathRequest } from "../path";
import type { Surface } from "../space";

export type Footing = Pick<Surface, "isDifficult" | "isDeep" | "isWading"> & { isWall?: true; isAir?: true };
/// Ціна міліметра: own — власною швидкістю режиму, foot — швидкістю ходьби.
export type Factors = { own: number; foot: number };
/// Скільки всього можна витратити, рухаючись власною швидкістю режиму та ходьбою. Витрата на обидві спільна.
export type Limits = { ownMm: number; footMm: number };
export type Pace = { hasOwnSpeed: boolean; findFactors: (footing: Footing, crowd: number) => Factors };

export const WALL: Footing = { isDifficult: false, isWall: true };
export const AIR: Footing = { isDifficult: false, isAir: true };
export const DEEP: Footing = { isDifficult: true, isDeep: true };

/// Надбавки складаються: повзти крізь хащі — три фути за один. Власна швидкість плавання чи лазіння діє лише у воді чи на стіні:
/// сушею істота йде, хоч би який режим обрала.
export function buildPace({ mode, ownSpeeds = [], isCrawling = false }: Pick<PathRequest, "mode" | "ownSpeeds" | "isCrawling">): Pace {
  const [canSwim, canClimb] = [mode === "swim" && ownSpeeds.includes("swim"), mode === "climb" && ownSpeeds.includes("climb")];
  const rate = ({ isDifficult, isDeep, isWading, isWall, isAir }: Footing, crowd: number): Factors => {
    const isOwn = isAir || (isWall && canClimb) || ((isDeep || isWading) && canSwim);
    /// Важка місцевість двічі не рахується: діє дорожче з двох — земля чи те, крізь що йдуть.
    const extra = Math.max(crowd - 1, Number(isDifficult && !isDeep));
    return { own: isOwn ? crowd : Infinity, foot: isAir ? Infinity : 1 + extra + Number(isDeep || isWall || false) + Number(isCrawling && !isDeep) };
  };
  /// Пошук питає ціну на кожному кроці, а різних відповідей — жменя.
  const known = new Map<number, Factors>();
  return {
    hasOwnSpeed: mode === "fly" || canSwim || canClimb,
    findFactors: (footing, crowd) => {
      const key = (footing.isDifficult ? 1 : 0) + (footing.isDeep ? 2 : 0) + (footing.isWading ? 4 : 0) + (footing.isWall ? 8 : 0) + (footing.isAir ? 16 : 0) + crowd * 32;
      const factors = known.get(key) ?? rate(footing, crowd);
      known.set(key, factors);
      return factors;
    },
  };
}

export const widenLimits = ({ ownMm, footMm }: Limits, stretch: number, slackMm = 0): Limits => ({ ownMm: ownMm * stretch + slackMm, footMm: footMm * stretch + slackMm });

/// Скільки ще пройти такою місцевістю до межі: спершу власною швидкістю, далі ходьбою, якщо від неї щось лишилось.
export function findReachMm(spentMm: number, { own, foot }: Factors, { ownMm, footMm }: Limits): number {
  const ownPartMm = own === Infinity ? 0 : Math.max(0, (ownMm - spentMm) / own);
  if (ownPartMm === Infinity || foot === Infinity) return ownPartMm;
  return ownPartMm + Math.max(0, (footMm - Math.max(spentMm, ownPartMm > 0 ? ownMm : 0)) / foot);
}

/// Загальна витрата після відтинка; Infinity — руху бракує.
export function spendMove(spentMm: number, lengthMm: number, { own, foot }: Factors, { ownMm, footMm }: Limits): number {
  const ownPartMm = own === Infinity ? 0 : Math.min(lengthMm, Math.max(0, (ownMm - spentMm) / own));
  const ownSpentMm = ownPartMm > 0 ? spentMm + ownPartMm * own : spentMm;
  if (ownPartMm >= lengthMm) return ownSpentMm;
  const totalMm = ownSpentMm + (lengthMm - ownPartMm) * foot;
  return totalMm <= footMm ? totalMm : Infinity;
}
