/// Предмети, які герой носить при собі й тримає в руках; назва збігається з назвою моделі.
export const HERO_ITEMS = ["rapier", "sword", "dagger", "axe", "hammer", "mace", "greatsword", "spear", "staff", "bow", "crossbow", "shield", "lute"] as const;
export type HeroItem = (typeof HERO_ITEMS)[number];
/// main — у правій руці, off — у лівій або за спиною.
export type HeroGear = { main: HeroItem | null; off: HeroItem | null };
export const HERO_POSES = ["rest", "armed", "play"] as const;
export type HeroPose = (typeof HERO_POSES)[number];
