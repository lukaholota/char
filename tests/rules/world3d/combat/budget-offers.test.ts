import { expect, it } from "vitest";
import { listBudgetOffers } from "@/rules/world3d/combat/budget-offers";
import { findSpendAfterChange } from "@/rules/world3d/turn";
import { toMm } from "@/rules/world3d/units";

const buildMover = (walkFeet: number, over: Partial<Parameters<typeof listBudgetOffers>[0]> = {}) => {
  const dashes = over.spend?.dashes ?? 0;
  const walk = toMm(walkFeet) * (1 + dashes);
  return { budgetsMm: { walk, fly: 0, climb: walk, swim: walk }, spend: { spentMm: 0, dashes }, conditions: ["prone"], isInTurn: true, isMaster: false, ...over };
};
const read = (...args: Parameters<typeof buildMover>) => listBudgetOffers(buildMover(...args)).map(({ change, price, refusal }) => [change, refusal ?? price]);

it("підвестися коштує половину швидкості без ривка, а ривок дає цілу", () => {
  expect(read(30)).toEqual([["stand", "−15 фт"], ["dash", "+30 фт"]]);
  expect(read(30, { spend: { spentMm: toMm(40), dashes: 1 } })).toEqual([["stand", "−15 фт"], ["dash", "+30 фт"]]);
});

it("поза ходом підвестися нічого не коштує, а ривка немає; хто стоїть, тому й підводитись нічого", () => {
  expect(read(30, { isInTurn: false })).toEqual([["stand", null]]);
  expect(read(30, { conditions: [] })).toEqual([["dash", "+30 фт"]]);
});

it("відмова названа словами", () => {
  expect(read(0)).toEqual([["stand", "Швидкість 0: підвестися не вийде"], ["dash", "Швидкість 0: ривок нічого не дасть"]]);
  expect(read(30, { spend: { spentMm: toMm(20), dashes: 0 } })[0]).toEqual(["stand", "Щоб підвестися, треба 15 фт руху"]);
  expect(read(30, { conditions: ["incapacitated"] })).toEqual([["dash", "Зараз не може діяти"]]);
  expect(read(30, { conditions: [], spend: { spentMm: 0, dashes: 3 } })).toEqual([["dash", "Більше трьох ривків за хід дозволяє лише майстер"]]);
});

it("майстрові не заважають ні стани, ні кількість ривків; летуна без ходьби ривок теж пришвидшує", () => {
  expect(read(30, { conditions: ["incapacitated"], isMaster: true, spend: { spentMm: 0, dashes: 4 } })).toEqual([["dash", "+30 фт"]]);
  expect(read(0, { conditions: [], budgetsMm: { walk: 0, fly: toMm(60), climb: 0, swim: 0 } })).toEqual([["dash", "+60 фт"]]);
});

it("картка й сервер відмовляють у тих самих випадках", () => {
  for (const walkFeet of [0, 25, 30]) for (const dashes of [0, 1]) for (const spentFeet of [0, 14, 15, 16, 30, 45, 60]) {
    const spend = { spentMm: toMm(spentFeet), dashes };
    const offers = listBudgetOffers(buildMover(walkFeet, { spend, isMaster: true }));
    const speeds = { walk: walkFeet, fly: 0, climb: 0, swim: 0 };
    for (const { change, refusal } of offers) {
      const isAllowed = findSpendAfterChange(change, { speeds, conditions: ["prone"], spend, isInTurn: true }) !== null;
      expect([walkFeet, dashes, spentFeet, change, refusal === null]).toEqual([walkFeet, dashes, spentFeet, change, isAllowed]);
    }
  }
});
