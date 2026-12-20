"use client";

// import type {Background} from "@prisma/client"
import {
  backgroundTranslations, backgroundTranslationsEng, featTranslations, skillTranslations, abilityTranslations,
} from "@/lib/refs/translation";
import {useStepForm} from "@/hooks/useStepForm";
import {backgroundSchema} from "@/lib/zod/schemas/persCreateSchema";
import { useEffect, useMemo, useCallback, useState } from "react";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import { Input } from "@/components/ui/input";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { BackgroundInfoModal, type OriginFeat } from "@/lib/components/characterCreator/modals/BackgroundInfoModal";
import { Button } from "@/components/ui/button";
import { BackgroundI, FeatPrisma } from "@/lib/types/model-types";
import { Source } from "@/lib/prisma-enums";
import { BackgroundsFilterDialog } from "@/components/backgrounds/BackgroundsFilterDialog";
import { findSourceLabel } from "@/lib/refs/source-label";
import { collectCatalogSources, countSourceFilters, includeAllSources, matchesSourceSelection, parseSourceSelection, toggleHomebrewParam, toggleSourceParam } from "@/lib/catalog-source-filter";
import { SettingSwitches } from "@/components/catalogs/SettingSwitches";
import { useSourceSwitches } from "@/hooks/useSourceSwitches";
import { findCatalogSetting } from "@/lib/catalog-settings";
import { countWithWordUk } from "@/lib/ukrainian-plural";
import { getParamSet, setParamSet } from "@/lib/catalog-url-helpers";
import { CreationCard } from "@/components/characterCreator/CreationCard";
import { formatSkillProficiencies } from "@/lib/components/characterCreator/infoUtils";
import { getBackgroundCreationVisual } from "@/components/characterCreator/creation-visuals";
import { useNextStepHint } from "@/lib/components/wizard/next-step-hint";
import { PrerequisiteConfirmationDialog } from "@/lib/components/ui/PrerequisiteConfirmationDialog";
import { findBackgroundClassLock, type BackgroundClassLock } from "@/rules/background-class-prerequisite";

