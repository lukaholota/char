import { WORLD_LIMITS, type WorldLevel, type WorldSettings } from "../nodes";
import { isSameValue } from "./document";

export type SettingsMerge = { settings: WorldSettings; isConflict: boolean };

/// Погоду змінив один майстер, поверх додав інший — обидві зміни лишаються. Питаємо лише про те саме поле.
export function mergeSettings(base: WorldSettings, mine: WorldSettings, theirs: WorldSettings): SettingsMerge {
  const levels = mergeLevels(base.levels, mine.levels, theirs.levels);
  let isConflict = levels.isConflict;
  const merged: Record<string, unknown> = { ...theirs };
  for (const field of new Set([...Object.keys(mine), ...Object.keys(theirs), ...Object.keys(base)]) as Set<keyof WorldSettings>) {
    if (field === "levels" || isSameValue(base[field], mine[field])) continue;
    isConflict ||= !isSameValue(base[field], theirs[field]) && !isSameValue(mine[field], theirs[field]);
    if (mine[field] === undefined) delete merged[field];
    else merged[field] = mine[field];
  }
  return { settings: { ...(merged as WorldSettings), levels: levels.levels }, isConflict };
}

function mergeLevels(base: readonly WorldLevel[], mine: readonly WorldLevel[], theirs: readonly WorldLevel[]): { levels: WorldLevel[]; isConflict: boolean } {
  const find = (levels: readonly WorldLevel[], id: string) => levels.find((level) => level.id === id) ?? null;
  let isConflict = false;
  const levels = [...new Set([...theirs, ...mine].map(({ id }) => id))].flatMap((id): WorldLevel[] => {
    const [was, my, their] = [find(base, id), find(mine, id), find(theirs, id)];
    if (isSameValue(was, my)) return their ? [their] : [];
    isConflict ||= !isSameValue(was, their) && !isSameValue(my, their);
    return my ? [my] : [];
  });
  return { levels: levels.sort((a, b) => a.fromMm - b.fromMm).slice(0, WORLD_LIMITS.levels), isConflict: isConflict || levels.length > WORLD_LIMITS.levels };
}
