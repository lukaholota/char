"use client";

import { changeBackgroundOfPers } from "@/lib/actions/background-actions";
import BackgroundFeatsForm from "@/lib/components/characterCreator/BackgroundFeatsForm";
import { BackgroundsForm } from "@/lib/components/characterCreator/BackgroundsForm";
import { CreationFeatSpellsForm } from "@/lib/components/characterCreator/CreationFeatSpellsForm";
import FeatChoiceOptionsForm from "@/lib/components/characterCreator/FeatChoiceOptionsForm";
import { SkillsForm } from "@/lib/components/characterCreator/SkillsForm";
import type { CreationStepRuleExcerpts } from "@/lib/content/creation-step-rule-excerpts";
import { backgroundTranslations } from "@/lib/refs/translation";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import type { BackgroundI, FeatPrisma } from "@/lib/types/model-types";
import { findBackgroundAsiStep } from "@/rules/background-asi";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import { readFormerBackground } from "./former-origin";
import { FormerOriginStep, translate } from "./FormerOriginStep";
import { NewBackgroundBonusStep } from "./NewBackgroundBonusStep";
import { buildBackgroundChange, readNextBackground, type NextBackground } from "./next-origin";
import { listExpertises, listOfferedFeats } from "./offered-feats";
import { findOriginChangeLabels } from "./origin-change-labels";
import { OriginChangeWizard, type OriginChangeStep } from "./OriginChangeWizard";
import { ReviewStep } from "./ReviewStep";

type Props = { pers: OriginChangePers; backgrounds: BackgroundI[]; feats: FeatPrisma[]; ruleExcerpts?: CreationStepRuleExcerpts };

const NO_RACE = { skillProficiencies: [], subraces: [], raceChoiceOptions: [] };

export function BackgroundChangeWizard({ pers, backgrounds, feats, ruleExcerpts }: Props) {
  const formData = usePersFormStore((state) => state.formData);
  const draft = usePersFormStore((state) => state.formerOriginDraft);
  const labels = findOriginChangeLabels("background", pers.ruleset);
  const background = backgrounds.find((candidate) => candidate.backgroundId === formData.backgroundId);
  const former = readFormerBackground(pers, backgrounds, feats, background, draft);
  const next = background ? readNextBackground(pers, background, feats, former, formData) : null;
  const currentName = former.background ? translate(backgroundTranslations, former.background.name) : "передісторія поза каталогом";

  return (
    <OriginChangeWizard
      kind="background"
      pers={pers}
      currentName={currentName}
      ruleExcerpts={ruleExcerpts}
      steps={[
        { id: "background", name: labels.step, isComplete: next !== null, render: (props) => <BackgroundsForm backgrounds={backgrounds} feats={feats} className={pers.className} {...props} /> },
        ...(next ? listBackgroundSteps(next) : []),
      ]}
      renderReview={(props) =>
        next ? <ReviewStep pers={pers} former={former} next={next} feats={feats} previousName={currentName} nextName={translate(backgroundTranslations, next.background.name)} {...props} /> : null
      }
      onSave={async () => (next ? changeBackgroundOfPers(pers.persId, buildBackgroundChange(pers, next, former, formData)) : { success: false, error: "Оберіть нову передісторію" })}
    />
  );

  function listBackgroundSteps(change: NextBackground): OriginChangeStep[] {
    const { background: nextBackground, gainedFeat } = change;
    const offeredFeats = listOfferedFeats(nextBackground.gainsFeats ?? [], change.keptFeatIds);
    const removedFeatSpells = former.removedFeatIds.length > 0;

    return [
      { id: "former", name: labels.former, isComplete: former.bonusProblem === null, render: (props) => <FormerOriginStep pers={pers} former={former} feats={feats} title={labels.former} {...props} /> },
      {
        id: "asi",
        name: "Характеристики",
        isShown: findBackgroundAsiStep(pers.ruleset, nextBackground.abilityOptions) !== null,
        isComplete: Boolean(formData.backgroundAsiChoice),
        render: (props) => <NewBackgroundBonusStep pers={pers} former={former} background={nextBackground} {...props} />,
      },
      {
        id: "skills",
        name: "Навички",
        isShown: change.skillCount > 0,
        render: (props) => (
          <SkillsForm race={NO_RACE} selectedClass={{ ruleset: pers.ruleset, skillProficiencies: [], subclasses: [] }} background={nextBackground} extraExistingSkills={change.keptSkills} extraExistingExpertises={listExpertises(pers)} {...props} />
        ),
      },
      {
        id: "backgroundFeat",
        name: "Риса походження",
        isShown: change.hasFeatStep,
        isComplete: gainedFeat !== null,
        render: (props) => (
          <BackgroundFeatsForm feats={offeredFeats} race={undefined} subrace={undefined} raceVariant={undefined} prereqContext={{ level: pers.level, stats: change.scores, hasSpellcasting: pers.hasSpellcasting }} {...props} />
        ),
      },
      {
        id: "backgroundFeatChoices",
        name: "Опції риси походження",
        isShown: (gainedFeat?.featChoiceOptions.length ?? 0) > 0,
        render: (props) => (
          <FeatChoiceOptionsForm mode="background" selectedFeat={gainedFeat} baseAbilityScores={change.scores} extraExistingSkills={[...change.keptSkills, ...change.addedSkills]} extraExistingChoiceOptionIds={pers.choiceOptionIds} extraExistingExpertises={listExpertises(pers)} {...props} />
        ),
      },
      {
        id: "featSpells",
        name: "Заклинання риси",
        isShown: change.spellFeats.length > 0,
        render: (props) => <CreationFeatSpellsForm feats={change.spellFeats} knownSpellIds={pers.spells.filter((spell) => !removedFeatSpells || spell.origin !== "FEAT").map((spell) => spell.spellId)} {...props} />,
      },
    ];
  }
}
