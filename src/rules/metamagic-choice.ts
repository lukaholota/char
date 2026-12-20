const METAMAGIC_CLASS_FEATURE = /^(Sorcerer: )?(Additional )?Metamagic\b/;

export type MetamagicChoiceChange = { addIds: number[]; removeIds: number[] } | { error: string };

export function isMetamagicClassFeature(engName: string | null | undefined): boolean {
  return METAMAGIC_CLASS_FEATURE.test(engName ?? "") && !/Adept/.test(engName ?? "");
}

/// Кількість з книги — лише підказка: майстер може дати чародію більше метамагії.
export function findMetamagicChoiceChange(currentIds: readonly number[], wantedIds: readonly number[], allowedIds: readonly number[]): MetamagicChoiceChange {
  const wanted = new Set(wantedIds);
  if (wanted.size !== wantedIds.length) return { error: "Метамагія повторюється" };
  const allowed = new Set(allowedIds);
  if (wantedIds.some((id) => !allowed.has(id))) return { error: "Такої метамагії немає у вашого класу" };
  const current = new Set(currentIds);
  return { addIds: wantedIds.filter((id) => !current.has(id)), removeIds: currentIds.filter((id) => !wanted.has(id)) };
}

export function countBookMetamagicPicks(classLevel: number, picksAtLevel: (level: number) => number): number {
  let total = 0;
  for (let level = 1; level <= classLevel; level += 1) total += picksAtLevel(level);
  return total;
}
