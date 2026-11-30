"use client";

import { memo, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { CharacterFeatureItem, CharacterFeaturesGroupedResult, PersWithRelations } from "@/lib/actions/pers";
import { FeatureDisplayType } from "@/lib/prisma-enums";
import { ChevronRight, Search } from "lucide-react";
import { CustomFeaturesSection } from "@/lib/components/characterSheet/custom/CustomFeaturesSection";
import { useRouter } from "next/navigation";
import { spendFeatureUse, restoreFeatureUse } from "@/lib/actions/feature-uses";
import { useLatestMutation } from "@/hooks/useLatestMutation";
import { useOfflineQueue } from "@/hooks/useOfflineQueue";
import { createOperationId } from "@/lib/offline/queue";
import type { FeatureUseDirection } from "@/lib/offline/operations";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FormattedDescription } from "@/components/ui/FormattedDescription";
import { FeatureCard, type FeatureStateToggle } from "@/lib/components/characterSheet/shared/FeatureCards";
import { useSheetStatesContext } from "@/lib/components/characterSheet/states/SheetStatesContext";
import { Input } from "@/components/ui/input";
import { filterFeaturesByQuery } from "@/lib/utils/features";
import { MagicItemInfoModal } from "@/lib/components/levelUp/MagicItemInfoModal";
import { FeatureDetailsDialog } from "@/lib/components/characterSheet/FeatureDetailsDialog";
import { RemovedFeaturesList } from "@/lib/components/characterSheet/RemovedFeatures";
import { collectFeatureSpells } from "@/lib/logic/free-feat-spell-casts";
import { findSheetFeatExistingState } from "@/lib/components/characterSheet/feats/sheet-feat-existing-state";
import { FeaturesHeaderCards } from "@/lib/components/characterSheet/slides/FeaturesHeaderCards";
import { CategoryHint } from "@/lib/components/characterSheet/slides/CategoryHint";
import { isUsedDuringAttack } from "@/rules/attack-riders";
import { ATTACK_CATEGORY_HINT, categoryVariant, type Category } from "@/lib/components/characterSheet/slides/features-slide-categories";
import { useBastionEntry } from "@/lib/components/characterSheet/slides/useBastionEntry";
import { ClassInfoModal } from "@/lib/components/characterCreator/modals/ClassInfoModal";
import { SubclassInfoModal } from "@/lib/components/characterCreator/modals/SubclassInfoModal";
import { toast } from "sonner";
import { isDivineSmite2014, isLayOnHands } from "@/rules/paladin-actions";
import { DivineSmiteActions, LayOnHandsAction } from "@/lib/components/characterSheet/shared/PaladinFeatureActions";

import {
  ControlledInfoDialog,
  InfoGrid,
  InfoPill,
  InfoSectionTitle,
} from "@/lib/components/characterCreator/EntityInfoDialog";
import {
  formatASI,
  formatArmorProficiencies,
  formatLanguages,
  formatList,
  formatRaceAC,
  formatSkillProficiencies,
  formatSpeeds,
  formatToolProficiencies,
  formatWeaponProficiencies,
  translateValue,
} from "@/lib/components/characterCreator/infoUtils";
import {
  backgroundTranslations,
  featTranslations,
  raceTranslations,
  sourceTranslations,
  subraceTranslations,
  variantTranslations,
} from "@/lib/refs/translation";

// Тягне форму рис конструктора разом із zod — сотні КБ, яких лист до першого відкриття не потребує.
const FeatsSheetManagerModal = dynamic(() =>
  import("@/lib/components/characterSheet/FeatsSheetManagerModal").then((module) => module.FeatsSheetManagerModal),
  { loading: () => null }
);

function translateFeatName(value: string): string {
  const raw = String(value ?? "").trim();
  if (!raw) return raw;
  const normalized = raw
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return featTranslations[raw] ?? featTranslations[raw.toUpperCase()] ?? featTranslations[normalized] ?? raw;
}

interface FeaturesSlideProps {
  pers: PersWithRelations;
  groupedFeatures: CharacterFeaturesGroupedResult | null;
  onPersUpdate?: (next: PersWithRelations) => void;
  isReadOnly?: boolean;
  /// Пул використань спільний із Дикою формою (KR24.5): її бейдж мусить побачити ручну витрату.
  onResourcesChanged?: () => void;
  onFeaturesChanged?: () => void;
}

