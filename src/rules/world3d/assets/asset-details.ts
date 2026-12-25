import { z } from "zod";
import { ASSET_PURPOSES } from "./limits";

/// На яких умовах людина завантажує модель. CC вимагає сторінки, з якої модель узято.
export const ASSET_LICENSES = { own: "Моя робота", cc0: "CC0 — без обмежень", "cc-by": "CC BY — із зазначенням автора", permission: "Автор дав дозвіл" } as const;
export type AssetLicense = keyof typeof ASSET_LICENSES;

const details = z.object({
  name: z.string().trim().min(1, "Дайте моделі назву").max(80, "Назва — до 80 символів"),
  author: z.string().trim().min(1, "Вкажіть автора моделі").max(120, "Автор — до 120 символів"),
  sourceUrl: z.string().trim().max(500, "Посилання — до 500 символів").refine((url) => url === "" || isWebPage(url), "Посилання має починатися з https://").transform((url) => url || null),
  license: z.enum(Object.keys(ASSET_LICENSES) as [AssetLicense, ...AssetLicense[]], "Оберіть умови використання"),
}).refine(({ license, sourceUrl }) => sourceUrl !== null || !license.startsWith("cc"), "Для моделі з ліцензією Creative Commons додайте посилання на її сторінку");
export type AssetDetails = z.infer<typeof details>;
export const parseAssetPurpose = (raw: unknown) => ASSET_PURPOSES.find((purpose) => purpose === raw) ?? null;

export function parseAssetDetails(raw: unknown): { ok: true; details: AssetDetails } | { ok: false; reason: string } {
  const parsed = details.safeParse(raw);
  return parsed.success ? { ok: true, details: parsed.data } : { ok: false, reason: parsed.error.issues[0].message };
}

function isWebPage(url: string): boolean {
  try {
    return /^https?:$/.test(new URL(url).protocol);
  } catch {
    return false;
  }
}
