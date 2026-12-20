export const USES_MAX_BONUS_LIMIT = 99;

const SORCERY_POINTS_POOL = "SORCERY_POINTS";
const METAMAGIC_ADEPT_SORCERY_POINTS = 2;

type BonusFeature = { featureId?: number | null; usesPoolKey?: string | null };
type BonusPers = { usesMaxBonuses?: unknown; feats?: unknown; [key: string]: unknown };

/// Спільний запас має один максимум на всіх носіїв ключа, тож і бонус до нього один.
export function findUsesMaxBonusKey(feature: BonusFeature): string | null {
  if (feature.usesPoolKey) return `pool:${feature.usesPoolKey}`;
  return typeof feature.featureId === "number" ? `feature:${feature.featureId}` : null;
}

export function readUsesMaxBonuses(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, number] => isUsesMaxBonus(entry[1]) && entry[1] !== 0));
}

export function isUsesMaxBonus(value: unknown): value is number {
  return Number.isInteger(value) && Math.abs(value as number) <= USES_MAX_BONUS_LIMIT;
}

export function findManualUsesMaxBonus(pers: BonusPers, feature: BonusFeature): number {
  const key = findUsesMaxBonusKey(feature);
  return key ? readUsesMaxBonuses(pers.usesMaxBonuses)[key] ?? 0 : 0;
}

/// «Адепт метамагії» дає 2 очки чародійства: у чародія вони доростають до його запасу.
export function findFeatUsesMaxBonus(pers: BonusPers, feature: BonusFeature): number {
  if (feature.usesPoolKey !== SORCERY_POINTS_POOL) return 0;
  return hasFeat(pers.feats, "METAMAGIC_ADEPT") ? METAMAGIC_ADEPT_SORCERY_POINTS : 0;
}

/// Без лічильника з книги риса лічильника не отримує, крім очок з риси-таланту в нечародія.
export function applyUsesMaximumBonus(bookMaximum: number | null, pers: BonusPers, feature: BonusFeature): number | null {
  const featBonus = findFeatUsesMaxBonus(pers, feature);
  if (bookMaximum === null && featBonus === 0) return null;
  return Math.max(0, (bookMaximum ?? 0) + featBonus + findManualUsesMaxBonus(pers, feature));
}

function hasFeat(feats: unknown, name: string): boolean {
  return Array.isArray(feats) && feats.some((persFeat) => persFeat?.feat?.name === name);
}
