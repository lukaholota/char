"use client";

import { RacialBonusModeSwitch, RacialBonusPicker, type RacialChoice } from "@/lib/components/characterCreator/RacialBonusPicker";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import { findRacialBonusProblem } from "@/rules/race-change";
import { listRacialBonusGroupsOf } from "./former-origin";
import type { NextRace } from "./next-origin";
import { StepForm } from "./StepForm";

export function NewRacialBonusStep({ next, formId, onNextDisabledChange }: { next: NextRace; formId: string; onNextDisabledChange: (disabled: boolean) => void }) {
  const updateFormData = usePersFormStore((state) => state.updateFormData);
  const { origin, racialBonus } = next;
  const changeChoices = (choices: RacialChoice[]) =>
    updateFormData({ racialBonusChoiceSchema: racialBonus.isDefaultASI ? { basicChoices: choices, tashaChoices: [] } : { basicChoices: [], tashaChoices: choices } });

  return (
    <StepForm formId={formId} title="Характеристики" problem={findRacialBonusProblem(origin, racialBonus)} onNextDisabledChange={onNextDisabledChange}>
      <p className="text-center text-slate-300">Бонуси нової раси. Старі сайт зніме сам.</p>
      <RacialBonusModeSwitch isDefaultASI={racialBonus.isDefaultASI} onChange={(isDefaultASI) => updateFormData({ isDefaultASI, racialBonusChoiceSchema: { basicChoices: [], tashaChoices: [] } })} />
      <RacialBonusPicker
        race={origin.race}
        raceVariant={origin.variant}
        subrace={origin.subrace}
        isDefaultASI={racialBonus.isDefaultASI}
        groups={listRacialBonusGroupsOf(origin, racialBonus.isDefaultASI)}
        choices={racialBonus.choices}
        onChange={changeChoices}
      />
    </StepForm>
  );
}
