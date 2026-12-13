"use client";

import { BackgroundAsiForm } from "@/lib/components/characterCreator/BackgroundAsiForm";
import { RacialBonusModeSwitch, RacialBonusPicker } from "@/lib/components/characterCreator/RacialBonusPicker";
import { featTranslations, skillTranslations } from "@/lib/refs/translation";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import type { FeatPrisma } from "@/lib/types/model-types";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import { listRacialBonusGroupsOf, type FormerOrigin } from "./former-origin";
import { StepForm } from "./StepForm";
import { ToggleList } from "./ToggleList";

type Props = { pers: OriginChangePers; former: FormerOrigin; feats: readonly FeatPrisma[]; title: string; formId: string; onNextDisabledChange: (disabled: boolean) => void };

export function FormerOriginStep({ pers, former, feats, title, formId, onNextDisabledChange }: Props) {
  const updateFormerOriginDraft = usePersFormStore((state) => state.updateFormerOriginDraft);
  const backgroundAsiDraft = usePersFormStore((state) => state.formerOriginDraft?.backgroundAsi ?? null);
  const { race, racialBonus, background, backgroundAsiStep } = former;

  return (
    <StepForm formId={formId} title={title} problem={former.bonusProblem} onNextDisabledChange={onNextDisabledChange}>
      <p className="text-center text-slate-300">Це зникне з персонажа. Перевірте, чи сайт нічого не переплутав.</p>
      {race && pers.ruleset === "RULES_2014" ? (
        <section className="space-y-4" aria-label="Старі бонуси характеристик">
          <RacialBonusModeSwitch id="formerIsDefaultASI" isDefaultASI={racialBonus.isDefaultASI} onChange={(isDefaultASI) => updateFormerOriginDraft({ isDefaultASI, racialChoices: [] })} />
          <RacialBonusPicker
            race={race.race}
            raceVariant={race.variant}
            subrace={race.subrace}
            isDefaultASI={racialBonus.isDefaultASI}
            groups={listRacialBonusGroupsOf(race, racialBonus.isDefaultASI)}
            choices={racialBonus.choices}
            onChange={(racialChoices) => updateFormerOriginDraft({ racialChoices })}
          />
        </section>
      ) : null}
      {background && backgroundAsiStep ? (
        <BackgroundAsiForm step={backgroundAsiStep} background={background} draft={backgroundAsiDraft} scoresBefore={pers.scores} isRemoval onChange={(backgroundAsi) => updateFormerOriginDraft({ backgroundAsi })} />
      ) : null}
      {former.ownedSkills.length > 0 ? (
        <ToggleList
          label="Навички, які зникнуть"
          note={former.chosenSkillCount > 0 ? `Навичок на вибір було ${former.chosenSkillCount} — позначте, які ви тоді взяли.` : "Решта навичок лишиться."}
          options={former.ownedSkills.map((skill) => ({ id: skill, name: translate(skillTranslations, skill) }))}
          selectedIds={former.removedSkills}
          onChange={(removedSkills) => updateFormerOriginDraft({ removedSkills })}
        />
      ) : null}
      {former.removableFeatIds.length > 0 ? (
        <ToggleList
          label="Риси, які зникнуть"
          note={former.hasChosenFeat ? "Стара раса давала одну рису на вибір — позначте її." : "Решта рис лишиться."}
          options={former.removableFeatIds.map((featId) => ({ id: String(featId), name: findFeatName(feats, featId) }))}
          selectedIds={former.removedFeatIds.map(String)}
          onChange={(featIds) => updateFormerOriginDraft({ removedFeatIds: featIds.map(Number) })}
        />
      ) : null}
    </StepForm>
  );
}

export function findFeatName(feats: readonly FeatPrisma[], featId: number): string {
  const feat = feats.find((candidate) => candidate.featId === featId);
  return feat ? translate(featTranslations, feat.name) : "Риса поза каталогом";
}

export function translate(names: Readonly<Record<string, string>>, key: string): string {
  return names[key] ?? key;
}
