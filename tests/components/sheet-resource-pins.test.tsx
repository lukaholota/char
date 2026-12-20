import { describe, expect, it } from "vitest";
import type { CharacterFeatureItem } from "@/lib/actions/pers";
import { FeatureDisplayType } from "@/lib/prisma-enums";
import { findPinnedFeatureItem } from "@/lib/components/characterSheet/sheet-resource-pins";

const feature = (key: string, name: string, extra: Partial<CharacterFeatureItem>): CharacterFeatureItem =>
  ({ key, name, featureId: Number(key.slice(1)), usesPer: 14, displayTypes: [FeatureDisplayType.PASSIVE], ...extra }) as CharacterFeatureItem;

describe("закріплений ресурс на головній", () => {
  it("спільний запас показує здібність-ресурс, а не першу метамагію, що його витрачає", () => {
    const bendLuck = feature("f1", "Викривлення удачі", { usesPoolKey: "SORCERY_POINTS", usePrice: 2, displayTypes: [FeatureDisplayType.REACTION] });
    const quickened = feature("f2", "Пришвидшене заклинання", { usesPoolKey: "SORCERY_POINTS", usePrice: 2 });
    const font = feature("f3", "Джерело магії", { usesPoolKey: "SORCERY_POINTS", displayTypes: [FeatureDisplayType.CLASS_RESOURCE] });
    expect(findPinnedFeatureItem([bendLuck, quickened, font], "pool:SORCERY_POINTS")?.name).toBe("Джерело магії");
  });

  it("без здібності-ресурсу бере ту, що коштує одне очко; окрема здібність — за своїм ключем", () => {
    const bendLuck = feature("f1", "Викривлення удачі", { usesPoolKey: "SORCERY_POINTS", usePrice: 2 });
    const guidance = feature("f4", "Магічне наставництво", { usesPoolKey: "SORCERY_POINTS", usePrice: 1 });
    const rage = feature("f5", "Лють", { key: "PERS:feature:5", usesPer: 3 });
    expect(findPinnedFeatureItem([bendLuck, guidance], "pool:SORCERY_POINTS")?.name).toBe("Магічне наставництво");
    expect(findPinnedFeatureItem([bendLuck, rage], "feature:PERS:feature:5")?.name).toBe("Лють");
  });
});
