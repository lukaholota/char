import { ALL_SOURCES_SHOWN, isHiddenBySwitch, DEFAULT_SOURCE_SWITCHES, type SourceSwitches } from "@/lib/catalog-settings";
import { getParamSet, setParamSet } from "@/lib/catalog-url-helpers";
import { findSourceLabel } from "@/lib/refs/source-label";

/// Фільтр за джерелом, спільний для всіх каталогів. Хоумбрю — не одна з книжок: за замовчуванням
/// каталог показує лише офіційний вміст, а хоумбрю вмикається окремим перемикачем (`hb=1`).
/// Список книжок у чипах його не містить, тож «вибрати MM» ніколи не підтягне хоумбрю.

const HOMEBREW_SOURCE = "HOMEBREW";

export type SourceSelection = {
  sources: Set<string>;
  homebrew: boolean;
  homebrewSources?: Set<string>;
  /// Увімкнені сетинги — вибір користувача на всі каталоги, а не частина адреси сторінки.
  switches?: SourceSwitches;
};

export type CatalogSources = {
  official: string[];
  hasHomebrew: boolean;
  homebrewSources?: string[];
};

function isHomebrewSource(source: string | null | undefined): boolean {
  return (source ?? "").trim().toUpperCase() === HOMEBREW_SOURCE;
}

export function collectCatalogSources(items: readonly { source?: string | null }[]): CatalogSources {
  const official = new Set<string>();
  let hasHomebrew = false;

  for (const item of items) {
    const source = (item.source ?? "").trim();
    if (!source) continue;
    if (isHomebrewSource(source)) hasHomebrew = true;
    else official.add(source);
  }

  return {
    official: Array.from(official).sort((a, b) =>
      findSourceLabel(a).localeCompare(findSourceLabel(b), "uk")
    ),
    hasHomebrew,
  };
}

export function hasCatalogSources(sources: CatalogSources): boolean {
  return sources.official.length > 0 || sources.hasHomebrew || Boolean(sources.homebrewSources?.length);
}

export function collectHomebrewSourceNames(names: readonly (string | null | undefined)[]): string[] {
  const unique = new Set(names.map((name) => (name ?? "").trim()).filter(Boolean));
  return Array.from(unique).sort((a, b) => a.localeCompare(b, "uk"));
}

/// Книги вимкненого сетингу не пропонуються серед джерел, поки їх не вибрано посиланням.
export function listVisibleSources(available: CatalogSources, selection: SourceSelection): string[] {
  return available.official.filter((source) => isSettingOpen(source, selection));
}

/// Для пошуку того, що приховав лише вимкнений сетинг.
export function includeAllSources(selection: SourceSelection): SourceSelection {
  return { ...selection, switches: ALL_SOURCES_SHOWN };
}

function isSettingOpen(source: string, selection: SourceSelection): boolean {
  return selection.sources.has(source) || !isHiddenBySwitch(source, selection.switches ?? DEFAULT_SOURCE_SWITCHES);
}

/// Вибрана кампанія хоумбрю показує свої записи незалежно від вибраних книжок.
export function matchesSourceSelection(
  source: string | null | undefined,
  selection: SourceSelection,
  homebrewSource?: string | null
): boolean {
  const value = (source ?? "").trim();
  if (isHomebrewSource(value)) {
    if (!selection.homebrew) return false;
    if (selection.homebrewSources?.size) return selection.homebrewSources.has((homebrewSource ?? "").trim());
  }
  if (selection.sources.size > 0) return selection.sources.has(value);
  return isSettingOpen(value, selection);
}

export function parseSourceSelection(params: URLSearchParams): SourceSelection {
  return {
    sources: getParamSet(params, "src"),
    homebrew: params.get("hb") === "1",
    homebrewSources: getParamSet(params, "hbsrc"),
  };
}

export function toggleSourceParam(params: URLSearchParams, source: string): void {
  const set = getParamSet(params, "src");
  if (set.has(source)) set.delete(source);
  else set.add(source);
  setParamSet(params, "src", set);
}

export function toggleHomebrewParam(params: URLSearchParams): void {
  if (params.get("hb") !== "1") return void params.set("hb", "1");
  params.delete("hb");
  params.delete("hbsrc");
}

export function toggleHomebrewSourceParam(params: URLSearchParams, name: string): void {
  const set = getParamSet(params, "hbsrc");
  if (set.has(name)) set.delete(name);
  else set.add(name);
  setParamSet(params, "hbsrc", set);
}

export function enableHomebrewParam(params: URLSearchParams): void {
  params.set("hb", "1");
}

export function clearSourceParams(params: URLSearchParams): void {
  params.delete("src");
  params.delete("hb");
  params.delete("hbsrc");
}

export function countSourceFilters(selection: SourceSelection): number {
  return selection.sources.size + (selection.homebrew ? 1 : 0) + (selection.homebrewSources?.size ?? 0);
}
