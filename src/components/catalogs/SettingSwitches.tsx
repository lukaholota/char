"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { setSourceShown, showAllBooks, useSourceSwitches } from "@/hooks/useSourceSwitches";
import { Button } from "@/components/ui/button";
import { countSwitchItems, isSourceShown, listSourceSwitches, type SourceSwitch, type SourceSwitches } from "@/lib/catalog-settings";
import { findSourceAbbreviation, findSourceLabelWithAbbreviation } from "@/lib/refs/source-label";
import { filterSourcesByQuery } from "@/lib/refs/source-search";
import { cn } from "@/lib/utils";

const REMEMBERED_NOTE = "Діє на всіх сторінках і запамʼятовується на цьому пристрої.";

/// Перемикачі сетингів і вимкнених книжок, до яких належить щось із `codes`; коли нічого не належить — порожньо.
export function SettingSwitches({
  codes,
  describeCount,
  onTurnOff,
  className,
}: {
  codes: readonly (string | null | undefined)[];
  describeCount?: (count: number) => string;
  onTurnOff?: (sources: readonly string[]) => void;
  className?: string;
}) {
  const idPrefix = useId();
  const switches = useSourceSwitches();
  const found = countSwitchItems(codes, switches);
  if (found.length === 0) return null;

  return (
    <div className={cn("w-full space-y-2", className)}>
      {found.map(({ sourceSwitch, count }) => {
        const switchId = `${idPrefix}-${sourceSwitch.key}`;
        return (
          <div key={sourceSwitch.key} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="min-w-0 space-y-0.5">
              <Label htmlFor={switchId} className="cursor-pointer text-sm font-medium text-slate-200">
                {sourceSwitch.label}
              </Label>
              <p id={`${switchId}-note`} className="text-xs text-slate-400">
                {describeCount ? `${describeCount(count)}. ` : ""}
                {REMEMBERED_NOTE}
              </p>
            </div>
            <SourceSwitchToggle id={switchId} sourceSwitch={sourceSwitch} switches={switches} onTurnOff={onTurnOff} aria-describedby={`${switchId}-note`} />
          </div>
        );
      })}
    </div>
  );
}

/// Усі книжки каталогу з перемикачами, згорнуті в один рядок: його підпис каже, що зараз вимкнено.
export function SourceSwitchList({ sources, onTurnOff }: { sources: readonly string[]; onTurnOff: (sources: readonly string[]) => void }) {
  const idPrefix = useId();
  const [query, setQuery] = useState("");
  const switches = useSourceSwitches();
  const sourceSwitches = listSourceSwitches(sources);
  if (sourceSwitches.length === 0) return null;
  const foundSwitches = sourceSwitches.filter((sourceSwitch) => filterSourcesByQuery(sourceSwitch.sources, query).length > 0);
  const hiddenSwitches = sourceSwitches.filter((sourceSwitch) => !isSourceShown(sourceSwitch, switches));
  const hiddenLabels = hiddenSwitches.map(findSwitchLabelWithAbbreviations);
  const hasHiddenBooks = hiddenSwitches.some((sourceSwitch) => sourceSwitch.isShownByDefault);

  return (
    <details className="group w-full rounded-lg border border-white/10 bg-white/5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 max-md:min-h-11 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-slate-200">Які книжки показувати</span>
          <span className="block truncate text-xs text-slate-400">{hiddenLabels.length ? `Вимкнено: ${hiddenLabels.join(", ")}` : "Показуються всі"}</span>
        </span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-slate-400 group-open:rotate-180" />
      </summary>
      <div className="border-t border-white/10 px-3 pb-1 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-xs text-slate-400">{REMEMBERED_NOTE}</p>
          {hasHiddenBooks ? (
            <Button type="button" variant="outline" size="sm" onClick={showAllBooks}>
              Увімкнути всі книжки
            </Button>
          ) : null}
        </div>
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Назва книги, Таша, PHB…"
          aria-label="Пошук книжок на цьому пристрої"
          className="my-2 max-md:min-h-10"
        />
        {foundSwitches.length === 0 ? (
          <p className="pb-2 text-sm text-slate-400" role="status">Такої книжки тут немає.</p>
        ) : null}
        <ul className="divide-y divide-white/5">
          {foundSwitches.map((sourceSwitch) => {
            const switchId = `${idPrefix}-${sourceSwitch.key}`;
            return (
              <li key={sourceSwitch.key} className="flex items-center justify-between gap-3 py-1.5 max-md:py-0">
                <Label htmlFor={switchId} className="min-w-0 cursor-pointer text-sm text-slate-200 max-md:flex max-md:min-h-10 max-md:flex-1 max-md:items-center max-md:py-2">
                  {findSwitchLabelWithAbbreviations(sourceSwitch)}
                </Label>
                <SourceSwitchToggle id={switchId} sourceSwitch={sourceSwitch} switches={switches} onTurnOff={onTurnOff} />
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}

function findSwitchLabelWithAbbreviations(sourceSwitch: SourceSwitch): string {
  if (sourceSwitch.isShownByDefault) return findSourceLabelWithAbbreviation(sourceSwitch.key);
  const abbreviations = sourceSwitch.sources.map(findSourceAbbreviation).filter(Boolean);
  return abbreviations.length ? `${sourceSwitch.label} (${abbreviations.join(", ")})` : sourceSwitch.label;
}

function SourceSwitchToggle({
  id,
  sourceSwitch,
  switches,
  onTurnOff,
  "aria-describedby": describedBy,
}: {
  id: string;
  sourceSwitch: SourceSwitch;
  switches: SourceSwitches;
  onTurnOff?: (sources: readonly string[]) => void;
  "aria-describedby"?: string;
}) {
  return (
    <Switch
      id={id}
      aria-describedby={describedBy}
      checked={isSourceShown(sourceSwitch, switches)}
      onCheckedChange={(isShown) => {
        setSourceShown(sourceSwitch.key, isShown);
        if (!isShown) onTurnOff?.(sourceSwitch.sources);
      }}
    />
  );
}
