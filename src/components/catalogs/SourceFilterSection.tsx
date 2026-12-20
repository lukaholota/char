"use client";

import { useState } from "react";
import { FilterChip, FilterGroup } from "@/components/catalogs/FilterChip";
import { SourceSwitchList } from "@/components/catalogs/SettingSwitches";
import { Input } from "@/components/ui/input";
import { useSourceSwitches } from "@/hooks/useSourceSwitches";
import { hasCatalogSources, listVisibleSources, type CatalogSources, type SourceSelection } from "@/lib/catalog-source-filter";
import { findSourceEnglishTitle, findSourceLabelWithAbbreviation } from "@/lib/refs/source-label";
import { filterSourcesByQuery } from "@/lib/refs/source-search";

/// Секція «Джерело» для діалогу фільтрів будь-якого каталогу. Чипи звужують список лише цієї сторінки,
/// а перемикачі книжок запамʼятовуються на пристрої (Р82). Хоумбрю — окремий чип, типово вимкнений.
export function SourceFilterSection({
  is2024 = false,
  available,
  selection,
  onToggleSource,
  onToggleHomebrew,
  onToggleHomebrewSource,
}: {
  is2024?: boolean;
  available: CatalogSources;
  selection: SourceSelection;
  onToggleSource: (source: string) => void;
  onToggleHomebrew: () => void;
  onToggleHomebrewSource?: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const switches = useSourceSwitches();
  if (!hasCatalogSources(available)) return null;

  const foundSources = filterSourcesByQuery(available.official, query);
  const visibleSources = listVisibleSources({ ...available, official: foundSources }, { ...selection, switches });
  const deselectSources = (sources: readonly string[]) =>
    sources.filter((source) => selection.sources.has(source)).forEach((source) => onToggleSource(source));

  return (
    <>
      <FilterGroup title="Джерело">
        {available.official.length > 0 ? (
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Назва книги, Таша, PHB…"
            aria-label="Пошук джерела"
            className="mb-1 max-md:min-h-10"
          />
        ) : null}
        {visibleSources.map((source) => (
          <FilterChip
            key={source}
            is2024={is2024}
            selected={selection.sources.has(source)}
            onClick={() => onToggleSource(source)}
            label={<span className="block whitespace-normal text-left">{findSourceLabelWithAbbreviation(source)}</span>}
            title={findSourceEnglishTitle(source) ?? source}
          />
        ))}
        {foundSources.length === 0 && query.trim() ? (
          <p className="text-sm text-slate-400" role="status">Такого джерела тут немає.</p>
        ) : null}
        {foundSources.length > 0 && visibleSources.length === 0 && query.trim() ? (
          <p className="text-sm text-slate-400" role="status">Знайдені книжки вимкнено на цьому пристрої.</p>
        ) : null}
        {available.hasHomebrew ? (
          <FilterChip
            is2024={is2024}
            selected={selection.homebrew}
            onClick={onToggleHomebrew}
            label="Показувати хоумбрю"
            title="Хоумбрю приховано, поки цей перемикач вимкнений"
          />
        ) : null}
      </FilterGroup>
      {available.official.length > 0 ? (
        <FilterGroup title="Книжки на цьому пристрої">
          <SourceSwitchList sources={available.official} onTurnOff={deselectSources} />
        </FilterGroup>
      ) : null}
      {onToggleHomebrewSource && available.homebrewSources?.length ? (
        <FilterGroup title="Хоумбрю з джерела">
          {available.homebrewSources.map((name) => (
            <FilterChip key={name} is2024={is2024} selected={selection.homebrewSources?.has(name) ?? false} onClick={() => onToggleHomebrewSource(name)} label={name} />
          ))}
        </FilterGroup>
      ) : null}
    </>
  );
}
