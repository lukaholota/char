"use client";

import { useMemo, type ReactNode } from "react";
import { Check, Info } from "lucide-react";
import { SettingSwitches } from "@/components/catalogs/SettingSwitches";
import { SpellRatingChipButton } from "@/components/spells/SpellRatingChipButton";
import { SpellSummary } from "@/components/spells/SpellSummary";
import { useSourceSwitches } from "@/hooks/useSourceSwitches";
import { findCatalogSetting, isHiddenBySwitch, type SourceSwitches } from "@/lib/catalog-settings";
import { captureRpgbotEvent, type SpellPickSection } from "@/lib/monitoring/rpgbot-analytics";
import { findBestSpellRating, sortByBestRating, type SpellRatingMatch } from "@/lib/optimization/spell-rating-lookup";
import { buildSpellLinkForSpell, openSpellLink } from "@/lib/spell-link";
import { useSpellRatingContextStore } from "@/lib/stores/spellRatingContextStore";
import { SPELL_FORMS } from "@/lib/components/wizard/pick-hint";
import { countWithWordUk } from "@/lib/ukrainian-plural";
import { cn } from "@/lib/utils";
import type { SpellChoiceOption } from "@/rules/spell-choice-filter";
import { findAccentVariant } from "@/styles/edition-accent";

interface Props {
  spells: readonly SpellChoiceOption[];
  selectedIds: readonly number[];
  limit: number;
  onChange: (spellIds: number[]) => void;
  findGroupLabel: (spell: SpellChoiceOption) => string;
  /** Ще не обране, чого зараз брати не можна (межа шкіл підкласу): картка лишається, але вимкнена. */
  isSelectable?: (spell: SpellChoiceOption) => boolean;
  highestLevelFirst?: boolean;
  findRatingMatches?: (spell: SpellChoiceOption) => SpellRatingMatch[];
  pickTracking?: SpellPickTracking;
}

export type SpellPickTracking = { section: SpellPickSection; class_key: string; recommendations_on: boolean };

