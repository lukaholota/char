import { z } from "zod";
import type { HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";

/// Те, що живе лише на цьому пристрої: незбережена робота на час обриву й названі варіанти.
/// shortcut: варіанти не переходять між пристроями; перенести в базу, коли для них зʼявиться таблиця.
export type LookVariant = { name: string; savedAt: number; look: HeroRecipe };
export const VARIANTS_LIMIT = 12;

const look = z.unknown().transform(parseHeroAppearance);
const unsavedShape = z.object({ draftRevision: z.number().int(), look });
const variantsShape = z.array(z.object({ name: z.string().max(60), savedAt: z.number(), look }));
/// Браузер буває спільний: чужої роботи наступний обліковий запис не бачить. Поки не знаємо, хто перед нами, нічого не читаємо й не пишемо.
export type UserId = string | null;
const buildUnsavedKey = (userId: UserId, persId: number) => userId && `hero-look:unsaved:${userId}:${persId}`;
const buildVariantsKey = (userId: UserId, persId: number) => userId && `hero-look:variants:${userId}:${persId}`;

export function readUnsavedLook(userId: UserId, persId: number): { draftRevision: number; look: HeroRecipe } | null {
  const kept = unsavedShape.safeParse(readJson(buildUnsavedKey(userId, persId)));
  return kept.success && kept.data.look ? { draftRevision: kept.data.draftRevision, look: kept.data.look } : null;
}
export const keepUnsavedLook = (userId: UserId, persId: number, look: HeroRecipe, draftRevision: number) => writeJson(buildUnsavedKey(userId, persId), { draftRevision, look });
export const removeUnsavedLook = (userId: UserId, persId: number) => writeJson(buildUnsavedKey(userId, persId), null);

export function readVariants(userId: UserId, persId: number): LookVariant[] {
  const kept = variantsShape.safeParse(readJson(buildVariantsKey(userId, persId)));
  return kept.success ? kept.data.filter((variant): variant is LookVariant => variant.look !== null) : [];
}
/// false — сховище браузера повне або вимкнене.
export const writeVariants = (userId: UserId, persId: number, variants: readonly LookVariant[]) => writeJson(buildVariantsKey(userId, persId), variants);

export function readJson(key: string | null): unknown {
  if (!key) return null;
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function writeJson(key: string | null, value: unknown): boolean {
  if (!key) return false;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
