"use client";

import { useEffect, type FormEvent, type ReactNode } from "react";
import { useNextStepHint } from "@/lib/components/wizard/next-step-hint";
import { usePersFormStore } from "@/lib/stores/persFormStore";

type Props = { formId: string; title: string; problem: string | null; onNextDisabledChange: (disabled: boolean) => void; onSubmit?: () => void; children: ReactNode };

export function StepForm({ formId, title, problem, onNextDisabledChange, onSubmit, children }: Props) {
  const nextStep = usePersFormStore((state) => state.nextStep);
  useNextStepHint(problem);
  useEffect(() => onNextDisabledChange(problem !== null), [problem, onNextDisabledChange]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!problem) (onSubmit ?? nextStep)();
  };

  return (
    <form id={formId} onSubmit={submit} className="w-full space-y-5">
      <h2 className="text-center font-rpg-display text-3xl font-semibold uppercase tracking-widest text-slate-200 sm:text-4xl">{title}</h2>
      {children}
    </form>
  );
}