type EntityDialogKind = "race" | "raceVariant" | "subrace" | "background";

// getKindFromPrimaryType removed - no longer used

// Redundant local FeatureCard removed - using shared/FeatureCards.tsx

const FeaturesSlide = memo(function FeaturesSlide({ pers, groupedFeatures, isReadOnly, onPersUpdate, onResourcesChanged, onFeaturesChanged }: FeaturesSlideProps) {
  const featureStates = useSheetStatesContext();
  const router = useRouter();
  const { commitOperation } = useOfflineQueue();

  const [selected, setSelected] = useState<CharacterFeatureItem | null>(null);
  const [entityOpen, setEntityOpen] = useState(false);
  const [entityKind, setEntityKind] = useState<EntityDialogKind>("race");
  const [entityVariantIndex, setEntityVariantIndex] = useState(0);
  const [magicItemToShow, setMagicItemToShow] = useState<any>(null);
  const [featsManagerOpen, setFeatsManagerOpen] = useState(false);
  const [isFeatsManagerMounted, setIsFeatsManagerMounted] = useState(false);
  const [featureQuery, setFeatureQuery] = useState("");

  const bastionEntry = useBastionEntry({ persId: pers.persId, ruleset: pers.ruleset, isReadOnly: Boolean(isReadOnly), isSnapshot: pers.isSnapshot });

  const [usesOverrideByKey, setUsesOverrideByKey] = useState<Record<string, number | null>>({});
  const [usesOverrideByPoolKey, setUsesOverrideByPoolKey] = useState<Record<string, number | null>>({});
  const { startMutation, finishMutation } = useLatestMutation();

  useEffect(() => {
    setUsesOverrideByKey({});
    setUsesOverrideByPoolKey({});
  }, [groupedFeatures, pers.persId]);

  const featExistingState = useMemo(() => findSheetFeatExistingState(pers), [pers]);

  const classEntries = useMemo(() => {
    const multiclasses = ((pers as any).multiclasses || []) as any[];
    const multiclassLevels = multiclasses.reduce((acc, m) => acc + (Number(m.classLevel) || 0), 0);
    const mainLevel = Math.max(1, (Number(pers.level) || 1) - multiclassLevels);

    const entries: Array<{
      key: string;
      kind: "main" | "multiclass";
      classLevel: number;
      cls: any;
    }> = [];

    entries.push({
      key: `main:${pers.classId}`,
      kind: "main",
      classLevel: mainLevel,
      cls: pers.class,
    });

    multiclasses.forEach((m) => {
      if (!m?.class) return;
      entries.push({
        key: `multi:${m.classId}`,
        kind: "multiclass",
        classLevel: Number(m.classLevel) || 1,
        cls: m.class,
      });
    });

    return entries;
  }, [pers]);

  const subclassEntries = useMemo(() => {
    const multiclasses = ((pers as any).multiclasses || []) as any[];
    const multiclassLevels = multiclasses.reduce((acc, m) => acc + (Number(m.classLevel) || 0), 0);
    const mainLevel = Math.max(1, (Number(pers.level) || 1) - multiclassLevels);

    const entries: Array<{
      key: string;
      kind: "main" | "multiclass";
      classLevel: number;
      cls: any;
      subclass: any;
    }> = [];

    if (pers.subclass) {
      entries.push({
        key: `main:${pers.classId}:${pers.subclassId ?? "none"}`,
        kind: "main",
        classLevel: mainLevel,
        cls: pers.class,
        subclass: pers.subclass,
      });
    }

    multiclasses.forEach((m) => {
      if (!m?.class || !m?.subclass) return;
      entries.push({
        key: `multi:${m.classId}:${m.subclassId ?? "none"}`,
        kind: "multiclass",
        classLevel: Number(m.classLevel) || 1,
        cls: m.class,
        subclass: m.subclass,
      });
    });

    return entries;
  }, [pers]);

  const allItems = useMemo(() => {
    if (!groupedFeatures) return [] as CharacterFeatureItem[];
    return [
      ...(groupedFeatures.actions ?? []),
      ...(groupedFeatures.bonusActions ?? []),
      ...(groupedFeatures.reactions ?? []),
      ...(groupedFeatures.passive ?? []),
    ];
  }, [groupedFeatures]);
  const shownFeature = selected && (allItems.find((item) => item.key === selected.key) ?? selected);

  /// Діалог опису лишається відкритим після збереження, тож перечитані фічі мусять
  /// підмінити вибрану — інакше він показував би текст до правки.
  useEffect(() => {
    setSelected((current) => (current ? allItems.find((item) => item.key === current.key) ?? current : null));
  }, [allItems]);

  const featureSpells = useMemo(() => collectFeatureSpells(pers), [pers]);

  const selectedFeatureSpells = useMemo(() => {
    const featureId = selected?.featureId;
    return featureId ? featureSpells.filter((spell) => spell.featureId === featureId) : [];
  }, [featureSpells, selected]);

  const resourceItems = useMemo(() => {
    return allItems
      .filter((it) => Array.isArray(it.displayTypes) && (it.displayTypes.includes(FeatureDisplayType.CLASS_RESOURCE)))
      .filter((it) => typeof it.usesPer === "number" || (it.usesRemaining !== null && it.usesRemaining !== undefined));
  }, [allItems]);

  const categories = useMemo<Category[]>(() => {
    if (!groupedFeatures) return [];
    
    // Filter out items that are already in resourceItems to prevent duplication
    // Also filter out CHOICE sources as they are redundant with the features they grant
    const resourceKeys = new Set(resourceItems.map(r => r.key));
    const filterItems = (items: CharacterFeatureItem[]) =>
      items
        .filter(it => !resourceKeys.has(it.key))
        .filter(it => !isUsedDuringAttack(it.engName));
    const attackItems = allItems.filter((it) => !resourceKeys.has(it.key) && isUsedDuringAttack(it.engName));

    const sortItems = (items: CharacterFeatureItem[]) => {
      const sourcePriority: Record<string, number> = {
        CLASS: 1,
        SUBCLASS: 2,
        RACE: 3,
        SUBRACE: 4,
        BACKGROUND: 5,
        FEAT: 6,
        PERS: 7, // Custom
        INFUSION: 7.5,
        CHOICE: 8,
        RACE_CHOICE: 9
      };

      return [...items].sort((a, b) => {
        // 1. Sort by Source
        const pA = sourcePriority[a.source] ?? 99;
        const pB = sourcePriority[b.source] ?? 99;
        if (pA !== pB) return pA - pB;

        // 2. Sort by Date/Index (using createdAt if available, or implicitly preserve order)
        // If createdAt is present (number), sort ASC (smaller ID first).
        if (typeof a.createdAt === 'number' && typeof b.createdAt === 'number') {
           return a.createdAt - b.createdAt;
        }
        
        return 0;
      });
    };

    const list: Category[] = [];

    if (resourceItems.length > 0) {
      list.push({ title: "Ресурси класу", items: sortItems(resourceItems), kind: "resource" });
    }

    list.push(
      { title: "Основна дія", items: sortItems(filterItems(groupedFeatures.actions)), kind: "action" },
      { title: "Під час атаки", items: sortItems(attackItems), kind: "attack", hint: ATTACK_CATEGORY_HINT },
      { title: "Бонусна дія", items: sortItems(filterItems(groupedFeatures.bonusActions)), kind: "bonus" },
      { title: "Реакція", items: sortItems(filterItems(groupedFeatures.reactions)), kind: "reaction" },
      { title: "Пасивні здібності", items: sortItems(filterItems(groupedFeatures.passive)), kind: "passive" },
    );

    return list;
  }, [groupedFeatures, resourceItems, allItems]);

  const isSearching = featureQuery.trim().length > 0;
  const shownCategories = useMemo(() => {
    if (!isSearching) return categories.filter((category) => category.items.length > 0);
    return categories
      .map((category) => ({ ...category, items: filterFeaturesByQuery(category.items, featureQuery) }))
      .filter((category) => category.items.length > 0);
  }, [categories, featureQuery, isSearching]);

// limitedUseGroups removed

  const getUsesRemaining = (item: CharacterFeatureItem) => {
    if (item.usesPoolKey) {
      const pooled = usesOverrideByPoolKey[item.usesPoolKey];
      if (typeof pooled === "number") return pooled;
    }
    const overridden = usesOverrideByKey[item.key];
    if (typeof overridden === "number") return overridden;
    // If no override, use actual value from item. 
    // If item value is null (not in DB yet), default to max uses (usesPer).
    return item.usesRemaining ?? item.usesPer ?? 0;
  };

  const getMutationKey = (item: CharacterFeatureItem) => item.usesPoolKey ? `pool:${item.usesPoolKey}` : `feature:${item.key}`;

  const bumpMutationVersion = (item: CharacterFeatureItem) => {
    const mutationKey = getMutationKey(item);
    return { mutationKey, version: startMutation(mutationKey) };
  };

  const applyOptimisticRemaining = (
    item: CharacterFeatureItem,
    updater: (current: number, max: number) => number
  ) => {
    const max = Math.max(0, Number(item.usesPer ?? 0));

    if (item.usesPoolKey) {
      setUsesOverrideByPoolKey((prev) => {
        const current = typeof prev[item.usesPoolKey as string] === "number"
          ? (prev[item.usesPoolKey as string] as number)
          : (item.usesRemaining ?? item.usesPer ?? 0);

        return {
          ...prev,
          [item.usesPoolKey as string]: Math.max(0, Math.min(max, updater(current, max))),
        };
      });
      return;
    }

    setUsesOverrideByKey((prev) => {
      const current = typeof prev[item.key] === "number"
        ? (prev[item.key] as number)
        : (item.usesRemaining ?? item.usesPer ?? 0);

      return {
        ...prev,
        [item.key]: Math.max(0, Math.min(max, updater(current, max))),
      };
    });
  };

  const applyServerRemaining = (item: CharacterFeatureItem, usesRemaining: number | null) => {
    if (item.usesPoolKey) {
      setUsesOverrideByPoolKey((prev) => ({ ...prev, [item.usesPoolKey as string]: usesRemaining }));
      return;
    }

    setUsesOverrideByKey((prev) => ({ ...prev, [item.key]: usesRemaining }));
  };

  const spendUses = (item: CharacterFeatureItem, amount?: number) => {
    if (isReadOnly || !item.featureId) return;
    const cur = getUsesRemaining(item);
    const cost = amount ?? Math.max(1, Number(item.usePrice ?? 1));
    if (typeof cur !== "number" || cur < cost) return;

    applyOptimisticRemaining(item, (current) => current - cost);
    const { mutationKey, version } = bumpMutationVersion(item);

    void commitFeatureUse(item, "spend", mutationKey, version, (operationId) =>
      spendFeatureUse({ persId: pers.persId, featureId: item.featureId!, operationId, amount }),
      amount,
    );
  };

  const restoreOneUse = (item: CharacterFeatureItem) => {
    if (isReadOnly || !item.featureId) return;
    const cur = getUsesRemaining(item);
    const cost = Math.max(1, Number(item.usePrice ?? 1));
    const max = item.usesPer ?? 0;
    if (typeof cur !== "number" || cur >= max) return;

    applyOptimisticRemaining(item, (current, currentMax) => Math.min(currentMax, current + cost));
    const { mutationKey, version } = bumpMutationVersion(item);

    void commitFeatureUse(item, "restore", mutationKey, version, (operationId) =>
      restoreFeatureUse({ persId: pers.persId, featureId: item.featureId!, operationId }),
    );
  };

  const renderPaladinAction = (item: CharacterFeatureItem, remaining: number) => {
    if (isDivineSmite2014(item.engName)) return <DivineSmiteActions pers={pers} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} />;
    if (!isLayOnHands(item.engName) || !item.featureId) return undefined;
    return <LayOnHandsAction pers={pers} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} remaining={remaining} onSpendPoints={(amount) => spendUses(item, amount)} />;
  };

  /// Увімкнення Люті чи Великої форми списує одне використання — так само, як на сервері.
  const findStateToggle = (item: CharacterFeatureItem, remaining: number): FeatureStateToggle | undefined => {
    const featureId = item.featureId;
    if (!featureStates || !featureId || !featureStates.toggleableFeatures.some((feature) => feature.featureId === featureId)) return undefined;

    const cost = Math.max(1, Number(item.usePrice ?? 1));
    const hasCounter = typeof item.usesPer === "number";
    const isActive = featureStates.isFeatureActive(featureId);
    return {
      isActive,
      disabled: Boolean(isReadOnly) || (!isActive && ((hasCounter && remaining < cost) || !featureStates.canActivateFeature(featureId))),
      onChange: (next) => {
        if (next && hasCounter) applyOptimisticRemaining(item, (current) => current - cost);
        featureStates.setFeatureActive(featureId, next);
      },
    };
  };

  /// Витрата й відновлення йдуть через офлайн-чергу: без мережі оптимістичне значення лишається,
  /// а сервер відтворює операцію тим самим правилом, коли звʼязок повернеться.
  const commitFeatureUse = async (
    item: CharacterFeatureItem,
    direction: FeatureUseDirection,
    mutationKey: string,
    version: number,
    sendToServer: (operationId: string) => Promise<{ success: true; usesRemaining: number | null } | { success: false; error: string }>,
    amount?: number,
  ) => {
    const outcome = await commitOperation(
      { kind: "feature-use", featureId: item.featureId!, direction, amount, operationId: createOperationId(), persId: pers.persId, createdAt: new Date().toISOString() },
      sendToServer,
    );
    const isLatest = finishMutation(mutationKey, version);
    if (outcome.queued) return;

    const res = outcome.result;
    if (!isLatest) return;
    if (!res.success) {
      toast.error(res.error);
      router.refresh();
      return;
    }
    applyServerRemaining(item, res.usesRemaining);
    router.refresh();
    onResourcesChanged?.();
  };

  const raceName = useMemo(
    () => raceTranslations[pers.race.name as keyof typeof raceTranslations] || pers.race.name,
    [pers.race.name]
  );
  const subraceName = useMemo(() => {
    if (!pers.subrace) return null;
    return subraceTranslations[pers.subrace.name as keyof typeof subraceTranslations] || pers.subrace.name;
  }, [pers.subrace]);
  const backgroundName = useMemo(
    () => backgroundTranslations[pers.background.name as keyof typeof backgroundTranslations] || pers.background.name,
    [pers.background.name]
  );

  const openEntity = (kind: EntityDialogKind, variantIndex?: number) => {
    setEntityKind(kind);
    if (typeof variantIndex === "number") setEntityVariantIndex(variantIndex);
    setEntityOpen(true);
  };

  const parseItems = (items: unknown): string[] => {
    if (!Array.isArray(items)) return [];

    return (items as unknown[])
      .map((item) => {
        if (!item) return null;
        if (typeof item === "string") return item;
        if (typeof item === "object") {
          const name = (item as any).name;
          const quantity = (item as any).quantity;
          if (!name) return null;
          return quantity ? `${name} x${quantity}` : name;
        }
        return null;
      })
      .filter(Boolean) as string[];
  };

  const entityDialog = useMemo(() => {
    if (entityKind === "race") {
      const race = pers.race as any;
      const rawTraits = (race.traits || []) as any[];
      const traitList = [...rawTraits].sort((a, b) => {
        const lvlA = a.levelUnlock ?? a.levelGranted ?? 0;
        const lvlB = b.levelUnlock ?? b.levelGranted ?? 0;
        if (lvlA !== lvlB) return lvlA - lvlB;
        return (a.raceTraitId || 0) - (b.raceTraitId || 0);
      });

      return {
        title: raceName,
        subtitle: undefined,
        content: (
          <>
            <InfoGrid>
              <InfoPill label="Джерело" value={sourceTranslations[race.source] ?? race.source} />
              <InfoPill label="Розмір" value={formatList(race.size)} />
              <InfoPill label="Швидкості" value={formatSpeeds(race)} />
              <InfoPill label="Базовий КБ" value={formatRaceAC(race.ac)} />
              <InfoPill label="Бонуси характеристик" value={formatASI(race.ASI)} />
              <InfoPill label="Мови" value={formatLanguages(race.languages, race.languagesToChooseCount)} />
              <InfoPill label="Навички" value={formatSkillProficiencies(race.skillProficiencies)} />
              <InfoPill label="Інструменти" value={formatToolProficiencies(race.toolProficiencies, race.toolToChooseCount)} />
              <InfoPill label="Зброя" value={formatWeaponProficiencies(race.weaponProficiencies)} />
              <InfoPill label="Броня" value={formatArmorProficiencies(race.armorProficiencies)} />
            </InfoGrid>

            <div className="space-y-2">
              <InfoSectionTitle>Риси</InfoSectionTitle>
              {traitList.length ? (
                traitList.map((trait, idx) => (
                  <div
                    key={trait.raceTraitId ?? `feature:${trait.feature?.featureId ?? "unknown"}:${idx}`}
                    className="rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2.5 shadow-inner"
                  >
                    <p className="text-sm font-semibold text-white">{trait.feature?.name}</p>
                    {trait.feature?.description ? (
                      <div className="mt-1">
                        <FormattedDescription content={trait.feature.description} className="text-slate-200/90" />
                      </div>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-400">Для цієї раси ще немає опису рис.</p>
              )}
            </div>
          </>
        ),
      };
    }

    if (entityKind === "raceVariant") {
      const variants = (pers as any).raceVariants as any[] | undefined;
      const variant = variants?.[entityVariantIndex];
      if (!variant) {
        return {
          title: "Варіант раси",
          subtitle: undefined,
          content: <div className="text-sm text-slate-400">Немає даних про варіант.</div>,
        };
      }

      const name = variantTranslations[variant.name as keyof typeof variantTranslations] ?? String(variant.name);
      const rawTraits = (variant.traits || []) as any[];
      const traitList = [...rawTraits].sort((a, b) => {
        const lvlA = a.levelUnlock ?? a.levelGranted ?? 0;
        const lvlB = b.levelUnlock ?? b.levelGranted ?? 0;
        if (lvlA !== lvlB) return lvlA - lvlB;
        return (a.raceVariantTraitId || 0) - (b.raceVariantTraitId || 0);
      });

      return {
        title: name,
        subtitle: undefined,
        content: (
          <>
            <InfoGrid>
              <InfoPill label="Джерело" value={sourceTranslations[variant.source] ?? variant.source} />
              <InfoPill
                label="Швидкості"
                value={
                  formatSpeeds({
                    speed: variant.overridesRaceSpeed,
                    flightSpeed: variant.overridesFlightSpeed,
                  })
                }
              />
              <InfoPill label="Бонуси характеристик" value={formatASI(variant.overridesRaceASI)} />
              <div className="col-span-full">
                {variant.description ? <FormattedDescription content={variant.description} className="text-slate-200/90" /> : null}
              </div>
            </InfoGrid>

            <div className="space-y-2">
              <InfoSectionTitle>Риси</InfoSectionTitle>
              {traitList.length ? (
                traitList.map((trait, idx) => (
                  <div
                    key={trait.raceVariantTraitId ?? `feature:${trait.feature?.featureId ?? "unknown"}:${idx}`}
                    className="rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2.5 shadow-inner"
                  >
                    <p className="text-sm font-semibold text-white">{trait.feature?.name}</p>
                    {trait.feature?.description ? (
                      <div className="mt-1">
                        <FormattedDescription content={trait.feature.description} className="text-slate-200/90" />
                      </div>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-400">Для цього варіанту ще немає опису рис.</p>
              )}
            </div>
          </>
        ),
      };
    }

    if (entityKind === "subrace") {
      if (!pers.subrace) {
        return {
          title: "Підраса",
          subtitle: undefined,
          content: <div className="text-sm text-slate-400">Підраса не обрана.</div>,
        };
      }

      const subrace = pers.subrace as any;
      const rawTraits = (subrace.traits || []) as any[];
      const traitList = [...rawTraits].sort((a, b) => {
        const lvlA = a.levelUnlock ?? a.levelGranted ?? 0;
        const lvlB = b.levelUnlock ?? b.levelGranted ?? 0;
        if (lvlA !== lvlB) return lvlA - lvlB;
        return (a.subraceTraitId || 0) - (b.subraceTraitId || 0);
      });

      return {
        title: subraceName || subrace.name,
        subtitle: undefined,
        content: (
          <>
            <InfoGrid>
              <InfoPill label="Джерело" value={sourceTranslations[subrace.source] ?? subrace.source} />
              <InfoPill label="Швидкості" value={formatSpeeds(subrace)} />
              <InfoPill label="Бонуси характеристик" value={formatASI(subrace.additionalASI)} />
              <InfoPill label="Мови" value={formatLanguages(subrace.additionalLanguages, subrace.languagesToChooseCount)} />
              <InfoPill label="Інструменти" value={formatToolProficiencies(subrace.toolProficiencies)} />
            </InfoGrid>

            <div className="space-y-2">
              <InfoSectionTitle>Риси</InfoSectionTitle>
              {traitList.length ? (
                traitList.map((trait, idx) => (
                  <div
                    key={trait.subraceTraitId ?? `feature:${trait.feature?.featureId ?? "unknown"}:${idx}`}
                    className="rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2.5 shadow-inner"
                  >
                    <p className="text-sm font-semibold text-white">{trait.feature?.name}</p>
                    {trait.feature?.description ? (
                      <div className="mt-1">
                        <FormattedDescription content={trait.feature.description} className="text-slate-200/90" />
                      </div>
                    ) : null}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-400">Для цієї підраси ще немає опису рис.</p>
              )}
            </div>
          </>
        ),
      };
    }

    const background = pers.background as any;
    const items = parseItems(background.items);
    const resolvedSource = background.source ? translateValue(background.source) : "—";

    return {
      title: backgroundName,
      subtitle: undefined,
      content: (
        <>
          <InfoGrid>
            <InfoPill label="Джерело" value={resolvedSource} />
            <InfoPill label="Навички" value={formatSkillProficiencies(background.skillProficiencies)} />
            <InfoPill label="Інструменти" value={formatToolProficiencies(background.toolProficiencies)} />
            <InfoPill label="Мови" value={formatLanguages([], background.languagesToChooseCount)} />
            <InfoPill label="Особливість" value={background.specialAbilityName || "-"} />
          </InfoGrid>

          {items.length ? (
            <div className="space-y-1.5">
              <InfoSectionTitle>Стартове спорядження</InfoSectionTitle>
              <ul className="space-y-1 text-sm text-slate-200/90">
                {items.map((item, index) => (
                  <li key={`${item}-${index}`} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 rounded-full bg-indigo-400" aria-hidden />
                    <span className="flex-1">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {(background.specialAbilityName || background.description) ? (
            <div className="space-y-1">
              <InfoSectionTitle>Опис особливості</InfoSectionTitle>
              {background.specialAbilityName ? (
                <p className="text-sm font-semibold text-white">{background.specialAbilityName}</p>
              ) : null}
              {background.description ? (
                <FormattedDescription content={background.description} className="text-slate-200/90" />
              ) : null}
            </div>
          ) : null}
        </>
      ),
    };
  }, [backgroundName, entityKind, entityVariantIndex, pers, raceName, subraceName]);

  return (
    <div className="flex min-h-0 flex-col">
      <div
        className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 touch-pan-y"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        <h2 className="font-rpg-display text-xl sm:text-2xl font-bold text-slate-50">Здібності</h2>

        <FeaturesHeaderCards
          raceName={raceName}
          subraceName={subraceName}
          backgroundName={backgroundName}
          raceVariants={(pers as any).raceVariants || []}
          classEntries={classEntries}
          subclassEntries={subclassEntries}
          featsCount={pers.feats?.length || 0}
          bastionEntry={bastionEntry}
          openEntity={openEntity}
          onOpenFeatsManager={() => {
            setIsFeatsManagerMounted(true);
            setFeatsManagerOpen(true);
          }}
        />

      <CustomFeaturesSection pers={pers} onPersUpdate={onPersUpdate} isReadOnly={isReadOnly} />

      {groupedFeatures ? (
        <label className="relative block">
          <span className="sr-only">Пошук по здібностях</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="search"
            value={featureQuery}
            onChange={(event) => setFeatureQuery(event.target.value)}
            placeholder="Пошук по здібностях"
            className="pl-9"
          />
        </label>
      ) : null}

      {!groupedFeatures ? (
        <div className="text-sm text-slate-400">Завантаження фіч…</div>
      ) : shownCategories.length === 0 ? (
        <div className="text-sm text-slate-400">{isSearching ? "Нічого не знайдено" : "Немає здібностей"}</div>
      ) : (
        <div className="space-y-2">
          {shownCategories.map((category) => {
            const variant = categoryVariant(category.kind);
            const total = category.items.length;

            return (
              <Collapsible
                key={isSearching ? `${category.title}:search` : category.title}
                defaultOpen={total > 0}
                className={
                  "group border-l-2 bg-gradient-to-r to-transparent rounded-r-lg p-3 sm:p-4 transition-all duration-300 " +
                  variant.container
                }
              >
                <div className="flex items-center gap-2">
                  <CollapsibleTrigger className="flex items-center gap-3 w-full">
                    <ChevronRight className={"w-5 h-5 transition-transform group-data-[state=open]:rotate-90 " + variant.chevron} />
                    <span className={"font-rpg-display font-bold uppercase tracking-wider text-xs sm:text-sm " + variant.title}>{category.title}</span>
                    <span className={"ml-auto text-[10px] sm:text-xs " + variant.count}>[{total}]</span>
                  </CollapsibleTrigger>
                  {category.hint ? <CategoryHint text={category.hint} /> : null}
                </div>

                <CollapsibleContent className="mt-3 sm:mt-4 pl-1">
                  {total === 0 ? (
                    <div className="text-xs text-slate-400">Немає в цій категорії</div>
                  ) : (
                    <div className="space-y-2">
                      {category.items.map((item) => {
                        const remaining = getUsesRemaining(item);
                        const featureRef = {
                            ...item,
                            displayType: item.displayTypes,
                            usesRemaining: remaining,
                          usesCount: item.usesPer,
                          usePrice: item.usePrice ?? 1
                        };

                        return (
                          <FeatureCard 
                              key={item.key} 
                              feature={featureRef} 
                              onClick={() => {
                                  if (item.magicItem) setMagicItemToShow(item.magicItem);
                                  else setSelected(item);
                              }}
                              isReadOnly={isReadOnly}
                              onSpend={() => spendUses(item)}
                              onRestore={() => restoreOneUse(item)}
                              stateToggle={findStateToggle(item, remaining)}
                              footer={renderPaladinAction(item, remaining)}
                          />
                        );
                      })}
                    </div>
                  )}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      )}

      {!isReadOnly && groupedFeatures?.removed ? <RemovedFeaturesList persId={pers.persId} features={groupedFeatures.removed} onReturned={() => onFeaturesChanged?.()} /> : null}

      <FeatureDetailsDialog
        persId={pers.persId}
        feature={shownFeature}
        spells={selectedFeatureSpells}
        title={shownFeature?.source === "FEAT" ? translateFeatName(shownFeature.name) : shownFeature?.name ?? ""}
        isReadOnly={isReadOnly}
        onClose={() => setSelected(null)}
        onDescriptionSaved={() => onFeaturesChanged?.()}
      />

      <ControlledInfoDialog
        open={entityOpen}
        onOpenChange={(open) => setEntityOpen(open)}
        title={entityDialog.title}
        subtitle={entityDialog.subtitle}
      >
        {entityDialog.content}
      </ControlledInfoDialog>

        <MagicItemInfoModal 
          item={magicItemToShow || {}} 
          open={!!magicItemToShow} 
          onOpenChange={(open) => !open && setMagicItemToShow(null)} 
        />

        {isFeatsManagerMounted && (
          <FeatsSheetManagerModal
            persId={pers.persId}
            existing={featExistingState}
            ruleset={pers.ruleset}
            persFeats={(pers as any).feats ?? []}
            open={featsManagerOpen}
            onOpenChange={setFeatsManagerOpen}
            isReadOnly={isReadOnly}
          />
        )}
      </div>
    </div>
  );
});

export default FeaturesSlide;
