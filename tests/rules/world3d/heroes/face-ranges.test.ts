import { expect, it } from "vitest";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { findHeadBase, readRange, readSliderValue } from "@/rules/world3d/heroes/head-bases";
import { FACE_SLIDERS, listSpecies, type FaceSlider } from "@/rules/world3d/heroes/species";

it("обличчя, з яким народжується кожен народ, лежить у межах повзунків", () => {
  const outside = listSpecies().flatMap((species) => [0, 1].flatMap((femininity) => {
    const recipe = { ...DEFAULT_APPEARANCE, morphs: {}, face: undefined, body: { ...DEFAULT_APPEARANCE.body, species, femininity } };
    return (Object.keys(FACE_SLIDERS) as FaceSlider[]).flatMap((slider) => {
      const value = readSliderValue(recipe, slider), [min, max] = readRange(findHeadBase(recipe), slider);
      return value < min || value > max ? [`${species} ${slider} ${value}`] : [];
    });
  }));
  expect(outside).toEqual([]);
});