/** Р42 — список кандидатів на вибір заклинання: риса, крок заклинань конструктора й майстра. Картка — та сама, що в каталозі. */
export function SpellChoiceGrid({ spells, selectedIds, limit, onChange, findGroupLabel, isSelectable, highestLevelFirst = false, findRatingMatches, pickTracking }: Props) {
  const switches = useSourceSwitches();
  const offered = useMemo(() => hideDisabledSettings(spells, switches, selectedIds), [spells, switches, selectedIds]);
  const groups = useMemo(() => {
    const grouped = rankGroupsByRating(groupSpells(offered, findGroupLabel), findRatingMatches);
    if (!highestLevelFirst) return grouped;
    return grouped.sort((a, b) => {
      const firstLevel = a[1][0].level;
      const secondLevel = b[1][0].level;
      if (firstLevel === secondLevel) return 0;
      if (firstLevel === 0) return -1;
      if (secondLevel === 0) return 1;
      return secondLevel - firstLevel;
    });
  }, [offered, findGroupLabel, highestLevelFirst, findRatingMatches]);
  const isFull = selectedIds.length >= limit;

  const toggleSpell = (spellId: number) => {
    if (selectedIds.includes(spellId)) {
      onChange(selectedIds.filter((id) => id !== spellId));
      return;
    }
    if (isFull) return;
    onChange([...selectedIds, spellId]);
    reportPick(spellId);
  };
  const reportPick = (spellId: number) => {
    const spell = spells.find((candidate) => candidate.spellId === spellId);
    if (!spell || !pickTracking) return;
    const rating_score = findRatingMatches ? findBestSpellRating(findRatingMatches(spell))?.score : undefined;
    captureRpgbotEvent("rpgbot_spell_picked", { ...pickTracking, rating_score, spell_level: spell.level });
  };
  const isBlocked = (spell: SpellChoiceOption, isSelected: boolean) => !isSelected && (isFull || (isSelectable !== undefined && !isSelectable(spell)));

  return (
    <div className="space-y-4">
      {!isSettingSpellList(spells) && <SettingSwitches codes={spells.map((spell) => spell.source)} describeCount={(count) => countWithWordUk(count, SPELL_FORMS)} />}
      {isFull && limit > 0 && <p className="text-sm text-slate-300" role="status">Усі заклинання обрано. Щоб змінити вибір, натисніть на позначене заклинання.</p>}
      {groups.map(([label, groupSpells]) => (
        <section key={label} aria-label={groups.length > 1 ? label : undefined}>
          {groups.length > 1 && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</h3>}
          <div className="grid gap-2">
            {groupSpells.map((spell) => {
              const isSelected = selectedIds.includes(spell.spellId);
              return (
                <SpellChoiceCard
                  key={spell.spellId}
                  spell={spell}
                  isSelected={isSelected}
                  isDisabled={isBlocked(spell, isSelected)}
                  onPress={() => toggleSpell(spell.spellId)}
                  ratingMatches={findRatingMatches?.(spell) ?? []}
                />
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Без `onPress` картка лише показує заклинання: опис і оцінка відкриваються, а вибрати нічого не можна. */
export function SpellChoiceCard({
  spell,
  isSelected,
  isDisabled = false,
  onPress,
  pressLabel = spell.name,
  ratingMatches,
  note,
}: {
  spell: SpellChoiceOption;
  isSelected?: boolean;
  isDisabled?: boolean;
  onPress?: () => void;
  pressLabel?: string;
  ratingMatches: SpellRatingMatch[];
  note?: ReactNode;
}) {
  const is2024 = spell.ruleset === "RULES_2024";
  const bestRating = findBestSpellRating(ratingMatches);
  const clearRatingFocus = useSpellRatingContextStore((state) => state.clearRatingFocus);
  return (
    <div
      className={cn(
        "glass-panel group relative flex items-center gap-2 overflow-hidden rounded-xl border transition-all duration-300",
        isSelected
          ? cn("border-gradient-rpg border-gradient-rpg-active glass-active bg-white/5 ring-1", findAccentVariant(is2024, { prism: "ring-prism-400/40", arcane: "ring-arcane-400/40" }))
          : "border-white/10 bg-white/5 hover:bg-white/7",
        isDisabled && "opacity-40",
      )}
    >
      {onPress && (
        <button
          type="button"
          onClick={onPress}
          disabled={isDisabled}
          aria-pressed={isSelected}
          aria-label={pressLabel}
          className="absolute inset-0 z-0 rounded-xl disabled:cursor-not-allowed"
        />
      )}
      <div className="pointer-events-none relative z-10 flex min-w-0 flex-1 items-center gap-2 p-3 text-left">
        <SpellSummary
          spell={{
            name: spell.name,
            engName: spell.engName,
            level: spell.level,
            school: spell.school,
            castingTime: spell.castingTime ?? null,
            isRitual: spell.isRitual ?? false,
            isConcentration: spell.isConcentration ?? false,
            source: spell.source,
          }}
          is2024={is2024}
          isSelected={isSelected === true}
          factBadges={
            <>
              {bestRating && <SpellRatingChipButton rating={bestRating} spell={spell} spellName={spell.name} />}
              {note}
            </>
          }
        />
        {isSelected && <Check className={cn("h-5 w-5 shrink-0", findAccentVariant(is2024, { prism: "text-prism-300", arcane: "text-arcane-300" }))} />}
      </div>
      <button
        type="button"
        onClick={() => {
          clearRatingFocus();
          openSpellLink(buildSpellLinkForSpell(spell));
        }}
        className="relative z-10 mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-white/5 hover:text-arcane-300 md:h-9 md:w-9"
        aria-label={`Опис: ${spell.name}`}
      >
        <Info className="h-4 w-4" />
      </button>
    </div>
  );
}

/// Обране раніше лишається на місці й тоді, коли його сетинг вимкнули.
function hideDisabledSettings(spells: readonly SpellChoiceOption[], switches: SourceSwitches, selectedIds: readonly number[]): readonly SpellChoiceOption[] {
  if (isSettingSpellList(spells)) return spells;
  return spells.filter((spell) => !isHiddenBySwitch(spell.source, switches) || selectedIds.includes(spell.spellId));
}

/// Клас самого сетингу (Аптекар) бачить свій список повністю: сетинг уже обрано разом із класом.
function isSettingSpellList(spells: readonly SpellChoiceOption[]): boolean {
  return spells.length > 0 && spells.every((spell) => spell.spellLists?.some((list) => findCatalogSetting(list)));
}

function rankGroupsByRating(
  groups: Array<[string, SpellChoiceOption[]]>,
  findRatingMatches: Props["findRatingMatches"],
): Array<[string, SpellChoiceOption[]]> {
  if (!findRatingMatches) return groups;
  return groups.map(([label, spells]) => [label, sortByBestRating(spells, (spell) => findBestSpellRating(findRatingMatches(spell))?.score ?? null)]);
}

function groupSpells(
  spells: readonly SpellChoiceOption[],
  findGroupLabel: (spell: SpellChoiceOption) => string,
): Array<[string, SpellChoiceOption[]]> {
  const groups = new Map<string, SpellChoiceOption[]>();
  for (const spell of spells) {
    const label = findGroupLabel(spell);
    groups.set(label, [...(groups.get(label) ?? []), spell]);
  }
  return Array.from(groups.entries());
}