const normalizeText = (value?: string) =>
  (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

// parseItems removed as it was unused

const BACKGROUND_FORMS = { one: "передісторія", few: "передісторії", many: "передісторій" };

interface Props {
  backgrounds: BackgroundI[]
  feats: FeatPrisma[]
  formId: string
  className?: string | null
  onNextDisabledChange?: (disabled: boolean) => void
}

function listSkills(background: BackgroundI): string[] {
  const skills = background.skillProficiencies;
  return Array.isArray(skills) ? skills : skills?.chooseAny ? Object.keys(skillTranslations) : [...(skills?.fixed ?? []), ...(skills?.options ?? skills?.choices ?? [])];
}

export const BackgroundsForm = (
  {backgrounds, feats, formId, className, onNextDisabledChange}: Props
) => {
  const { updateFormData, nextStep } = usePersFormStore();
  
  const {form, onSubmit} = useStepForm(backgroundSchema, (data) => {
    updateFormData({ 
      backgroundId: data.backgroundId,
      backgroundSearch: data.backgroundSearch 
    });
    nextStep();
  });

  const [lockedBackgroundPending, setLockedBackgroundPending] = useState<{ background: BackgroundI; lock: BackgroundClassLock } | null>(null);
  const chosenBackgroundId = form.watch('backgroundId') || 0
  const backgroundSearch = form.watch('backgroundSearch') || ''
  const normalizedBackgroundSearch = useMemo(() => normalizeText(backgroundSearch), [backgroundSearch])

  useNextStepHint(chosenBackgroundId ? null : "Оберіть передісторію.");

  useEffect(() => {
    if (!chosenBackgroundId) {
      onNextDisabledChange?.(true);
      return;
    }
    onNextDisabledChange?.(false);
  }, [onNextDisabledChange, chosenBackgroundId]);

  const matchesSearch = useCallback((background: BackgroundI) => {
    if (!normalizedBackgroundSearch) return true;
    return collectSearchableTerms(background, feats)
      .some((term) => normalizeText(term).includes(normalizedBackgroundSearch));
  }, [normalizedBackgroundSearch, feats]);

  const getLabel = useCallback((name: string) => backgroundTranslations[name] || backgroundTranslationsEng[name] || name, []);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState(() => new URLSearchParams());
  const sourceSelection = { ...parseSourceSelection(filters), switches: useSourceSwitches() };
  const selectedSkills = getParamSet(filters, "skill");
  const selectedAbilities = getParamSet(filters, "abl");
  const filterCount = countSourceFilters(sourceSelection) + selectedSkills.size + selectedAbilities.size;
  const availableSources = useMemo(() => collectCatalogSources(backgrounds), [backgrounds]);
  const availableSkills = useMemo(() => [...new Set(backgrounds.flatMap(listSkills))]
    .sort((a, b) => (skillTranslations[a] ?? a).localeCompare(skillTranslations[b] ?? b, "uk")), [backgrounds]);
  const availableAbilities = useMemo(() => {
    const abilities = new Set<string>(backgrounds.flatMap((b) => b.abilityOptions ?? []));
    return Object.keys(abilityTranslations).filter((ability) => abilities.has(ability));
  }, [backgrounds]);
  const changeFilters = (change: (next: URLSearchParams) => void) => setFilters((current) => {
    const next = new URLSearchParams(current);
    change(next);
    return next;
  });
  const toggleIn = (key: string, value: string) => changeFilters((next) => {
    const values = getParamSet(next, key);
    if (values.has(value)) values.delete(value);
    else values.add(value);
    setParamSet(next, key, values);
  });

  const is2024 = backgrounds.some((b) => b.ruleset === "RULES_2024");
  const primarySource = is2024 ? Source.PHB_2024 : Source.PHB;
  const shown = backgrounds.filter((b) => matchesSearch(b)
    && matchesSourceSelection(b.source, b.backgroundId === chosenBackgroundId ? includeAllSources(sourceSelection) : sourceSelection)
    && (!selectedSkills.size || listSkills(b).some((skill) => selectedSkills.has(skill)))
    && (!selectedAbilities.size || b.abilityOptions?.some((ability) => selectedAbilities.has(ability))))
    .sort((a, b) => getLabel(a.name).localeCompare(getLabel(b.name), "uk"));
  const primaryBackgrounds = shown.filter((b) => b.source === primarySource);
  const settingBackgrounds = shown.filter((b) => findCatalogSetting(b.source));
  const otherBackgrounds = shown.filter((b) => b.source !== primarySource && !findCatalogSetting(b.source));

  const renderBackgroundCard = (b: BackgroundI) => {
    const originFeat = findOriginFeat(feats, b.originFeatId);
    const lock = findBackgroundClassLock(b.name, className);

    return (
      <CreationCard
        key={b.backgroundId}
        testId={`background-${b.name}`}
        title={getLabel(b.name)}
        englishTitle={backgroundTranslationsEng[b.name]}
        supplementName={b.source ? findSourceLabel(b.source) : null}
        note={describeBackgroundSkills(b)}
        secondaryNote={describeBackgroundFeature(b, originFeat)}
        visual={getBackgroundCreationVisual(b.name)}
        isSelected={b.backgroundId === chosenBackgroundId}
        is2024={b.ruleset === "RULES_2024"}
        lockNote={lock?.note}
        infoModal={<BackgroundInfoModal background={b} originFeat={describeOriginFeat(originFeat)} />}
        onClick={(e) => {
          if ((e.target as HTMLElement | null)?.closest?.('[data-stop-card-click]')) return;
          if (lock && b.backgroundId !== chosenBackgroundId) {
            setLockedBackgroundPending({ background: b, lock });
            return;
          }
          form.setValue('backgroundId', b.backgroundId);
        }}
      />
    );
  };

  return (
    <form id={formId} onSubmit={onSubmit} className="w-full space-y-4">
      <div className="space-y-2 text-center">
        <h2 className="font-rpg-display text-3xl font-semibold uppercase tracking-widest text-slate-200 sm:text-4xl">
          Оберіть передісторію
        </h2>
      </div>

      <div className="glass-panel border-gradient-rpg rounded-xl p-3 sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              type="search"
              {...form.register('backgroundSearch')}
              value={backgroundSearch}
              onChange={(e) => form.setValue('backgroundSearch', e.target.value)}
              placeholder="Пошук за назвою"
              aria-label="Пошук передісторій"
              className="h-10 border-white/10 bg-white/5 pl-9 pr-10 text-sm text-slate-100 placeholder:text-slate-400 focus-visible:ring-arcane-400/30"
            />
            {backgroundSearch && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1.5 top-1/2 h-7 w-7 -translate-y-1/2 text-slate-400 hover:text-white"
                onClick={() => form.setValue('backgroundSearch', '')}
                aria-label="Очистити пошук передісторій"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
          <Button type="button" variant="outline" onClick={() => setFiltersOpen(true)} className="min-h-11 shrink-0 gap-2">
            <SlidersHorizontal aria-hidden className="size-4" />
            Фільтри{filterCount ? ` · ${filterCount}` : ""}
          </Button>
        </div>
      </div>

      {!shown.length && (
        <p className="text-center text-sm text-slate-400">Нічого не знайдено.</p>
      )}

      <div className="space-y-4">
        {primaryBackgrounds.length > 0 ? (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-white">{findSourceLabel(primarySource)}</h3>
            <div className="grid gap-4 sm:grid-cols-2">{primaryBackgrounds.map(renderBackgroundCard)}</div>
          </section>
        ) : null}

        {otherBackgrounds.length > 0 && (
          <details className="glass-panel border-gradient-rpg rounded-xl" open={Boolean(normalizedBackgroundSearch || filterCount || !primaryBackgrounds.length) || undefined}>
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-white hover:bg-white/5 [&::-webkit-details-marker]:hidden">
              Інші джерела
            </summary>
            <div className="border-t border-white/10 p-3.5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-2">
                {otherBackgrounds.map(renderBackgroundCard)}
              </div>
            </div>
          </details>
        )}
        <SettingSwitches codes={backgrounds.map((b) => b.source)} describeCount={(count) => countWithWordUk(count, BACKGROUND_FORMS)} />
        {settingBackgrounds.length > 0 && <div className="grid gap-4 sm:grid-cols-2">{settingBackgrounds.map(renderBackgroundCard)}</div>}
      </div>

      {filtersOpen ? (
        <BackgroundsFilterDialog open={filtersOpen} onOpenChange={setFiltersOpen} is2024={is2024}
          availableSkills={availableSkills} selectedSkills={selectedSkills} toggleSkill={(skill) => toggleIn("skill", skill)}
          availableAbilities={availableAbilities} selectedAbilities={selectedAbilities} toggleAbility={(ability) => toggleIn("abl", ability)}
          availableSources={availableSources} sourceSelection={sourceSelection} toggleSource={(source) => changeFilters((next) => toggleSourceParam(next, source))}
          toggleHomebrew={() => changeFilters(toggleHomebrewParam)} clearFilters={() => setFilters(new URLSearchParams())}
        />
      ) : null}
      <PrerequisiteConfirmationDialog
        open={lockedBackgroundPending !== null}
        onOpenChange={(open) => {
          if (!open) setLockedBackgroundPending(null);
        }}
        title="Ця передісторія не для вашого класу"
        description="Книга обмежує цю передісторію певними класами. Якщо майстер дозволяє — можна обрати її попри це."
        reason={lockedBackgroundPending?.lock.reason}
        onConfirm={() => {
          if (lockedBackgroundPending) form.setValue('backgroundId', lockedBackgroundPending.background.backgroundId);
        }}
      />

      <input
        type="hidden"
        {...form.register("backgroundId", {
          setValueAs: (value) => {
            if (value === "" || value === undefined || value === null) return undefined;
            const num = typeof value === "number" ? value : Number(value);
            return Number.isFinite(num) ? num : undefined;
          },
        })}
      />
    </form>
  )
};

export default BackgroundsForm;

/// Навички — перше, за чим передісторії порівнюють, а до картки модалки ще треба дійти.
function describeBackgroundSkills(background: BackgroundI) {
  const skills = formatSkillProficiencies(background.skillProficiencies);
  return skills === "—" ? null : skills;
}

function findOriginFeat(feats: FeatPrisma[], featId: number | null): FeatPrisma | undefined {
  if (!featId) return undefined;
  return feats.find((candidate) => candidate.featId === featId);
}

function describeOriginFeat(feat?: FeatPrisma): OriginFeat | undefined {
  if (!feat) return undefined;
  return { name: findFeatLabel(feat), description: feat.description };
}

function findFeatLabel(feat: FeatPrisma) {
  return featTranslations[feat.name] ?? feat.name;
}

/// Риса — друге, за чим передісторії порівнюють: у 2024 вона вирішує білд, у 2014 задає те,
/// що персонаж уміє поза кубиками. Назва редакційна: модалка зве їх так само.
function describeBackgroundFeature(background: BackgroundI, originFeat?: FeatPrisma) {
  if (originFeat) return `Риса: ${findFeatLabel(originFeat)}`;
  if (background.specialAbilityName) return `Особливість: ${background.specialAbilityName}`;
  return null;
}

/// Пошук бере ті самі поля, що й пошук рис: українську назву й англійську, — плюс назву риси
/// передісторії, бо гравці шукають передісторію саме за нею («хто дає Пильного»).
function collectSearchableTerms(background: BackgroundI, feats: FeatPrisma[]) {
  const originFeat = findOriginFeat(feats, background.originFeatId);

  return [
    backgroundTranslations[background.name],
    backgroundTranslationsEng[background.name],
    originFeat && findFeatLabel(originFeat),
    originFeat?.engName,
    background.specialAbilityName,
  ].filter(Boolean) as string[];
}
