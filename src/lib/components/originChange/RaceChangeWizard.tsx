"use client";

import { changeRaceOfPers } from "@/lib/actions/race-actions";
import { CreationFeatSpellsForm } from "@/lib/components/characterCreator/CreationFeatSpellsForm";
import { CreationRaceSpellsForm } from "@/lib/components/characterCreator/CreationRaceSpellsForm";
import FeatChoiceOptionsForm from "@/lib/components/characterCreator/FeatChoiceOptionsForm";
import FeatsForm from "@/lib/components/characterCreator/FeatsForm";
import RaceChoiceOptionsForm from "@/lib/components/characterCreator/RaceChoiceOptionsForm";
import { RaceSubraceVariantForm } from "@/lib/components/characterCreator/RaceSubraceVariantForm";
import { RacesForm } from "@/lib/components/characterCreator/RacesForm";
import { SkillsForm } from "@/lib/components/characterCreator/SkillsForm";
import { useCreationRaceSpellStep } from "@/lib/components/characterCreator/use-creation-race-spell-step";
import type { CreationStepRuleExcerpts } from "@/lib/content/creation-step-rule-excerpts";
import { raceTranslations, subraceTranslations, variantTranslations } from "@/lib/refs/translation";
import { usePersFormStore } from "@/lib/stores/persFormStore";
import type { FeatPrisma } from "@/lib/types/model-types";
import { findRacialBonusProblem, findRaceSelectionProblem, listOpenRaceOptions } from "@/rules/race-change";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import { hasFormerGrants, readFormerRace, type RaceOriginOf, type RaceWithTraits } from "./former-origin";
import { FormerOriginStep, translate } from "./FormerOriginStep";
import { NewRacialBonusStep } from "./NewBonusStep";
import { buildRaceChange, readNextRace } from "./next-origin";
import { findOriginChangeLabels } from "./origin-change-labels";
import { OriginChangeWizard, type OriginChangeStep } from "./OriginChangeWizard";
import { ReviewStep } from "./ReviewStep";
import { listExpertises, listOfferedFeats } from "./offered-feats";

type Props = { pers: OriginChangePers; races: RaceWithTraits[]; feats: FeatPrisma[]; ruleExcerpts?: CreationStepRuleExcerpts };

const NO_BACKGROUND = { skillProficiencies: [] };

