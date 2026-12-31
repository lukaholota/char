import { describe, expect, it } from "vitest";
import { findPlateShare, listPlates, PLATE_SETS } from "@/rules/world3d/spells/plate-sets";

describe("plates fastened to a body", () => {
  it.each(PLATE_SETS)("%s has the same parts on the left and on the right", (set) => {
    const plates = listPlates(set);
    const lefts = plates.filter(({ bone }) => bone.endsWith("_l"));
    lefts.forEach((left) => expect(plates).toContainEqual(expect.objectContaining({ shape: left.shape, bone: left.bone.replace(/_l$/, "_r"), size: left.size, at: [-left.at[0], left.at[1], left.at[2]] })));
    expect(plates.filter(({ bone }) => bone.endsWith("_r"))).toHaveLength(lefts.length);
  });

  it.each(PLATE_SETS)("%s is fully in place when the opening ends", (set) => {
    listPlates(set).forEach(({ order }) => {
      expect(findPlateShare(set, order, 0, 1)).toBe(0);
      expect(findPlateShare(set, order, 1, 1)).toBeCloseTo(1);
    });
  });

  it("locks stone slabs one by one: shoulders before the back", () => {
    const slabs = listPlates("slabs"), shoulder = slabs[0], back = slabs[slabs.length - 1];
    expect(findPlateShare("slabs", shoulder.order, 0.45, 1)).toBe(1);
    expect(findPlateShare("slabs", back.order, 0.45, 1)).toBe(0);
  });
});
