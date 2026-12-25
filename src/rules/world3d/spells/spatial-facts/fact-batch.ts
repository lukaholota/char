import type { SpellVolume } from "../../volumes";

export type SpatialFacts = {
  /// self — від самого героя, touch — рука на цілі, ranged — точка або ціль на відстані.
  reach: "self" | "touch" | "ranged";
  /// Infinity — без межі.
  rangeFeet: number;
  /// Що обирає гравець. self разом із point — герой сам переноситься в обране місце.
  aims: "nothing" | "creature" | "point" | "direction";
  /// Скільки цілей чи точок за найменшого рівня комірки; одна й та сама ціль може зайняти кілька. Infinity — скільки завгодно.
  picks: number;
  /// Без yaw, pitch і origin: їх додає приціл.
  shape: Pick<SpellVolume, "shape" | "sizeFeet" | "heightFeet" | "widthFeet"> | null;
  center: "caster" | "point" | "target";
  /// Зона ходить за героєм, доки діє.
  isAttached: boolean;
  /// path — суцільна перешкода між джерелом і ціллю; sight — треба бачити ціль; порожньо — нічого.
  blockedBy: readonly ("path" | "sight")[];
};

/// Заклинання з однаковим простором; ключі через пробіл, не назване береться з `COMMON`.
export type FactBatch = Partial<SpatialFacts> & { keys: string };

export const COMMON: SpatialFacts = { reach: "ranged", rangeFeet: 60, aims: "creature", picks: 1, shape: null, center: "target", isAttached: false, blockedBy: ["path"] };
export const SELF = { reach: "self", rangeFeet: 0, aims: "nothing", center: "caster" } as const;
export const PLACE = { aims: "point", center: "point" } as const;
export const PATH_AND_SIGHT = ["path", "sight"] as const;