export function RaceChangeWizard({ pers, races, feats, ruleExcerpts }: Props) {
  const formData = usePersFormStore((state) => state.formData);
  const draft = usePersFormStore((state) => state.formerOriginDraft);
  const labels = findOriginChangeLabels("race", pers.ruleset);
  const former = readFormerRace(pers, races, feats, draft);
  const race = races.find((candidate) => candidate.raceId === formData.raceId);
  const next = race ? readNextRace(pers, race, feats, former, formData) : null;
  const hasRaceSpells = useCreationRaceSpellStep(race, next?.origin.subrace ?? undefined);

  return (
    <OriginChangeWizard
      kind="race"
      pers={pers}
      currentName={former.race ? describeRace(former.race) : "раса поза каталогом"}
      ruleExcerpts={ruleExcerpts}
      steps={[
        { id: "race", name: labels.step, isComplete: next !== null, render: (props) => <RacesForm races={races} {...props} /> },
        ...(race && next ? listRaceSteps(race, next) : []),
      ]}
      renderReview={(props) =>
        next ? <ReviewStep pers={pers} former={former} next={next} feats={feats} previousName={former.race ? describeRace(former.race) : "—"} nextName={describeRace(next.origin)} {...props} /> : null
      }
      onSave={async () => (next ? changeRaceOfPers(pers.persId, buildRaceChange(next, former, formData)) : { success: false, error: "Оберіть нову расу" })}
    />
  );

  function listRaceSteps(nextRace: RaceWithTraits, change: NonNullable<typeof next>): OriginChangeStep[] {
    const { origin, gainedFeat } = change;
    const offeredFeats = listOfferedFeats(feats, change.keptFeatIds);
    const is2014 = pers.ruleset === "RULES_2014";
    const selection = { subraceId: origin.subrace?.subraceId ?? null, raceVariantId: origin.variant?.raceVariantId ?? null, optionIds: origin.options.map((option) => option.optionId) };
    const branchProps = { race: nextRace, subrace: origin.subrace ?? undefined, raceVariant: origin.variant };
    const featChoiceProps = {
      selectedFeat: gainedFeat,
      baseAbilityScores: change.scores,
      extraExistingSkills: [...change.keptSkills, ...change.addedSkills],
      extraExistingChoiceOptionIds: pers.choiceOptionIds,
      extraExistingExpertises: listExpertises(pers),
    };
    const knownSpellIds = pers.spells.filter((spell) => spell.origin !== "RACE").map((spell) => spell.spellId);
    const hasFeatOptions = (gainedFeat?.featChoiceOptions.length ?? 0) > 0;

    return [
      {
        id: "raceDetails",
        name: findRaceDetailsName(nextRace),
        isShown: nextRace.subraces.length + nextRace.raceVariants.length > 0,
        isComplete: nextRace.subraces.length === 0 || origin.subrace !== null || origin.variant !== null,
        render: (props) => <RaceSubraceVariantForm race={nextRace} {...props} />,
      },
      {
        id: "raceChoices",
        name: is2014 ? "Опції раси" : "Опції виду",
        isShown: listOpenRaceOptions(nextRace, selection).length > 0,
        isComplete: findRaceSelectionProblem(nextRace, selection) === null,
        render: (props) => <RaceChoiceOptionsForm race={nextRace} subraceId={selection.subraceId} {...props} />,
      },
      { id: "former", name: labels.former, isShown: hasFormerGrants(former, pers.ruleset), isComplete: former.bonusProblem === null, render: (props) => <FormerOriginStep pers={pers} former={former} feats={feats} title={labels.former} {...props} /> },
      { id: "asi", name: "Характеристики", isShown: is2014, isComplete: findRacialBonusProblem(origin, change.racialBonus) === null, render: (props) => <NewRacialBonusStep next={change} {...props} /> },
      {
        id: "skills",
        name: "Навички",
        isShown: change.skillCount > 0,
        render: (props) => (
          <SkillsForm race={nextRace} raceVariant={origin.variant} selectedClass={{ ruleset: pers.ruleset, skillProficiencies: [], subclasses: [] }} background={NO_BACKGROUND} extraExistingSkills={change.keptSkills} extraExistingExpertises={listExpertises(pers)} {...props} />
        ),
      },
      {
        id: "feat",
        name: "Риса",
        isShown: change.hasFeatStep,
        isComplete: offeredFeats.some((feat) => feat.featId === formData.featId),
        render: (props) => (
          <FeatsForm feats={offeredFeats} {...branchProps} prereqContext={{ level: pers.level, stats: change.scores, hasSpellcasting: pers.hasSpellcasting, race: nextRace.name, subrace: origin.subrace?.name }} {...props} />
        ),
      },
      { id: "featChoices", name: "Опції риси", isShown: change.hasFeatStep && hasFeatOptions, render: (props) => <FeatChoiceOptionsForm mode="race" {...featChoiceProps} {...props} /> },
      { id: "speciesFeatChoices", name: "Опції риси виду", isShown: change.speciesFeat !== null && hasFeatOptions, render: (props) => <FeatChoiceOptionsForm mode="species" {...featChoiceProps} {...props} /> },
      {
        id: "featSpells",
        name: "Заклинання риси",
        isShown: change.spellFeats.length > 0,
        render: (props) => <CreationFeatSpellsForm feats={change.spellFeats} knownSpellIds={knownSpellIds} {...props} />,
      },
      {
        id: "raceSpells",
        name: "Заклинання раси",
        isShown: hasRaceSpells,
        render: (props) => <CreationRaceSpellsForm knownSpellIds={knownSpellIds} {...props} />,
      },
    ];
  }
}

function findRaceDetailsName(race: RaceWithTraits): string {
  if (race.subraces.length === 0) return "Варіант раси";
  return race.raceVariants.length > 0 ? "Підраса чи Варіант" : "Підраса";
}

function describeRace({ race, subrace, variant }: RaceOriginOf): string {
  const branch = variant ? translate(variantTranslations, variant.name) : subrace ? translate(subraceTranslations, subrace.name) : null;
  const raceName = translate(raceTranslations, race.name);
  return branch ? `${raceName} (${branch})` : raceName;
}
