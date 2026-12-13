"use client";

import { BackgroundAsiForm } from "@/lib/components/characterCreator/BackgroundAsiForm";
import { useBackgroundAsi } from "@/lib/components/characterCreator/useBackgroundAsi";
import type { BackgroundI } from "@/lib/types/model-types";
import { changeScoresByBackground } from "@/rules/background-change";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import type { FormerOrigin } from "./former-origin";
import { StepForm } from "./StepForm";

type Props = { pers: OriginChangePers; former: FormerOrigin; background: BackgroundI; formId: string; onNextDisabledChange: (disabled: boolean) => void };

export function NewBackgroundBonusStep({ pers, former, background, formId, onNextDisabledChange }: Props) {
  const { step, draft, setDraft, complete } = useBackgroundAsi(pers.ruleset, background.abilityOptions);
  if (!step) return null;

  return (
    <StepForm formId={formId} title="Характеристики" problem={complete ? null : "Розподіліть бонуси нової передісторії."} onNextDisabledChange={onNextDisabledChange}>
      <BackgroundAsiForm step={step} background={background} draft={draft} scoresBefore={changeScoresByBackground(pers.scores, { previous: former.backgroundAsi, next: null })} onChange={setDraft} />
    </StepForm>
  );
}
