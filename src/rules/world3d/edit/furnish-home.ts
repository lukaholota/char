import type { WorldNode } from "../nodes";
import type { MakeId } from "./document";
import { buildCorner, buildGroup, findRoom, placeCorner, put, type FloorSpot } from "./furnish-hall";
import type { Vignette } from "./vignette-sets";

export type HomePlan = FloorSpot & { seed: number; group: string };

/// Осі кутка: стіна на z = 0, кімната — у бік +z.
const BED = buildCorner("Спальний куток", [put("bed", -450, 1050), put("chest", 550, 320), put("hide", 560, 1500, 100)]);
const BED_BY_HEARTH = buildCorner("Постіль біля вогнища", [put("hearth", 550, 470), put("bed", -950, 1050), put("hide", 500, 1700, 100)]);
/// З першого погляду видно, хто тут живе: рибалка, травниця, тесля.
const TRADES = [
  buildCorner("Рибальський куток", [put("fishRack", -650, 480), put("fishingNet", 1100, 80, 180, 950), put("barrel", 700, 420), put("oilLamp", 700, 420, 160, 950), put("ropeCoil", 1350, 420, 40), put("basket", 1350, 1000, 20), put("bucket", 350, 1050, 60)]),
  buildCorner("Куток травниці", [put("table", -350, 560), put("dryHerbs", -350, 80, 180, 1550), put("bottles", -850, 480, 190, 784), put("openBook", -300, 640, 170, 784), put("candlestick", 200, 420, 0, 784), put("stool", -300, 1330, 20), put("clayJars", 1200, 460), put("basket", 1100, 1150, 40)]),
  buildCorner("Куток теслі", [put("workbench", -450, 500), put("toolRack", -450, 80, 180, 1300), put("oilLamp", 100, 420, 150, 970), put("floorStraw", -300, 1250, 6), put("stool", 150, 1300, 30), put("crate", 850, 440, 6), put("ropeCoil", 850, 440, 30, 816), put("basket", 1000, 1150, 15)]),
];

/// Ремесло під однією стіною, вогнище з постіллю — під іншою; де з проходом 5 футів вогнище не стає, лишається сама постіль.
export function furnishHome(nodes: readonly WorldNode[], plan: HomePlan, makeId: MakeId): WorldNode[] {
  const room = findRoom(nodes, plan.at);
  if (!room) return [];
  /// Сусідні хати різняться ремеслом, а кожне ремесло трапляється в кожному плані дому.
  const trade = TRADES[(plan.seed + Math.floor(plan.seed / 3)) % TRADES.length];
  let placed: ReturnType<typeof placeInTurn> = [];
  for (const corners of [[BED_BY_HEARTH, trade], [trade, BED_BY_HEARTH], [trade, BED]]) {
    placed = placeInTurn(nodes, room, corners, plan);
    if (placed.length === corners.length) break;
  }
  return placed.flatMap(({ corner, at, yaw }) => buildGroup(nodes, corner, 0, at, yaw, plan, plan.group, makeId, true).nodes);
}

/// Кожен наступний куток обминає попередні; що не вміщується, того немає.
function placeInTurn(nodes: readonly WorldNode[], room: NonNullable<ReturnType<typeof findRoom>>, corners: readonly Vignette[], plan: HomePlan) {
  const taken = [...room.taken];
  return corners.flatMap((corner) => {
    const place = placeCorner(nodes, { ...room, taken }, corner, plan);
    taken.push(...(place?.parts ?? []));
    return place ?? [];
  });
}
