import { findSourceLabel } from "./source-label";

const CLASS_SUPPLEMENT_BY_PREFIX: Readonly<Record<string, string>> = {
  ARTIFICER_2014: findSourceLabel("TCOE"),
  ARTIFICER_2024: findSourceLabel("EFA"),
  BLOOD_HUNTER_: "Метт Мерсер",
  APOTHECARY_: "Драккенгайм",
};

export function findClassSupplement(className: string): string | null {
  const prefix = Object.keys(CLASS_SUPPLEMENT_BY_PREFIX).find((key) => className.startsWith(key));
  return prefix ? CLASS_SUPPLEMENT_BY_PREFIX[prefix] : null;
}

export function findClassSupplementOrder(className: string): number {
  if (className.startsWith("ARTIFICER_")) return 1;
  if (className.startsWith("BLOOD_HUNTER_")) return 2;
  if (className.startsWith("APOTHECARY_")) return 3;
  return 0;
}
