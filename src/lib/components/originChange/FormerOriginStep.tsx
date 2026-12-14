"use client";

import { BackgroundAsiForm } from "@/lib/components/characterCreator/BackgroundAsiForm";
import { RacialBonusModeSwitch, RacialBonusPicker, type RacialBonusGroup } from "@/lib/components/characterCreator/RacialBonusPicker";
import { featTranslations, skillTranslations } from "@/lib/refs/translation";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import type { FeatPrisma } from "@/lib/types/model-types";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import { hasRacialBonusModes, listRacialBonusGroupsOf, type FormerOrigin } from "./former-origin";
import { StepForm } from "./StepForm";
import { ToggleList } from "./ToggleList";

type Props = { pers: OriginChangePers; former: FormerOrigin; feats: readonly FeatPrisma[]; title: string; formId: string; onNextDisabledChange: (disabled: boolean) => void };

export function FormerOriginStep({ pers, former, feats, title, formId, onNextDisabledChange }: Props) {
  const updateFormerOriginDraft = usePersFormStore((state) => state.updateFormerOriginDraft);
  const { race, racialBonus, background, backgroundAsiStep, isBonusRecorded } = former;
  const racialBonusGroups = race && pers.ruleset === "RULES_2014" ? listRacialBonusGroupsOf(race, racialBonus.isDefaultASI) : null;

  return (
    <StepForm formId={formId} title={title} problem={former.bonusProblem} onNextDisabledChange={onNextDisabledChange}>
      <p className="text-center text-slate-300">Позначене тут зникне з персонажа.</p>
      {race && racialBonusGroups ? (
        <section className="space-y-4" aria-label="Старі бонуси характеристик">
          {hasRacialBonusModes(race) ? (
            <RacialBonusModeSwitch
              id="formerIsDefaultASI"
              isDefaultASI={racialBonus.isDefaultASI}
              hint="Вимкніть, якщо під час створення ви розподілили їх вільно, за правилами Таші."
              onChange={(isDefaultASI) => updateFormerOriginDraft({ isDefaultASI, racialChoices: [] })}
            />
          ) : null}
          {racialBonusGroups.length > 0 ? <p className="text-sm text-slate-300">{isBonusRecorded ? "Сайт записав, які характеристики підняла стара раса, і зніме саме ці бонуси." : describeBonusQuestion(racialBonusGroups)}</p> : null}
          <RacialBonusPicker
            race={race.race}
            raceVariant={race.variant}
            subrace={race.subrace}
            isDefaultASI={racialBonus.isDefaultASI}
            groups={racialBonusGroups}
            choices={racialBonus.choices}
            scoresToLower={pers.scores}
            onChange={(racialChoices) => updateFormerOriginDraft({ racialChoices })}
          />
        </section>
      ) : null}
      {background && backgroundAsiStep ? (
        <BackgroundAsiForm step={backgroundAsiStep} background={background} draft={former.backgroundAsiDraft} scoresBefore={pers.scores} isRemoval isRecorded={isBonusRecorded} onChange={(backgroundAsi) => updateFormerOriginDraft({ backgroundAsi })} />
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

function describeBonusQuestion(groups: readonly RacialBonusGroup[]): string {
  const question = "Сайт не записав, які характеристики підняла стара раса. Позначте їх, і він зніме саме ці бонуси.";
  const canRaiseSameAbilityTwice = groups.length > 1 && groups.every((group) => group.value === 1 && !group.unique);
  return canRaiseSameAbilityTwice ? `${question} Якщо одна отримала +2, позначте її в обох блоках.` : question;
}

export function findFeatName(feats: readonly FeatPrisma[], featId: number): string {
  const feat = feats.find((candidate) => candidate.featId === featId);
  return feat ? translate(featTranslations, feat.name) : "Риса поза каталогом";
}

export function translate(names: Readonly<Record<string, string>>, key: string): string {
  return names[key] ?? key;
}
