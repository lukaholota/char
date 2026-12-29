import type { HeroCat, HeroRecipe } from "../parse-appearance";
import { CAT_BREED_NAMES, type CatBreedName } from "./cat-traits";
import type { HeroSpecies } from "./species";

type CatBreed = { name: string; cat: HeroCat; skin: string; eyes: string; heightCm: number; build: Partial<HeroRecipe["body"]["build"]> };

export const CAT_BREEDS: Record<CatBreedName, CatBreed> = {
  maineCoon: { name: "Мейн-кун", cat: { pattern: "striped", color: "#33241a", fluff: "long", face: "usual", ears: "tufted" }, skin: "#96724c", eyes: "#b79a3a", heightCm: 200, build: { muscle: 0.75, weight: 0.6 } },
  ragdoll: { name: "Регдол", cat: { pattern: "point", color: "#5a4638", fluff: "half", face: "usual", ears: "usual" }, skin: "#e2d6c2", eyes: "#86b8e6", heightCm: 184, build: { muscle: 0.5, weight: 0.6 } },
  british: { name: "Британська", cat: { pattern: "plain", color: "#59616c", fluff: "smooth", face: "round", ears: "small" }, skin: "#767c84", eyes: "#c8a04a", heightCm: 172, build: { muscle: 0.65, weight: 0.75 } },
  siamese: { name: "Сіамська", cat: { pattern: "point", color: "#48332a", fluff: "smooth", face: "long", ears: "large" }, skin: "#e0d0b2", eyes: "#8fc0ee", heightCm: 178, build: { muscle: 0.35, weight: 0.2 } },
  persian: { name: "Перська", cat: { pattern: "plain", color: "#c9bda6", fluff: "long", face: "flat", ears: "small" }, skin: "#e6dfd0", eyes: "#c8a04a", heightCm: 164, build: { muscle: 0.4, weight: 0.7 } },
  sphynx: { name: "Сфінкс", cat: { pattern: "plain", color: "#8a6a62", fluff: "bare", face: "long", ears: "large" }, skin: "#cfa99c", eyes: "#a3b06a", heightCm: 176, build: { muscle: 0.5, weight: 0.3 } },
};

export const CAT_COATS = ["#ece6da", "#e2d6c2", "#a9adb0", "#767c84", "#c07a3c", "#96724c", "#5c4030", "#1d1a19", "#cfa99c"] as const;
export const CAT_EYES = ["#86b8e6", "#8fc0ee", "#c8a04a", "#b79a3a", "#6f9a4a", "#a3b06a"] as const;
export const CAT_MARKINGS = ["#48332a", "#5a4638", "#59616c", "#b5652a", "#9a8880", "#17130f", "#a8865c", "#d9c4a0"] as const;

export const isCat = (species: HeroSpecies) => species === "tabaxi";

/// Порода лише заповнює поля: далі гравець міняє кожне окремо.
export function wearBreed(recipe: HeroRecipe, name: CatBreedName): HeroRecipe {
  const { cat, skin, eyes, heightCm, build } = CAT_BREEDS[name];
  return { ...recipe, cat: { ...cat }, body: { ...recipe.body, skin, eyes, heightCm, build: { ...recipe.body.build, ...build } } };
}

export const findBreed = ({ cat }: Pick<HeroRecipe, "cat">): CatBreedName | null =>
  (cat && CAT_BREED_NAMES.find((name) => (["pattern", "fluff", "face", "ears"] as const).every((trait) => CAT_BREEDS[name].cat[trait] === cat[trait]))) || null;

const TAILS: Record<HeroCat["fluff"], string> = { bare: "cat-tail-slim", smooth: "tabaxi-tail", half: "cat-tail-half", long: "cat-tail-plume" };

export function listCatParts({ fluff, face, ears }: HeroCat): string[] {
  const isFluffy = fluff === "half" || fluff === "long";
  return [`cat-head-${face}`, `cat-ears-${ears}`, ...(isFluffy ? [`cat-ruff-${fluff}`] : []), ...(fluff === "bare" ? [] : [`cat-whiskers-${face}`]), TAILS[fluff]];
}
