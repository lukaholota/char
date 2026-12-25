import { canAct, type BudgetChange } from "../turn";
import { formatFeet } from "../units";

/// Дія, додаткова дія і ще одна від уміння чи закляття; далі рахує майстер (Р100).
export const PLAYER_DASHES = 3;

/// price — що людина платить чи отримує; refusal — чому сервер відмовить.
export type BudgetOffer = { change: BudgetChange; price: string | null; refusal: string | null };
type Mover = {
  budgetsMm: { walk: number; fly: number; climb: number; swim: number };
  spend: { spentMm: number; dashes: number };
  conditions: readonly string[];
  isInTurn: boolean;
  isMaster: boolean;
};

/// Ті самі умови, що в `findSpendAfterChange` і `planBudget`, лише словами й наперед. Бюджети тут уже з ривками.
export function listBudgetOffers(mover: Mover): BudgetOffer[] {
  return [...(mover.conditions.includes("prone") ? [offerStand(mover)] : []), ...(mover.isInTurn ? [offerDash(mover)] : [])];
}

function offerStand({ budgetsMm, spend, isInTurn }: Mover): BudgetOffer {
  const costMm = isInTurn ? Math.floor(budgetsMm.walk / (1 + spend.dashes) / 2) : 0;
  const refusal = !budgetsMm.walk ? "Швидкість 0: підвестися не вийде"
    : spend.spentMm + costMm > budgetsMm.walk ? `Щоб підвестися, треба ${formatFeet(costMm)} руху` : null;
  return { change: "stand", price: costMm ? `−${formatFeet(costMm)}` : null, refusal };
}

function offerDash({ budgetsMm, spend, conditions, isMaster }: Mover): BudgetOffer {
  const gainMm = (budgetsMm.walk || Math.max(budgetsMm.fly, budgetsMm.climb, budgetsMm.swim)) / (1 + spend.dashes);
  const refusal = !gainMm ? "Швидкість 0: ривок нічого не дасть"
    : isMaster ? null
    : !canAct(conditions) ? "Зараз не може діяти"
    : spend.dashes >= PLAYER_DASHES ? "Більше трьох ривків за хід дозволяє лише майстер" : null;
  return { change: "dash", price: `+${formatFeet(gainMm)}`, refusal };
}
