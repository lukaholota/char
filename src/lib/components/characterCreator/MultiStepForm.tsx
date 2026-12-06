"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Weapon } from "@prisma/client";
import { SpellcastingType } from "@/lib/prisma-enums";
import RacesForm from "@/lib/components/characterCreator/RacesForm";
import {CharacterCreateHeader} from "@/lib/components/characterCreator/CharacterCreateHeader";
import {consumeDraftResetNotice, useCreatorDraftStorage, usePersFormStore} from "@/lib/stores/persFormStore";
import ClassesForm from "@/lib/components/characterCreator/ClassesForm";
import BackgroundsForm from "@/lib/components/characterCreator/BackgroundsForm";
import ASIForm from "@/lib/components/characterCreator/ASIForm";
import SkillsForm from "@/lib/components/characterCreator/SkillsForm";
import { BackgroundI, ClassI, RaceI, FeatPrisma } from "@/lib/types/model-types";
import EquipmentForm from "@/lib/components/characterCreator/EquipmentForm";
import { Card } from "@/components/ui/card";
import SignInDialog from "@/lib/components/auth/SignInDialog";
import NameForm from "@/lib/components/characterCreator/NameForm";
import ClassChoiceOptionsForm from "@/lib/components/characterCreator/ClassChoiceOptionsForm";
import { listSubclassGrantedTools } from "@/rules/subclass-granted-tools";
import FeatChoiceOptionsForm from "@/lib/components/characterCreator/FeatChoiceOptionsForm";
import CreationSpellsForm from "@/lib/components/characterCreator/CreationSpellsForm";
import CreationFeatSpellsForm, { type CreationSpellFeat } from "@/lib/components/characterCreator/CreationFeatSpellsForm";
import CreationRaceSpellsForm from "@/lib/components/characterCreator/CreationRaceSpellsForm";
import { useCreationRaceSpellStep } from "@/lib/components/characterCreator/use-creation-race-spell-step";
import { hasFeatSpellChoice } from "@/rules/feat-spell-choices";
import { findCreationSpellQuota } from "@/rules/class-spell-choices-2024";
import { hasCreationSpellChoice2014 } from "@/rules/class-spell-choices-2014";
import ClassOptionalFeaturesForm from "@/lib/components/characterCreator/ClassOptionalFeaturesForm";
import RaceSubraceVariantForm from "@/lib/components/characterCreator/RaceSubraceVariantForm";
import RaceChoiceOptionsForm from "@/lib/components/characterCreator/RaceChoiceOptionsForm";
import SubclassForm from "@/lib/components/characterCreator/SubclassForm";
import SubclassChoiceOptionsForm from "@/lib/components/characterCreator/SubclassChoiceOptionsForm";
import FeatsForm from "@/lib/components/characterCreator/FeatsForm";
import { BackgroundFeatsForm } from "@/lib/components/characterCreator/BackgroundFeatsForm";
import { ExpertiseForm } from "@/lib/components/characterCreator/ExpertiseForm";
import { LanguagesForm } from "@/lib/components/characterCreator/LanguagesForm";
import { forgetPresetSuggestionDismissal, isPresetSuggestionStep, ReadyPresetSuggestion } from "@/components/optimization/ReadyPresetSuggestion";
import { UnfinishedPresetNotice } from "@/components/optimization/UnfinishedPresetNotice";
import { findCreationStepOrder, hasRaceFeatChoice, resolveCreationSteps } from "@/lib/components/characterCreator/creation-step-resolver";
import { buildCreationAbilityScores } from "@/rules/character-creation";
import WeaponMasteryForm from "@/lib/components/characterCreator/WeaponMasteryForm";
import { CreationStepRuleLink } from "@/lib/components/characterCreator/CreationStepRuleLink";
import type { CreationStepRuleExcerpts } from "@/lib/content/creation-step-rule-excerpts";

import { createCharacter } from "@/lib/actions/character";
import { extractSkillsFromChoiceOption, extractExpertisesFromChoiceOption, extractSkillFromOptionName } from "@/lib/logic/characterUtils";
import { toast } from "sonner";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { getRulesStrategy } from "@/rules/strategies";
import { countOriginLanguageChoices } from "@/rules/languages";
import { canJumpForwardTo, isCreationStepCompleted, isCreationStepSkippable } from "./creation-step-completion";
import { findStaleDraftReset } from "./creation-draft-reset";
import { CreationStepLayout } from "./CreationStepLayout";
import { useNextStepHintState } from "@/lib/components/wizard/next-step-hint";
import { hasWeaponMastery } from "@/rules/weapon-mastery";
import { findCreationGroupPickCounts } from "@/rules/creation-choice-pools";
import { PersFormData } from "@/lib/zod/schemas/persCreateSchema";
import { useSession } from "next-auth/react";
import { captureCreationFailed, captureCreationStarted, captureStepBlocked, findCreationAnalytics, finishCreationAttempt } from "@/lib/monitoring/funnel-analytics";
import { useCreationFirstChoice } from "@/lib/monitoring/use-creation-first-choice";
import { useInAppBrowser } from "@/lib/components/auth/use-in-app-browser";
import { useBuildCreatorStep } from "@/lib/optimization/use-build-creator-step";
import { keepRaceChoiceOptionsOfVariant } from "@/rules/race-variant-choice-groups";
import type { RaceChoiceOptionLike } from "@/lib/components/characterCreator/RaceChoiceOptionGroups";

interface Props {
  races: RaceI[];
  classes: ClassI[];
  backgrounds: BackgroundI[];
  weapons: Weapon[];
  feats: FeatPrisma[];
  initialRuleset?: "RULES_2014" | "RULES_2024";
  ruleExcerpts?: CreationStepRuleExcerpts;
  showReadyBuilds?: boolean;
}

