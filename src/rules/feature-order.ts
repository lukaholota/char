export function sortByStoredOrder<T extends { key: string }>(items: readonly T[], order: readonly string[]): T[] {
  const rank = new Map(order.map((key, index) => [key, index]));
  return items
    .map((item, index) => ({ item, rank: rank.get(item.key) ?? order.length + index }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

/// Порядок однієї категорії переписує свої ключі в кінець збереженого списку: інші категорії він не зачіпає.
export function moveInStoredOrder(order: readonly string[], categoryKeys: readonly string[], key: string, step: -1 | 1): string[] {
  const from = categoryKeys.indexOf(key);
  const to = from + step;
  if (from < 0 || to < 0 || to >= categoryKeys.length) return [...order];
  const moved = [...categoryKeys];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return storeCategoryOrder(order, moved);
}

export function storeCategoryOrder(order: readonly string[], categoryKeys: readonly string[]): string[] {
  const inCategory = new Set(categoryKeys);
  return [...order.filter((stored) => !inCategory.has(stored)), ...categoryKeys];
}

const FEATURE_ORDER_LIMIT = 500;
const FEATURE_KEY_LIMIT = 300;

export function isFeatureOrder(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= FEATURE_ORDER_LIMIT && value.every((key) => typeof key === "string" && key.length > 0 && key.length <= FEATURE_KEY_LIMIT);
}

export function readFeatureOrder(value: unknown): string[] {
  return isFeatureOrder(value) ? value : [];
}
