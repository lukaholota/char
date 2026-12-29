import type { OutlinedModel } from "./model-outlines";
import { hasWords, splitWords } from "./object-words";

/// needs — усі слова мають бути в назві файла, not — жодного. isRow — довгу річ складаємо з кількох моделей поспіль.
/// isAnySize — розмір моделі сміливо йде за картинкою цілком, без розтягу.
export type ObjectModel = { model: OutlinedModel; isRow?: true; isAnySize?: true };
type ModelRule = ObjectModel & { needs: string; not?: string };

/// Уламок, кришка чи накриття — ще не сама річ.
const PARTS = new Set("arrangement band base broken burnt cap corner cover damaged door embers fallen filled halfcircle hole leaking leg legs lid notes oval part poligon runner scraps shadow spilled torn unbound upsidedown".split(" "));

/// Перше влучання виграє. Немає рядка — річ лишається картинкою: чужа модель гірша за її справжній вигляд.
const MODELS: Record<string, readonly ModelRule[]> = {
  storage: [
    { needs: "treasure chest", model: "chest" },
    ...["oil", "tar", "water", "wine"].map((liquid): ModelRule => ({ needs: `barrel ${liquid}`, model: "openBarrel" })),
    { needs: "barrel", not: "covered side", model: "barrel" },
    { needs: "keg", not: "side", model: "barrel" },
    { needs: "safe", not: "door", model: "safe" },
    { needs: "sack", not: "open", model: "sack" },
    { needs: "sack open coal", model: "coalSack" },
    { needs: "sack open", not: "empty grain soil transparent", model: "openSack" },
    { needs: "sack open", model: "grainSack" },
    { needs: "bucket", model: "bucket" },
    { needs: "basket bin", model: "basket" },
  ],
  tables: [
    { needs: "table round", model: "roundTable" },
    { needs: "table fancy round", model: "roundTable" },
    { needs: "desk rectangle", model: "desk" },
    { needs: "bar", not: "flap", model: "counter", isRow: true },
    { needs: "bench", model: "bench", isRow: true },
    { needs: "seat", model: "bench" },
    { needs: "table", not: "coffee desk glass metal stone torment misc", model: "table" },
  ],
  seating: [
    { needs: "bench", not: "stone", model: "bench", isRow: true },
    { needs: "stool", not: "stone", model: "stool" },
    { needs: "armchair", model: "armchair" },
    { needs: "throne", model: "armchair" },
    { needs: "chair", not: "stone barber scissor", model: "chair" },
  ],
  beds: [
    { needs: "bed", not: "frame", model: "bed" },
    { needs: "bedding", model: "bedroll" },
    { needs: "sleeping bag", not: "rolled", model: "bedroll" },
  ],
  cupboards: [
    { needs: "bookcase", model: "bookcase", isRow: true },
    { needs: "cupboard", model: "cupboard", isRow: true },
    { needs: "bookshelf", model: "bookcase", isRow: true },
    { needs: "shelf", not: "corner", model: "shelf", isRow: true },
    { needs: "wardrobe", model: "wardrobe" },
    { needs: "bookstand", not: "stone", model: "lectern" },
  ],
  light: [
    { needs: "campfire", not: "ash", model: "campfire" },
    { needs: "bonfire", model: "campfire", isAnySize: true },
    { needs: "brazier", model: "brazier", isAnySize: true },
    { needs: "candle", not: "wax fancy snuffer", model: "candlestick" },
    { needs: "candle holder", model: "candlestick" },
    { needs: "firewood", model: "firewood" },
  ],
  altars: [{ needs: "altar", model: "altar" }],
  gear: [
    { needs: "rope bundle", not: "pitons", model: "ropeCoil" },
    { needs: "scroll pile", model: "scrolls" },
  ],
  combat: [{ needs: "weapon rack", model: "weaponRack", isRow: true }],
  torture: [
    { needs: "cage metal", not: "bed", model: "cage" },
    { needs: "stocks", model: "stocks" },
  ],
  burial: [
    { needs: "sarcophagus", model: "sarcophagus" },
    { needs: "coffin", model: "coffin" },
  ],
  workshop: [{ needs: "anvil", not: "stand", model: "anvil" }],
  statues: [{ needs: "rubble pile", model: "ruin-pile", isAnySize: true }],
  carts: [
    { needs: "cart", model: "emptyCart" },
    { needs: "rowboat", model: "rowboat" },
  ],
  trees: [
    { needs: "bare tree", model: "deadTree", isAnySize: true },
    { needs: "fir tree", not: "stump", model: "pine", isAnySize: true },
    { needs: "fir stump", model: "stump", isAnySize: true },
    { needs: "log", model: "log", isAnySize: true },
    { needs: "bush", model: "bush", isAnySize: true },
    { needs: "tree", not: "branch", model: "oak", isAnySize: true },
  ],
  rocks: [
    { needs: "boulder", model: "boulder", isAnySize: true },
    { needs: "rock", not: "stalagmite", model: "boulder", isAnySize: true },
    { needs: "stalagmite", model: "stalagmite", isAnySize: true },
  ],
  underdark: [
    { needs: "crystal cluster", not: "multicolor1 multicolor2 multicolor3", model: "crystalCluster", isAnySize: true },
    { needs: "mushroom large", model: "mushrooms", isAnySize: true },
  ],
};

export function findObjectModel(category: string, slug: string): ObjectModel | null {
  const words = splitWords(slug);
  if ([...PARTS].some((part) => words.has(part))) return null;
  const isRuledOut = (not = "") => not.split(" ").some((word) => words.has(word));
  return MODELS[category]?.find(({ needs, not }) => hasWords(words, needs) && !isRuledOut(not)) ?? null;
}
