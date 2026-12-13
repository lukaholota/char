"use client";

import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { ModeLink } from "@/components/no-ai/ModeLink";
import { isCreationStepCompleted } from "@/lib/components/characterCreator/creation-step-completion";
import { CreationStepLayout } from "@/lib/components/characterCreator/CreationStepLayout";
import { CreationStepRuleLink } from "@/lib/components/characterCreator/CreationStepRuleLink";
import { useStaleDraftReset } from "@/lib/components/characterCreator/use-stale-draft-reset";
import { useNextStepHintState } from "@/lib/components/wizard/next-step-hint";
import type { CreationStepRuleExcerpts } from "@/lib/content/creation-step-rule-excerpts";
import type { OriginKind } from "@/lib/stores/formerOriginDraft";
import { useOriginChangeDraftStorage, usePersFormStore } from "@/lib/stores/persFormStore";
import type { IdentityChangeResult } from "@/server/db/identity-change";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import { findOriginChangeLabels } from "./origin-change-labels";
import { useOriginChangeSubmission } from "./use-origin-change-submission";

export type StepProps = { formId: string; onNextDisabledChange: (disabled: boolean) => void };
export type OriginChangeStep = { id: string; name: string; isShown?: boolean; isComplete?: boolean; render: (props: StepProps) => ReactNode };
export type ReviewProps = StepProps & { problem: string | null; onSubmit: () => void };

type Props = {
  kind: OriginKind;
  pers: OriginChangePers;
  currentName: string;
  ruleExcerpts?: CreationStepRuleExcerpts;
  steps: OriginChangeStep[];
  renderReview: (props: ReviewProps) => ReactNode;
  onSave: () => Promise<IdentityChangeResult>;
};

export function OriginChangeWizard({ kind, pers, currentName, ruleExcerpts, steps: allSteps, renderReview, onSave }: Props) {
  const isDraftActive = useOriginChangeDraftStorage(kind, pers.persId);
  const { formData, currentStep, setCurrentStep, setTotalSteps, prevStep, resetNonce, isHydrated } = usePersFormStore();
  const [isNextBlocked, setIsNextBlocked] = useState(false);
  const [nextStepHint, setNextStepHint] = useNextStepHintState(currentStep);
  const { isSaving, save } = useOriginChangeSubmission(pers.persId, onSave);
  const labels = findOriginChangeLabels(kind, pers.ruleset);
  useStaleDraftReset();

  const steps = [...allSteps.filter((step) => step.isShown !== false), { id: "review", name: "Перевірка", isComplete: false }];
  const isComplete = (index: number) => steps[index].isComplete ?? isCreationStepCompleted(steps[index].id, formData);
  const unfinishedIndex = steps.findIndex((_, index) => !isComplete(index));
  const reachedStep = useReachedStep(currentStep, resetNonce);
  const canJumpTo = (order: number) => order <= currentStep || (!isNextBlocked && order <= Math.max(reachedStep, currentStep + 1) && unfinishedIndex >= order - 1);

  const isReady = isDraftActive && isHydrated;
  useEffect(() => {
    if (!isReady) return;
    setTotalSteps(steps.length);
    if (currentStep > steps.length) setCurrentStep(steps.length);
  }, [isReady, steps.length, currentStep, setCurrentStep, setTotalSteps]);
  useScrollToTop(currentStep, isReady);

  const formId = `character-step-form-${currentStep}`;
  const onNextDisabledChange = useCallback((disabled: boolean) => setIsNextBlocked(disabled), []);
  const stepProps = { formId, onNextDisabledChange };
  const activeStep = allSteps.find((step) => step.id === steps[currentStep - 1]?.id);
  const reviewProblem = unfinishedIndex < steps.length - 1 ? `Поверніться до кроку «${steps[unfinishedIndex].name}» і завершіть його.` : null;

  return (
    <CreationStepLayout
      header={
        <div className="glass-panel border-gradient-rpg w-full rounded-2xl px-3 py-4 sm:px-4 sm:py-4 md:px-6 md:py-5">
          <h1 className="font-rpg-display text-xl font-semibold uppercase tracking-widest text-slate-200 sm:text-2xl md:text-3xl">{labels.title}</h1>
          <p className="mt-1 text-slate-300">{pers.name}, зараз: {currentName}</p>
          <ModeLink href={`/char/${pers.persId}`} className="inline-flex min-h-10 items-center text-arcane-300 underline focus-visible:outline focus-visible:outline-2">Повернутися до персонажа</ModeLink>
        </div>
      }
      ruleLink={<CreationStepRuleLink stepId={activeStep?.id} ruleset={pers.ruleset} excerpts={ruleExcerpts} />}
      steps={steps}
      currentStep={currentStep}
      progress={Math.round((Math.min(currentStep, unfinishedIndex + 1) - 1) / (steps.length - 1) * 100)}
      isStepDone={(order) => order < Math.max(reachedStep, currentStep) && isComplete(order - 1)}
      canJumpTo={canJumpTo}
      onJump={(order) => { if (canJumpTo(order)) setCurrentStep(order); }}
      onHintChange={setNextStepHint}
      activeFormId={formId}
      isNextBlocked={isNextBlocked}
      nextStepHint={nextStepHint}
      isSubmitting={isSaving}
      submitLabel={{ idle: labels.submit, busy: "Зберігаємо…" }}
      onPrev={prevStep}
    >
      {isReady ? (
        <Fragment key={`${resetNonce}-${steps[currentStep - 1]?.id}`}>
          {activeStep ? activeStep.render(stepProps) : renderReview({ ...stepProps, problem: reviewProblem, onSubmit: save })}
        </Fragment>
      ) : null}
    </CreationStepLayout>
  );
}

function useReachedStep(currentStep: number, resetNonce: number): number {
  const [reached, setReached] = useState({ step: currentStep, resetNonce });
  if (reached.resetNonce !== resetNonce || currentStep > reached.step) setReached({ step: currentStep, resetNonce });
  return reached.step;
}

function useScrollToTop(currentStep: number, isReady: boolean): void {
  const [shownStep, setShownStep] = useState<number | null>(null);
  useEffect(() => {
    if (!isReady || shownStep === currentStep) return;
    setShownStep(currentStep);
    if (shownStep !== null) window.scrollTo({ top: 0 });
  }, [currentStep, isReady, shownStep]);
}