export const MultiStepForm = (
  {
    races,
    classes,
    backgrounds,
    weapons,
    feats,
    initialRuleset = "RULES_2014",
    ruleExcerpts,
    showReadyBuilds = false,
  }: Props
) => {
  const isDraftActive = useCreatorDraftStorage(initialRuleset);

  const { data: session, status: sessionStatus } = useSession();
  const inAppBrowser = useInAppBrowser();
  const {
    currentStep,
    nextStep,
    prevStep,
    resetForm,
    formData,
    prevRaceId,
    setPrevRaceId,
    setCurrentStep,
    setTotalSteps,
    isHydrated: isStoreHydrated,
    updateFormData,
    resetNonce,
  } = usePersFormStore();
  const isHydrated = isStoreHydrated && isDraftActive;
  useEffect(() => {
    if (isHydrated && initialRuleset === "RULES_2014" && consumeDraftResetNotice()) {
      toast.info("Ми оновили створення персонажа: тепер спершу обирається клас. Стару чернетку довелося скинути.");
    }
  }, [isHydrated, initialRuleset]);
  const analyticsEdition = initialRuleset === "RULES_2024" ? "2024" : "2014";
  useEffect(() => { captureCreationStarted(analyticsEdition); }, [analyticsEdition]);
  const ignoreAutomaticStep = useCreationFirstChoice(analyticsEdition, currentStep, isHydrated);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [nextDisabled, setNextDisabled] = useState(false);
  const [nextStepHint, setNextStepHint] = useNextStepHintState(currentStep);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isCreatingRef = useRef(false);
  const [serverProblem, setServerProblem] = useState<{ stepId: string; message: string } | null>(null);
  const [initialDataForStep, setInitialDataForStep] = useState<string>("");
  const [highestStepCompleted, setHighestStepCompleted] = useState<number>(0);
  const router = useModeRouter();
  const didMountRef = useRef(false);

  const currentRuleset = (formData.ruleset ?? initialRuleset ?? "RULES_2014") as "RULES_2014" | "RULES_2024";

  useEffect(() => {
    if (!isHydrated) return;

    // If the persisted store contains keys that only exist in Level Up flow,
    // wipe it to avoid leaking invocations/choices into character creation.
    const fd: any = formData as any;
    const hasLevelUpOnlyKeys =
      fd &&
      (fd.levelUpPath !== undefined ||
        fd.infusionSelections !== undefined ||
        fd.levelUpHpIncrease !== undefined ||
        fd.classOptionalFeatureReplacementSelections !== undefined);
    if (hasLevelUpOnlyKeys) {
      resetForm();
      usePersFormStore.persist.clearStorage();
      return;
    }

    setInitialDataForStep(JSON.stringify(formData));
    // When moving forward, update the highest reached step
    if (currentStep - 1 > highestStepCompleted) {
      setHighestStepCompleted(currentStep - 1);
    }
  }, [currentStep, isHydrated, formData, highestStepCompleted, resetForm]);

  useEffect(() => {
    if (!isHydrated || !initialDataForStep) return;
    
    // If data changed on the current step, reset highestStepCompleted to current - 1
    // because future steps might depend on these changes.
    const currentData = JSON.stringify(formData);
    if (currentData !== initialDataForStep) {
      if (highestStepCompleted >= currentStep) {
        setHighestStepCompleted(currentStep - 1);
      }
    }
  }, [formData, currentStep, initialDataForStep, isHydrated, highestStepCompleted]);

  const handleNextDisabledChange = useCallback((disabled: boolean) => {
    setNextDisabled(disabled);
  }, []);

  const handleFinalSubmit = async () => {
    if (sessionStatus !== "authenticated") {
      setAuthDialogOpen(true);
      return;
    }

    // Стан кнопки зʼявляється лише після рендера: другий тап чи Enter до нього створював двійника.
    if (isCreatingRef.current) return;
    isCreatingRef.current = true;
    setIsSubmitting(true);
    try {
      // We need to ensure formData has the latest name update, which happens in NameForm's onSubmit
      // But handleFinalSubmit is called AS the success callback of NameForm, so formData might not be updated yet in the store?
      // Actually, useStepForm calls updateFormData BEFORE calling onSuccess.
      // So formData in store should be up to date?
      // Wait, zustand updates are synchronous usually, but React state updates are batched.
      // However, we are reading from `formData` which is a const from `usePersFormStore()`.
      // This might be stale in the closure.
      // Better to use `usePersFormStore.getState().formData`.
      
      // Редакцію задає адреса конструктора (`/char/create` проти `/2024/char`), а не крок форми:
      // без цього рядка персонаж 2024 їхав у сервер без редакції й зберігався як RULES_2014.
      const currentData = {
        ...usePersFormStore.getState().formData,
        ruleset: currentRuleset,
      } as PersFormData;

      const result = await createCharacter(currentData, findCreationAnalytics());

      if (result.error) {
        const fixStepIndex = findFixStepIndex(steps, result.fixAtSteps);
        captureCreationFailed(analyticsEdition, "server", "manual", result.error, steps[fixStepIndex]?.id);
        if (fixStepIndex >= 0) {
          setServerProblem({ stepId: steps[fixStepIndex].id, message: result.error });
          setCurrentStep(fixStepIndex + 1);
        } else {
          toast.error("Помилка створення", { description: result.error });
        }
        if (result.details) {
            console.error(result.details);
        }
      } else if (result.success) {
        finishCreationAttempt();
        toast.success("Персонажа створено!");
        router.push(`/char/${result.persId}`);
        // Clear draft after navigation starts to avoid a visible "form reset" flash.
        requestAnimationFrame(() => {
          resetForm();
          usePersFormStore.persist.clearStorage();
        });
      }
    } catch (e) {
      captureCreationFailed(analyticsEdition, "network");
      toast.error("Щось пішло не так...");
      console.error(e);
    } finally {
      isCreatingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const previousDraftRef = useRef<{ formData: typeof formData; resetNonce: number } | null>(null);

  useEffect(() => {
    if (!isHydrated) {
      previousDraftRef.current = null;
      return;
    }
    const previous = previousDraftRef.current;
    previousDraftRef.current = { formData, resetNonce };
    if (!previous || previous.resetNonce !== resetNonce) return;
    const staleReset = findStaleDraftReset(previous.formData, formData);
    if (Object.keys(staleReset).length) updateFormData(staleReset);
  }, [formData, isHydrated, resetNonce, updateFormData]);

  const race = useMemo(() => races.find(r => r.raceId === formData.raceId) as RaceI, [races, formData.raceId])
  const subrace = useMemo(
    () => (race?.subraces || []).find((sr) => sr.subraceId === formData.subraceId),
    [race, formData.subraceId]
  );
  const cls = useMemo(() => classes.find(c => c.classId === formData.classId) as ClassI, [classes, formData.classId])
  const subclass = useMemo(
    () => (cls?.subclasses || []).find((sc) => sc.subclassId === formData.subclassId),
    [cls, formData.subclassId]
  );

  const hasSpellcasting = useMemo(() => {
    const classType = (cls as any)?.spellcastingType as SpellcastingType | undefined;
    const subclassType = (subclass as any)?.spellcastingType as SpellcastingType | undefined;
    return Boolean(
      (classType && classType !== SpellcastingType.NONE) ||
        (subclassType && subclassType !== SpellcastingType.NONE)
    );
  }, [cls, subclass]);
  const bg = useMemo(() => backgrounds.find(b => b.backgroundId === formData.backgroundId) as BackgroundI, [backgrounds, formData.backgroundId])
  const hasLevelOneChoices = useMemo(
    () => Boolean(cls?.classChoiceOptions?.some((opt) => (opt.levelsGranted || []).includes(1))),
    [cls]
  );
  const hasLevelOneOptionalFeatures = useMemo(
    () => Boolean(cls?.classOptionalFeatures?.some((opt) => (opt.grantedOnLevels || []).includes(1))),
    [cls]
  );
  const hasSubraces = useMemo(() => (race?.subraces?.length ?? 0) > 0, [race]);
  const hasRaceVariants = useMemo(() => (race?.raceVariants?.length ?? 0) > 0, [race]);
  const raceVariant = useMemo(() => 
    race?.raceVariants?.find(v => v.raceVariantId === formData.raceVariantId), 
    [race, formData.raceVariantId]
  );
  const hasRaceChoiceOptions = useMemo(
    () => keepRaceChoiceOptionsOfVariant((race as { raceChoiceOptions?: RaceChoiceOptionLike[] } | undefined)?.raceChoiceOptions ?? [], raceVariant?.name).length > 0,
    [race, raceVariant?.name],
  );
  const hasFeatChoice = hasRaceFeatChoice(race?.name, raceVariant?.name);
  // Друга риса Людини 2024 приходить з опції виду: опція дає фічу, фіча висить на рисі.
  const speciesFeat = useMemo(() => {
    const chosenTraitFeatureIds = new Set<number>(
      Object.values(formData.raceChoiceSelections ?? {}).flatMap((id) => {
        const option = (race as any)?.raceChoiceOptions?.find((candidate: any) => candidate.optionId === id);
        return (option?.traits ?? []).map((trait: any) => Number(trait.featureId ?? trait.feature?.featureId));
      }),
    );
    return feats.find((candidate: any) => (candidate.grantsFeature ?? []).some((feature: any) => chosenTraitFeatureIds.has(feature.featureId)));
  }, [feats, race, formData.raceChoiceSelections]);
  const hasSpeciesFeatChoices = useMemo(() => (speciesFeat?.featChoiceOptions?.length ?? 0) > 0, [speciesFeat]);
  const feat = useMemo(() => feats.find(f => f.featId === formData.featId), [feats, formData.featId]);

  /// Превʼю зміни характеристики на кроці «Опції риси» рахувало base 10 + ASI, ігноруючи расу
  /// (BUG-012): раса з +2 СПР показувала «14 → 15» замість «16 → 17». Ті самі доданки, що й у
  /// сервера, дає `buildCreationAbilityScores` — тут вона кличеться без рис, бо превʼю показує
  /// саме приріст від риси, яку гравець зараз обирає.
  const creationAbilityScores = useMemo(
    () =>
      buildCreationAbilityScores({
        ruleset: currentRuleset,
        asiSystem: formData.asiSystem ?? "POINT_BUY",
        pointBuy: formData.asi ?? [],
        simple: formData.simpleAsi ?? [],
        custom: formData.customAsi,
        isDefaultASI: formData.isDefaultASI ?? true,
        raceASI: race?.ASI,
        variantASI: (raceVariant as any)?.overridesRaceASI,
        subraceASI: (subrace as any)?.additionalASI,
        subraceReplacesASI: Boolean((subrace as any)?.replacesASI),
        racialChoices: formData.racialBonusChoiceSchema,
        raceChoiceAbilityBonuses: Object.values(formData.raceChoiceSelections ?? {})
          .map((id: any) => race?.raceChoiceOptions?.find((option) => option.optionId === id))
          .filter(Boolean)
          .map((option: any) => ({ ASI: option.ASI })),
        feats: [],
      }).scores,
    [currentRuleset, formData, race, subrace, raceVariant],
  );
  const hasFeatChoices = useMemo(() => (feat?.featChoiceOptions?.length ?? 0) > 0, [feat]);
  const hasBackgroundFeatChoice = useMemo(() => (bg?.gainsFeats?.length ?? 0) > 0, [bg]);
  const backgroundFeat = useMemo(() => {
    const originFeatId = getRulesStrategy(currentRuleset).getOriginFeatRequirement(bg ?? {}).originFeatId;
    return feats.find(f => f.featId === (formData.backgroundFeatId ?? originFeatId));
  }, [feats, formData.backgroundFeatId, bg, currentRuleset]);
  const hasBackgroundFeatChoices = useMemo(() => (backgroundFeat?.featChoiceOptions?.length ?? 0) > 0, [backgroundFeat]);

  const featSelectedSkills = useMemo(() => {
    if (!feat || !formData.featChoiceSelections) return [];
    const skills: string[] = [];
    Object.values(formData.featChoiceSelections).forEach((val: any) => {
      const ids = Array.isArray(val) ? val : [val];
      ids.forEach((id) => {
        const opt = feat.featChoiceOptions?.find((o: any) => o.choiceOptionId === id);
        if (!opt) return;
        extractSkillsFromChoiceOption(opt.choiceOption).forEach((s) => {
          if (s && s !== "UNKNOWN") skills.push(s);
        });
      });
    });
    return skills;
  }, [feat, formData.featChoiceSelections]);

  const backgroundFeatSelectedSkills = useMemo(() => {
    if (!backgroundFeat || !formData.backgroundFeatChoiceSelections) return [];
    const skills: string[] = [];
    Object.values(formData.backgroundFeatChoiceSelections).forEach((val: any) => {
      const ids = Array.isArray(val) ? val : [val];
      ids.forEach((id) => {
        const opt = backgroundFeat.featChoiceOptions?.find((o: any) => o.choiceOptionId === id);
        if (!opt) return;
        extractSkillsFromChoiceOption(opt.choiceOption).forEach((s) => {
          if (s && s !== "UNKNOWN") skills.push(s);
        });
      });
    });
    return skills;
  }, [backgroundFeat, formData.backgroundFeatChoiceSelections]);

  const featSelectedExpertises = useMemo(() => {
    if (!feat || !formData.featChoiceSelections) return [];
    const expertises: string[] = [];
    Object.values(formData.featChoiceSelections).forEach((val: any) => {
      const ids = Array.isArray(val) ? val : [val];
      ids.forEach((id) => {
        const opt = feat.featChoiceOptions?.find((o: any) => o.choiceOptionId === id);
        if (!opt) return;
        extractExpertisesFromChoiceOption(opt.choiceOption).forEach((s) => expertises.push(s));
      });
    });
    return expertises;
  }, [feat, formData.featChoiceSelections]);

  const backgroundFeatSelectedExpertises = useMemo(() => {
    if (!backgroundFeat || !formData.backgroundFeatChoiceSelections) return [];
    const expertises: string[] = [];
    Object.values(formData.backgroundFeatChoiceSelections).forEach((val: any) => {
      const ids = Array.isArray(val) ? val : [val];
      ids.forEach((id) => {
        const opt = backgroundFeat.featChoiceOptions?.find((o: any) => o.choiceOptionId === id);
        if (!opt) return;
        extractExpertisesFromChoiceOption(opt.choiceOption).forEach((s) => expertises.push(s));
      });
    });
    return expertises;
  }, [backgroundFeat, formData.backgroundFeatChoiceSelections]);

  const featSelectedIds = useMemo(() => {
    if (!formData.featChoiceSelections) return [];
    const ids: number[] = [];
    Object.values(formData.featChoiceSelections).forEach((val: any) => {
        if (Array.isArray(val)) ids.push(...val);
        else ids.push(val);
    });
    return ids;
  }, [formData.featChoiceSelections]);

  const backgroundFeatSelectedIds = useMemo(() => {
    if (!formData.backgroundFeatChoiceSelections) return [];
    const ids: number[] = [];
    Object.values(formData.backgroundFeatChoiceSelections).forEach((val: any) => {
        if (Array.isArray(val)) ids.push(...val);
        else ids.push(val);
    });
    return ids;
  }, [formData.backgroundFeatChoiceSelections]);

  const allSelectionsSkills = useMemo(() => {
    const skills = new Set<string>();
    
    // Race
    if (race && (formData as any).raceChoiceSelections) {
      Object.values((formData as any).raceChoiceSelections).forEach((id: any) => {
        const opt = (race as any).raceChoiceOptions?.find((o: any) => o.optionId === id);
        if (opt) {
          const rawName = (opt as any).optionNameEng ?? opt.optionName ?? "";
          const s = extractSkillFromOptionName(String(rawName));
          if (s && s !== "UNKNOWN") skills.add(s);
        }
      });
    }

    // Class
    if (cls && formData.classChoiceSelections) {
        Object.values(formData.classChoiceSelections).forEach((val: any) => {
            const ids = Array.isArray(val) ? val : [val];
            ids.forEach(id => {
                const opt = cls.classChoiceOptions?.find((o: any) => o.choiceOptionId === id);
                if (opt) {
                    extractSkillsFromChoiceOption(opt.choiceOption).forEach((s) => skills.add(s));
                }
            });
        });
    }

    // Subclass
    if (subclass && formData.subclassChoiceSelections) {
        Object.values(formData.subclassChoiceSelections).forEach((val: any) => {
            const ids = Array.isArray(val) ? val : [val];
            ids.forEach(id => {
                const opt = subclass.subclassChoiceOptions?.find((o: any) => o.choiceOptionId === id);
                if (opt) {
                    extractSkillsFromChoiceOption(opt.choiceOption).forEach((s) => skills.add(s));
                }
            });
        });
    }

    return Array.from(skills);
  }, [race, cls, subclass, formData]);

  const allSelectionsExpertises = useMemo(() => {
    const expertises = new Set<string>();
    
    // Class
    if (cls && formData.classChoiceSelections) {
        Object.values(formData.classChoiceSelections).forEach((val: any) => {
            const ids = Array.isArray(val) ? val : [val];
            ids.forEach(id => {
                const opt = cls.classChoiceOptions?.find((o: any) => o.choiceOptionId === id);
                if (opt) {
                  extractExpertisesFromChoiceOption(opt.choiceOption).forEach((s) => expertises.add(s));
                }
            });
        });
    }

    // Subclass
    if (subclass && formData.subclassChoiceSelections) {
        Object.values(formData.subclassChoiceSelections).forEach((val: any) => {
            const ids = Array.isArray(val) ? val : [val];
            ids.forEach(id => {
                const opt = subclass.subclassChoiceOptions?.find((o: any) => o.choiceOptionId === id);
                if (opt) {
                  extractExpertisesFromChoiceOption(opt.choiceOption).forEach((s) => expertises.add(s));
                }
            });
        });
    }

    return Array.from(expertises);
  }, [cls, subclass, formData.classChoiceSelections, formData.subclassChoiceSelections]);

  const subclassGrantedTools = useMemo(
    () => listSubclassGrantedTools(subclass, formData.subclassChoiceSelections, 1),
    [subclass, formData.subclassChoiceSelections]
  );

  const hasSubclasses = useMemo(() => {
    if (!cls) return false;
    const strategy = getRulesStrategy((cls.ruleset as "RULES_2014" | "RULES_2024") ?? currentRuleset);
    return strategy.needsSubclassSelection({ subclassLevel: cls.subclassLevel }, false, 1) && (cls.subclasses?.length ?? 0) > 0;
  }, [cls, currentRuleset]);

  const hasLevelOneSubclassChoices = useMemo(
    () => Boolean(subclass?.subclassChoiceOptions?.some((opt) => (opt.levelsGranted || []).includes(1))),
    [subclass]
  );

  const activeFeatures = useMemo(() => {
    if (!cls) return [];
    let features = [...cls.features.filter(f => f.levelGranted === 1).map(f => f.feature)];

    // Class Choices
    if (formData.classChoiceSelections) {
      Object.values(formData.classChoiceSelections).forEach((val: any) => {
        const ids = Array.isArray(val) ? val : [val];
        ids.forEach(id => {
          const opt = cls.classChoiceOptions?.find(o => o.choiceOptionId === id);
          if (opt && opt.levelsGranted?.includes(1)) {
            opt.choiceOption.features.forEach(f => features.push(f.feature));
          }
        });
      });
    }
    
    // Remove if replaced by optional features
    if (formData.classOptionalFeatureSelections) {
      const replacedIds = new Set<number>();
      cls.classOptionalFeatures.forEach(cof => {
        if (formData.classOptionalFeatureSelections![cof.optionalFeatureId]) {
          cof.replacesFeatures.forEach(rf => replacedIds.add(rf.replacedFeatureId));
        }
      });
      features = features.filter(f => !replacedIds.has(f.featureId));
      
      // Add optional features themselves
      cls.classOptionalFeatures.forEach(cof => {
        if (formData.classOptionalFeatureSelections![cof.optionalFeatureId] && cof.feature) {
          features.push(cof.feature);
        }
      });
    }

    if (subclass) {
      features.push(...subclass.features.filter(f => f.levelGranted === 1).map(f => f.feature));

      // Subclass Choices
      if (formData.subclassChoiceSelections) {
        Object.values(formData.subclassChoiceSelections).forEach((val: any) => {
          const ids = Array.isArray(val) ? val : [val];
          ids.forEach(id => {
            const opt = subclass.subclassChoiceOptions?.find(o => o.choiceOptionId === id);
            if (opt && opt.levelsGranted?.includes(1)) {
              opt.choiceOption.features.forEach(f => features.push(f.feature));
            }
          });
        });
      }
    }
    
    // Race features and choices
    if (race) {
      features.push(...race.traits.map(t => t.feature));
      if (subrace) {
        features.push(...subrace.traits.map(t => t.feature));
      }
      if (raceVariant) {
        features.push(...raceVariant.traits.map(t => t.feature));
      }

      if (formData.raceChoiceSelections) {
        Object.values(formData.raceChoiceSelections).forEach((id: any) => {
          const opt = (race as any).raceChoiceOptions?.find((o: any) => o.optionId === id);
          if (opt?.traits?.length) {
            opt.traits.forEach((t: any) => features.push(t.feature));
          }
        });
      }
    }
    
    return features;
  }, [cls, subclass, race, subrace, raceVariant, formData]);

  const hasExpertiseChoice = useMemo(() => {
    const hasKnowledgeChoicesAtLevelOne = (subclass?.subclassChoiceOptions || []).some((opt: any) => {
      if (!(opt?.levelsGranted || []).includes(1)) return false;
      const groupName = String(opt?.choiceOption?.groupName || "").toLowerCase();
      const effectKind = String(opt?.choiceOption?.effectKind || "").toUpperCase();
      return (
        groupName.includes("благословення знань") ||
        groupName.includes("blessings of knowledge") ||
        effectKind === "SKILL_EXPERTISE"
      );
    });

    return activeFeatures.some(f => {
      if (String((f as any)?.engName || "") === "Blessings of Knowledge" && hasKnowledgeChoicesAtLevelOne) {
        return false;
      }
      const se = f.skillExpertises as any;
      return (se?.count || 0) > 0 || se?.chooseFromCurrentProficiencies || (se?.options?.length > 0);
    });
  }, [activeFeatures, subclass]);

  const hasLanguageChoice = useMemo(() => {
    if (!race || !cls) return false;

    const raceChoiceCounts = Object.values(formData.raceChoiceSelections ?? {}).map((id: any) => {
      const opt = race.raceChoiceOptions?.find((o) => o.optionId === id);
      return (opt as any)?.languagesToChooseCount;
    });

    return countOriginLanguageChoices(currentRuleset, [
      race.languagesToChooseCount,
      cls.languagesToChooseCount,
      subclass?.languagesToChooseCount,
      subrace?.languagesToChooseCount,
      bg?.languagesToChooseCount,
      feat?.grantedLanguageCount,
      backgroundFeat?.grantedLanguageCount,
      ...raceChoiceCounts,
    ], activeFeatures.map((f) => f.languagesToChooseCount)) > 0;
  }, [race, cls, subclass, subrace, bg, feat, backgroundFeat, activeFeatures, formData.raceChoiceSelections, currentRuleset]);

  /// Майстерність зброї має лише той клас, чия прогресія дає ємність на першому рівні —
  /// правило читає дані класу, а не список назв.
  const hasClassWeaponMastery = useMemo(
    () => hasWeaponMastery([{ className: cls?.name ?? "", classLevel: 1, masteryProgression: cls?.weapon_mastery_progression ?? [] }]),
    [cls],
  );

  const hasSpellChoice = useMemo(
    () => Boolean(cls && (currentRuleset === "RULES_2024" ? findCreationSpellQuota(cls.name, []) : hasCreationSpellChoice2014(cls.name))),
    [cls, currentRuleset],
  );

  const spellChoiceFeats = useMemo((): CreationSpellFeat[] => {
    if (currentRuleset !== "RULES_2024") return [];
    return [
      ...(backgroundFeat && hasFeatSpellChoice(currentRuleset, backgroundFeat.name)
        ? [{ source: "BACKGROUND_ORIGIN" as const, featId: backgroundFeat.featId, featName: backgroundFeat.name, selections: formData.backgroundFeatChoiceSelections }]
        : []),
      ...(speciesFeat && hasFeatSpellChoice(currentRuleset, speciesFeat.name)
        ? [{ source: "SPECIES_VERSATILITY" as const, featId: speciesFeat.featId, featName: speciesFeat.name, selections: formData.speciesFeatChoiceSelections }]
        : []),
    ];
  }, [backgroundFeat, speciesFeat, currentRuleset, formData.backgroundFeatChoiceSelections, formData.speciesFeatChoiceSelections]);
  const hasFeatSpellStep = spellChoiceFeats.length > 0;
  const hasRaceSpellChoice = useCreationRaceSpellStep(race, subrace);

  const steps = useMemo(() => {
    return resolveCreationSteps({
      hasSubraces,
      hasRaceVariants,
      hasRaceChoiceOptions,
      hasSpeciesFeatChoices,
      hasSubclasses,
      hasLevelOneSubclassChoices,
      hasLevelOneChoices,
      hasLevelOneOptionalFeatures,
      hasWeaponMastery: hasClassWeaponMastery,
      hasSpellChoice,
      hasFeatChoice,
      hasFeatChoices,
      hasBackgroundFeatChoice,
      hasBackgroundFeatChoices,
      hasFeatSpellChoice: hasFeatSpellStep,
      hasRaceSpellChoice,
      hasExpertiseChoice,
      hasLanguageChoice,
    }, findCreationStepOrder(initialRuleset));
  }, [
    initialRuleset,
    hasClassWeaponMastery,
    hasSpellChoice,
    hasLevelOneChoices,
    hasLevelOneOptionalFeatures,
    hasSubraces,
    hasRaceVariants,
    hasRaceChoiceOptions,
    hasSpeciesFeatChoices,
    hasSubclasses,
    hasLevelOneSubclassChoices,
    hasFeatChoice,
    hasFeatChoices,
    hasBackgroundFeatChoice,
    hasBackgroundFeatChoices,
    hasFeatSpellStep,
    hasRaceSpellChoice,
    hasExpertiseChoice,
    hasLanguageChoice,
  ]);

  useEffect(() => {
    const total = steps.length;
    setTotalSteps(total);
    
    // DON'T reset currentStep if:
    // 1. Store hasn't hydrated yet (data still loading from localStorage)
    // 2. formData suggests user has progressed beyond what steps currently show
    //    (e.g. user has featId but steps don't include feat step yet)
    
    if (!isHydrated) {
      // Wait for hydration to complete before adjusting steps
      return;
    }
    
    // Check if formData has critical fields that suggest more steps should exist
    const hasProgressedData = 
      formData.raceId || 
      formData.classId || 
      formData.backgroundId ||
      formData.featId ||
      formData.backgroundFeatId ||
      formData.skills?.length ||
      formData.name;
    
    // Only reduce currentStep if we're confident steps calculation is accurate
    // If user has data but steps is short, it means dependencies (race/class) aren't loaded yet
    if (currentStep > total) {
      // If user has formData but steps seem incomplete, DON'T reset yet
      if (hasProgressedData && total < 8) {
        // Likely still initializing - wait for races/classes to load
        console.log('[MultiStepForm] Waiting for data to load before adjusting currentStep');
        return;
      }
      
      // Safe to reset - either no data, or steps calculation is complete
      setCurrentStep(total);
    }
  }, [steps, currentStep, isHydrated, formData, setCurrentStep, setTotalSteps]);

  useBuildCreatorStep(initialRuleset, steps, isHydrated, ignoreAutomaticStep);

  const activeStepId = steps[currentStep - 1]?.id;
  useEffect(() => {
    if (serverProblem && activeStepId !== serverProblem.stepId) setServerProblem(null);
  }, [activeStepId, serverProblem]);

  const canJumpTo = useCallback(
    (stepOrder: number) =>
      stepOrder <= currentStep || (!nextDisabled && canJumpForwardTo({ steps, stepOrder, highestStepCompleted: Math.max(highestStepCompleted, currentStep), data: formData })),
    [steps, currentStep, highestStepCompleted, formData, nextDisabled],
  );

  const jumpToStep = useCallback((stepOrder: number) => {
    if (steps[stepOrder - 1] && canJumpTo(stepOrder)) setCurrentStep(stepOrder);
  }, [steps, canJumpTo, setCurrentStep]);

  const renderStep = () => {
    const activeComponent = steps[currentStep - 1]?.component;

    switch (activeComponent) {
      case "races":
        return (
          <RacesForm
            races={races}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "raceDetails":
        return (
          <RaceSubraceVariantForm
            race={race}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "raceChoices":
        return (
          <RaceChoiceOptionsForm
            race={race}
            subraceId={formData.subraceId ?? null}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "feat":
        return (
          <FeatsForm
            feats={feats}
            race={race}
            subrace={subrace}
            raceVariant={raceVariant}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            prereqContext={{
              hasSpellcasting,
              race: race?.name as any,
              subrace: (subrace as any)?.name,
            }}
          />
        );
      case "featChoices":
        return (
          <FeatChoiceOptionsForm
            selectedFeat={feat}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            baseAbilityScores={creationAbilityScores}
            mode="race"
            extraExistingSkills={[...backgroundFeatSelectedSkills, ...allSelectionsSkills]}
            extraExistingChoiceOptionIds={backgroundFeatSelectedIds}
            extraExistingExpertises={[...backgroundFeatSelectedExpertises, ...allSelectionsExpertises]}
          />
        );
      case "backgroundFeat":
        return (
          <BackgroundFeatsForm
            feats={bg?.gainsFeats || []}
            race={race}
            subrace={subrace as any}
            raceVariant={raceVariant}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            prereqContext={{
              hasSpellcasting,
              race: race?.name as any,
              subrace: (subrace as any)?.name,
            }}
          />
        );
      case "speciesFeatChoices":
        return (
          <FeatChoiceOptionsForm
            selectedFeat={speciesFeat as any}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            baseAbilityScores={creationAbilityScores}
            mode="species"
            extraExistingSkills={[...featSelectedSkills, ...backgroundFeatSelectedSkills, ...allSelectionsSkills]}
            extraExistingChoiceOptionIds={[...featSelectedIds, ...backgroundFeatSelectedIds]}
            extraExistingExpertises={[...featSelectedExpertises, ...backgroundFeatSelectedExpertises, ...allSelectionsExpertises]}
          />
        );
      case "backgroundFeatChoices":
        return (
          <FeatChoiceOptionsForm
            selectedFeat={backgroundFeat as any}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            baseAbilityScores={creationAbilityScores}
            mode="background"
            extraExistingSkills={[...featSelectedSkills, ...allSelectionsSkills]}
            extraExistingChoiceOptionIds={featSelectedIds}
            extraExistingExpertises={[...featSelectedExpertises, ...allSelectionsExpertises]}
          />
        );
      case "featSpells":
        return <CreationFeatSpellsForm feats={spellChoiceFeats} formId={activeFormId} onNextDisabledChange={handleNextDisabledChange} />;
      case "raceSpells":
        return <CreationRaceSpellsForm formId={activeFormId} onNextDisabledChange={handleNextDisabledChange} />;
      case "class":
        return (
          <ClassesForm
            classes={classes}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "subclass":
        return (
          <SubclassForm
            cls={cls}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "subclassChoices":
        return (
          <SubclassChoiceOptionsForm
            selectedSubclass={subclass}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "classChoices":
        return (
          <ClassChoiceOptionsForm
            selectedClass={cls}
            groupPickCounts={cls && findCreationGroupPickCounts(cls.name, (cls.classChoiceOptions || []).map((opt) => opt.choiceOption.groupName))}
            ownedTools={subclassGrantedTools}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "classOptional":
        return (
          <ClassOptionalFeaturesForm
            selectedClass={cls}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "weaponMastery":
        return (
          <WeaponMasteryForm
            selectedClass={cls}
            weapons={weapons}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "spells":
        return <CreationSpellsForm selectedClass={cls} formId={activeFormId} abilityScores={creationAbilityScores} onNextDisabledChange={handleNextDisabledChange} />;
      case "background":
        return (
          <BackgroundsForm
            backgrounds={backgrounds} feats={feats}
            formId={activeFormId}
            className={cls?.name}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "asi":
        if (!race || !cls) {
          return (
            <Card className="p-4 text-center text-slate-200">
              Спершу оберіть расу та клас.
            </Card>
          );
        }
        return (
          <ASIForm
            race={race}
            raceVariant={raceVariant}
            selectedClass={cls}
            background={bg}
            ruleset={currentRuleset}
            prevRaceId={prevRaceId}
            setPrevRaceId={setPrevRaceId}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "skills":
        if (!race || !cls || !bg) {
          return (
            <Card className="p-4 text-center text-slate-200">
              Спершу завершіть расу, клас та передісторію.
            </Card>
          );
        }
        return (
          <SkillsForm
            race={race}
            raceVariant={raceVariant}
            selectedClass={cls}
            background={bg}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            activeFeatures={activeFeatures}
            extraExistingSkills={[...featSelectedSkills, ...backgroundFeatSelectedSkills, ...allSelectionsSkills, ...allSelectionsExpertises]}
            extraExistingExpertises={[...featSelectedExpertises, ...backgroundFeatSelectedExpertises, ...allSelectionsExpertises]}
          />
        );
      case "expertise":
        return (
          <ExpertiseForm
            selectedClass={cls}
            subclass={subclass}
            activeFeatures={activeFeatures}
            race={race}
            background={bg}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
            extraSkills={[...featSelectedSkills, ...backgroundFeatSelectedSkills, ...allSelectionsSkills]}
            extraExpertises={[...featSelectedExpertises, ...backgroundFeatSelectedExpertises, ...allSelectionsExpertises]}
          />
        );
      case "languages":
        return (
          <LanguagesForm
            race={race}
            selectedClass={cls}
            subclass={subclass}
            background={bg}
            selectedSubrace={subrace as any}
            activeFeatures={activeFeatures}
            feat={feat}
            backgroundFeat={backgroundFeat}
            originRuleset={currentRuleset}
            isOptional={currentRuleset !== "RULES_2024"}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "equipment":
        if (!race || !cls) {
          return (
            <Card className="p-4 text-center text-slate-200">
              Спершу заповніть попередні кроки.
            </Card>
          );
        }
        return (
          <EquipmentForm
            weapons={weapons}
            selectedClass={cls}
            background={bg}
            race={race}
            formId={activeFormId}
            onNextDisabledChange={handleNextDisabledChange}
          />
        );
      case "name":
        return (
          <NameForm
            formId={activeFormId}
            ruleset={currentRuleset}
            race={race}
            raceVariant={raceVariant}
            selectedClass={cls}
            background={bg}
            backgroundFeat={backgroundFeat as any}
            speciesFeat={speciesFeat}
            feat={feat}
            weapons={weapons}
            onSuccess={handleFinalSubmit}
          />
        );
      default:
        return null;
    }
  }

  const completedStepCount = steps.filter((step) => isCreationStepCompleted(step.id, formData)).length;
  const progress = Math.round((completedStepCount / steps.length) * 100);
  const activeFormId = `character-step-form-${currentStep}`;

  useEffect(() => {
    if (!isHydrated) return;
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    window.scrollTo({ top: 0, left: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  }, [currentStep, isHydrated]);

  return (
    <CreationStepLayout
      header={
        <>
          <CharacterCreateHeader
            showReadyBuilds={showReadyBuilds}
            onReset={() => {
              forgetPresetSuggestionDismissal();
              resetForm();
            }}
            onOpenAuth={() => setAuthDialogOpen(true)}
            isAuthenticated={sessionStatus === "authenticated" && !!session?.user}
            showSignInAtEndNotice={sessionStatus === "unauthenticated" && initialRuleset === "RULES_2014" && currentStep === 1 && inAppBrowser?.isEmbedded === false}
          />
          {showReadyBuilds && initialRuleset === "RULES_2014" ? <UnfinishedPresetNotice /> : null}
        </>
      }
      ruleLink={
        <CreationStepRuleLink
          stepId={steps[currentStep - 1]?.id}
          ruleset={currentRuleset}
          excerpts={ruleExcerpts}
        />
      }
      steps={steps}
      currentStep={currentStep}
      progress={progress}
      isStepDone={(stepOrder) => stepOrder <= highestStepCompleted && isCreationStepCompleted(steps[stepOrder - 1].id, formData)}
      canJumpTo={canJumpTo}
      onJump={jumpToStep}
      onHintChange={setNextStepHint}
      activeFormId={activeFormId}
      isNextBlocked={nextDisabled}
      nextStepHint={nextStepHint}
      isSubmitting={isSubmitting}
      onPrev={prevStep}
      onSkip={isCreationStepSkippable(activeStepId) ? () => { toast.info("Крок пропущено — доповните пізніше в листі персонажа."); nextStep(); } : undefined}
      onNextBlocked={(stepId, hint) => captureStepBlocked("creation", analyticsEdition, stepId, hint)}
      after={
        <>
          {showReadyBuilds && initialRuleset === "RULES_2014" && cls && isPresetSuggestionStep(steps[currentStep - 1]?.id) ? (
            <ReadyPresetSuggestion key={resetNonce} classKey={cls.name} subclassKey={subclass?.name ?? null} raceKey={race?.name ?? null} />
          ) : null}

          <SignInDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} analyticsTrigger="creator_submit" isFromCreatorDraft />
        </>
      }
    >
      {serverProblem && serverProblem.stepId === activeStepId ? (
        <div role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-100">
          <p className="font-semibold">Персонажа не створено — виправте цей крок</p>
          <p>{serverProblem.message}</p>
        </div>
      ) : null}
      {isDraftActive ? <React.Fragment key={resetNonce}>{renderStep()}</React.Fragment> : null}
    </CreationStepLayout>
  )
}

function findFixStepIndex(steps: readonly { id: string }[], fixAtSteps: readonly string[] | undefined): number {
  const stepId = fixAtSteps?.find((id) => steps.some((step) => step.id === id));
  return stepId ? steps.findIndex((step) => step.id === stepId) : -1;
}

export default MultiStepForm
