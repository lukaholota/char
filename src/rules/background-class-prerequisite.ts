export type BackgroundClassLock = { note: string; reason: string };

type ClassPrerequisite = { allowedClasses?: readonly string[]; excludedClasses?: readonly string[]; reason: string };

const BACKGROUND_CLASS_PREREQUISITES: Record<string, ClassPrerequisite> = {
  CONTINENTAL_NOBILITY: {
    excludedClasses: ["SORCERER", "WARLOCK", "WIZARD"],
    reason: "Континентальний аристократ не може бути чародієм, чорнокнижником чи чарівником.",
  },
  MAGEBORN: {
    allowedClasses: ["BARD", "SORCERER", "WARLOCK", "WIZARD"],
    reason: "Природжений маг — лише бард, чародій, чорнокнижник чи чарівник.",
  },
};

export function findBackgroundClassLock(backgroundName: string, className: string | null | undefined): BackgroundClassLock | null {
  const prerequisite = BACKGROUND_CLASS_PREREQUISITES[backgroundName];
  if (!prerequisite || !className) return null;
  const baseClass = className.replace(/_(2014|2024)$/, "");
  const isAllowed = prerequisite.allowedClasses
    ? prerequisite.allowedClasses.includes(baseClass)
    : !prerequisite.excludedClasses?.includes(baseClass);
  return isAllowed ? null : { note: "Не для вашого класу", reason: prerequisite.reason };
}
