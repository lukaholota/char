import { findSourceLabel } from "@/lib/refs/source-label";

/// Сетинги, вміст яких за замовчуванням прихований і додається до каталогів окремим перемикачем.
export type CatalogSetting = {
  key: string;
  label: string;
  sources: readonly string[];
  /// Класи й підкласи за enum-назвою: у 2014 вони не несуть свого джерела.
  classes: readonly string[];
  subclasses: readonly string[];
  /// Списки заклинань, які існують лише в цьому сетингу.
  spellLists: readonly string[];
};

export const CATALOG_SETTINGS: readonly CatalogSetting[] = [
  {
    key: "DRAKKENHEIM",
    label: "Драккенгайм",
    sources: ["SCGTD", "DODK"],
    classes: ["APOTHECARY_2014"],
    subclasses: [
      "CIRCLE_OF_CONTAMINATION",
      "COLLEGE_OF_DOOMSAYERS",
      "COMMANDER",
      "COSMIC_PATRON",
      "DELERIUM_SOUL",
      "FLESH_PATRON",
      "MALFEASANT",
      "OATH_OF_HEXES",
      "PATH_OF_THE_HAZE_RAGER",
      "PATH_OF_THE_OLD_GODS",
      "SHADOW_DOMAIN",
      "SMUGGLER",
      "URBAN_RANGER",
      "WAY_OF_THE_ARCANE_HAND",
      "WAY_OF_THE_SERPENT",
    ],
    spellLists: ["Аптекар", "Космос", "Плоть", "Порушник"],
  },
];

/// Що користувач перемкнув на цьому пристрої відносно типового стану: ключ сетингу — сетинг
/// увімкнено, код книжки — книжку вимкнено.
export type SourceSwitches = ReadonlySet<string>;

export const DEFAULT_SOURCE_SWITCHES: SourceSwitches = new Set<string>();
export const ALL_SOURCES_SHOWN: SourceSwitches = new Set(CATALOG_SETTINGS.map((setting) => setting.key));

/// Сетинг типово вимкнений і ховає кілька книжок разом; звичайна книжка типово увімкнена.
export type SourceSwitch = { key: string; label: string; isShownByDefault: boolean; sources: readonly string[] };

const SETTING_BY_CODE = new Map(
  CATALOG_SETTINGS.flatMap((setting) =>
    [setting.key, ...setting.sources, ...setting.classes, ...setting.subclasses, ...setting.spellLists].map((code) => [code, setting] as const),
  ),
);

/// `code` — джерело, enum-назва класу чи підкласу або назва списку заклинань.
export function findCatalogSetting(code: string | null | undefined): CatalogSetting | null {
  return SETTING_BY_CODE.get((code ?? "").trim()) ?? null;
}

export function findSourceSwitch(code: string | null | undefined): SourceSwitch | null {
  const value = (code ?? "").trim();
  if (!value) return null;
  const setting = SETTING_BY_CODE.get(value);
  if (setting) return { key: setting.key, label: setting.label, isShownByDefault: false, sources: setting.sources };
  return { key: value, label: findSourceLabel(value), isShownByDefault: true, sources: [value] };
}

export function isSourceShown(sourceSwitch: SourceSwitch, switches: SourceSwitches): boolean {
  return sourceSwitch.isShownByDefault !== switches.has(sourceSwitch.key);
}

export function isHiddenBySwitch(code: string | null | undefined, switches: SourceSwitches): boolean {
  const sourceSwitch = findSourceSwitch(code);
  return sourceSwitch !== null && !isSourceShown(sourceSwitch, switches);
}

/// Перемикачі для списку книжок у фільтрі: кожен сетинг один раз і першим, далі книжки в їхньому порядку.
export function listSourceSwitches(sources: readonly string[]): SourceSwitch[] {
  const byKey = new Map<string, SourceSwitch>();
  for (const sourceSwitch of sources.map(findSourceSwitch)) {
    if (sourceSwitch && !byKey.has(sourceSwitch.key)) byKey.set(sourceSwitch.key, sourceSwitch);
  }
  return [...byKey.values()].sort((a, b) => Number(a.isShownByDefault) - Number(b.isShownByDefault));
}

/// Біля списку стоять сетинги й лише вимкнені книжки: перемикач кожної ввімкненої книжки там тільки заважав би.
export function countSwitchItems(
  codes: readonly (string | null | undefined)[],
  switches: SourceSwitches,
): { sourceSwitch: SourceSwitch; count: number }[] {
  const counts = new Map<string, { sourceSwitch: SourceSwitch; count: number }>();
  for (const sourceSwitch of codes.map(findSourceSwitch)) {
    if (!sourceSwitch || (sourceSwitch.isShownByDefault && isSourceShown(sourceSwitch, switches))) continue;
    const entry = counts.get(sourceSwitch.key) ?? { sourceSwitch, count: 0 };
    counts.set(sourceSwitch.key, { ...entry, count: entry.count + 1 });
  }
  return [...counts.values()].sort((a, b) => Number(a.sourceSwitch.isShownByDefault) - Number(b.sourceSwitch.isShownByDefault));
}
