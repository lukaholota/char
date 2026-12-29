import { hasWords, splitWords } from "./object-words";

/// Висота в міліметрах; 0 — пласка картинка на підлозі. Перше влучання виграє.
type HeightRow = [words: string, height: number];

const ANYWHERE: readonly HeightRow[] = [
  ["shadow", 0], ["hole", 0], ["overlay", 0], ["logo", 0], ["notes", 0], ["runner", 0], ["cover", 0],
  ["leg", 0], ["band", 0], ["ash", 0], ["embers", 0], ["burnt", 0], ["tabletop", 60], ["lid", 60],
];

/// `other` — висота решти предметів категорії; без неї діє висота самої категорії.
const BY_CATEGORY: Record<string, { rows: readonly HeightRow[]; other?: number }> = {
  tables: { rows: [["fallen", 600], ["coffee", 450], ["base", 60], ["legs", 60], ["broken", 300]] },
  seating: { rows: [["fallen", 450], ["broken", 300], ["ottoman", 450], ["base", 60]] },
  beds: { rows: [["pillow", 150], ["rolled", 250], ["broken", 300], ["frame", 400], ["hammock", 900]] },
  cupboards: { rows: [["plaque", 0], ["door", 60], ["nightstand", 650], ["drawer", 850], ["dresser", 900], ["holder", 250], ["bookstand", 1200]] },
  storage: {
    rows: [
      ["door", 60], ["broken", 300], ["spilled", 250], ["torn", 400], ["leaking", 600], ["sack", 650], ["parcel pile", 700], ["parcel", 300], ["bucket", 370],
      ["basket", 420], ["fallen", 420], ["side", 650], ["luggage", 300], ["insert", 60], ["base", 300], ["safe small", 500],
    ],
  },
  light: {
    rows: [
      ["debris", 0], ["snuffer", 0], ["wax", 60], ["fallen", 120], ["broken", 120], ["tripod", 1000], ["ball", 150], ["stake", 1500], ["street", 3000],
      ["signal", 2000], ["funeral", 1200], ["firepit", 300], ["basin", 800], ["wall", 300], ["lantern", 350], ["candles", 250], ["candle", 300],
    ],
  },
  burial: { rows: [["grave", 0], ["dirt", 300], ["tombstone", 900]] },
  combat: {
    rows: [
      ["cannon tool", 0], ["door", 0], ["bolt", 0], ["arm", 0], ["target rope", 0], ["cap", 0], ["ammo", 350], ["cannonball pile", 350], ["cannonball", 150],
      ["fallen", 500], ["base", 500], ["dummy", 1700], ["armor stand", 1700], ["target", 1500], ["trebuchet", 4000], ["catapult", 1800], ["ballista", 1300],
      ["mantlet", 1500], ["barricade", 1200], ["battering", 1200], ["gatling", 1100], ["parrott", 1100], ["swivel", 1000], ["cauldron", 1000],
      ["cannon", 1000], ["mine", 800], ["arranged", 250], ["spike", 250], ["weapon rack", 1900],
    ],
    other: 0,
  },
  treasure: { rows: [["edge", 0], ["pile", 200], ["statue", 500], ["candelabra", 450], ["apparatus", 1800], ["figurine", 150]], other: 0 },
  gear: {
    rows: [["paper pile", 60], ["letter pile", 60], ["tower", 450], ["pile", 150], ["box", 250], ["backpack", 350], ["row", 250], ["line", 250], ["rack", 200], ["end", 200], ["bundle", 180], ["pan", 80], ["trap", 0]],
    other: 0,
  },
  torture: {
    rows: [
      ["spikes", 60], ["broken", 300], ["winch", 300], ["gallow", 3500], ["guillotine", 3000], ["maiden", 2000], ["wheel", 1800], ["stand", 1500], ["judas", 1200], ["chair", 1200],
      ["barrel", 950], ["table", 900], ["rack", 900], ["fallen", 900], ["bed", 700], ["cage", 1800], ["head crusher", 400], ["board", 60],
    ],
    other: 0,
  },
  workshop: {
    rows: [
      ["opening", 0], ["trough", 550], ["forge", 900], ["kiln", 1800], ["plug", 200], ["pit", 900], ["chimney", 2400], ["iv stand", 1700], ["rack", 1200], ["rail", 1200],
      ["chute", 450], ["ring", 60], ["crucible", 350], ["vice", 300], ["former", 300], ["mould", 80], ["slag", 80], ["arrangement", 300], ["equipment", 350], ["glassware", 180],
      ["vial", 150], ["anvil", 850],
    ],
    other: 0,
  },
  statues: {
    rows: [["floor", 0], ["glass", 0], ["splinters", 0], ["broken", 60], ["fallen", 350], ["sundial", 1000], ["pillar", 450], ["plank", 60], ["post", 150], ["debris", 200], ["rubble", 250]],
  },
  carts: { rows: [["mast", 150], ["sail", 60], ["oar", 60], ["wheel", 120], ["broken", 300], ["raft", 300], ["rowboat", 600], ["sailboat", 1000], ["cart", 1300], ["wagon", 1900]] },
  trees: { rows: [["branch", 200], ["stump", 500], ["log", 500], ["bush", 1500]] },
  rocks: { rows: [["pebble", 80], ["stepping", 80], ["stone", 400]] },
  underdark: { rows: [["egg", 400], ["cocoon", 600], ["geode", 500], ["sliver", 300], ["mushroom", 500], ["small", 500]] },
  rugs: { rows: [], other: 0 },
  bones: { rows: [], other: 0 },
  webs: { rows: [], other: 0 },
};

export function findPictureHeight(category: string, slug: string, categoryHeight: number): number {
  const words = splitWords(slug);
  const { rows = [], other = categoryHeight } = BY_CATEGORY[category] ?? {};
  return [...ANYWHERE, ...rows].find(([needs]) => hasWords(words, needs))?.[1] ?? other;
}

/// Ґрати, балки й крона: крізь таку річ видно, хоч яка вона висока. Решта високих речей огляд закриває.
const OPENWORK: Record<string, readonly string[]> = {
  light: ["stake", "signal", "street", "tripod"], combat: ["weapon rack", "dummy", "armor stand", "target", "trebuchet", "catapult"], torture: ["gallow", "guillotine", "wheel", "cage", "stand"],
  workshop: ["iv stand", "rack"], carts: ["mast"], trees: ["tree", "bush", "branch"],
};

export function isOpenwork(category: string, slug: string): boolean {
  const words = splitWords(slug);
  return !words.has("stump") && (OPENWORK[category] ?? []).some((needs) => hasWords(words, needs));
}
