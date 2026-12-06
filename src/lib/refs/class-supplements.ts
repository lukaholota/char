const CLASS_SUPPLEMENT_BY_PREFIX: Readonly<Record<string, string>> = {
  APOTHECARY_: "Драккенгайм",
  BLOOD_HUNTER_: "Метт Мерсер",
};

export function findClassSupplement(className: string): string | null {
  const prefix = Object.keys(CLASS_SUPPLEMENT_BY_PREFIX).find((key) => className.startsWith(key));
  return prefix ? CLASS_SUPPLEMENT_BY_PREFIX[prefix] : null;
}
