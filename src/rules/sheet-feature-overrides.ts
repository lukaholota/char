/// Рядки `pers_feature_description` — усі правки здібності на листі: тип без префікса — власний опис,
/// `NAME:` — власна назва, `HIDE:` — прибрана з листа; `HIDE:CAMP_*` — видалена гравцем копія кампанії.
export type SheetFeatureTarget = { kind: string; refId: number };
export type StoredFeatureOverride = { kind: string; refId: number; description: string };
export type RemovedSheetFeature = { target: SheetFeatureTarget; name: string };
export type CustomNameInput = { action: "SAVE"; name: string } | { action: "RESET" } | { action: "INVALID"; error: string };

export const MAX_CUSTOM_FEATURE_NAME = 100;
export const REMOVED_CAMPAIGN_SKILL_KIND = "HIDE:CAMP_SKILL";
export const REMOVED_CAMPAIGN_FEATURE_KIND = "HIDE:CAMP_FEAT";

const NAME_PREFIX = "NAME:";
const REMOVED_PREFIX = "HIDE:";
const REMOVABLE_KINDS: readonly string[] = ["FEATURE"];

export function buildNameKind(kind: string): string {
  return NAME_PREFIX + kind;
}

export function buildRemovedKind(kind: string): string {
  return REMOVED_PREFIX + kind;
}

export function canRemoveFromSheet(target: SheetFeatureTarget): boolean {
  return REMOVABLE_KINDS.includes(target.kind);
}

export function findCustomName(stored: readonly StoredFeatureOverride[] | undefined, target: SheetFeatureTarget): string | null {
  return findOverride(stored, buildNameKind(target.kind), target.refId)?.description ?? null;
}

export function isRemovedFromSheet(stored: readonly StoredFeatureOverride[] | undefined, target: SheetFeatureTarget): boolean {
  return canRemoveFromSheet(target) && findOverride(stored, buildRemovedKind(target.kind), target.refId) !== undefined;
}

export function collectRemovedFeatures(stored: readonly StoredFeatureOverride[] | undefined): RemovedSheetFeature[] {
  return (stored ?? []).flatMap((row) => {
    if (!row.kind.startsWith(REMOVED_PREFIX)) return [];
    const target = { kind: row.kind.slice(REMOVED_PREFIX.length), refId: row.refId };
    return canRemoveFromSheet(target) ? [{ target, name: row.description }] : [];
  });
}

export function readCustomNameInput(raw: string): CustomNameInput {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return { action: "RESET" };
  if (name.length > MAX_CUSTOM_FEATURE_NAME) return { action: "INVALID", error: `Назва може мати до ${MAX_CUSTOM_FEATURE_NAME} символів` };
  return { action: "SAVE", name };
}

function findOverride(stored: readonly StoredFeatureOverride[] | undefined, kind: string, refId: number) {
  return stored?.find((row) => row.kind === kind && row.refId === refId);
}
