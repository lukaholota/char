export const CAT_PATTERNS = ["plain", "striped", "spotted", "point", "tuxedo", "calico"] as const;
export const CAT_FLUFFS = ["bare", "smooth", "half", "long"] as const;
export const CAT_FACES = ["usual", "round", "flat", "long"] as const;
export const CAT_EARS = ["usual", "small", "large", "tufted"] as const;
export const CAT_BREED_NAMES = ["maineCoon", "ragdoll", "british", "siamese", "persian", "sphynx"] as const;
export type CatBreedName = (typeof CAT_BREED_NAMES)[number];
