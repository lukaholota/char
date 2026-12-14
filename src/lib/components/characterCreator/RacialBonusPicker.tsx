"use client";

import { useMemo } from "react";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { attributes, attributesUrkShort, showBonusAsLoss } from "@/lib/components/characterCreator/asi-fields";
import { normalizeRaceASI } from "@/lib/components/characterCreator/infoUtils";
import { Ability } from "@/lib/prisma-enums";
import type { RaceASI } from "@/lib/types/model-types";
import { findEffectiveRacialASI } from "@/rules/racial-ability-choices";

export type RacialBonusGroup = { groupName: string; value: number; choiceCount: number; unique: boolean };
export type RacialChoice = { groupIndex: number; choiceCount: number; selectedAbilities: Ability[] };

type Props = {
  race: { ASI: unknown };
  raceVariant?: { overridesRaceASI: unknown } | null;
  subrace?: { additionalASI: unknown; replacesASI: boolean } | null;
  isDefaultASI: boolean;
  groups: readonly RacialBonusGroup[];
  choices: readonly RacialChoice[];
  scoresToLower?: Readonly<Record<string, number>>;
  onChange: (choices: RacialChoice[]) => void;
};

export function RacialBonusPicker({ race, raceVariant, subrace, isDefaultASI, groups, choices, scoresToLower, onChange }: Props) {
  const raceAsi = useMemo(() => normalizeRaceASI(findEffectiveRacialASI({
    raceASI: race.ASI,
    variantASI: raceVariant?.overridesRaceASI,
    subraceASI: subrace?.additionalASI,
    subraceReplacesASI: Boolean(subrace?.replacesASI),
  })) as RaceASI, [race, raceVariant, subrace]);
  const fixedBonuses = useMemo(() => ({ ...raceAsi.basic?.simple, ...listSubraceBonuses(subrace) }), [raceAsi, subrace]);

  const isPicked = (groupIndex: number, ability: Ability) => choices.some((choice) => choice.groupIndex === groupIndex && choice.selectedAbilities.includes(ability));
  const describeLoweredScore = (ability: Ability, groupIndex: number, loss: number) => {
    const lostInEarlierGroups = groups.reduce((total, group, index) => (index < groupIndex && isPicked(index, ability) ? total + group.value : total), 0);
    const score = Number(scoresToLower?.[ability]) - lostInEarlierGroups;
    return loss === 0 ? String(score) : `${score} → ${score - loss}`;
  };

  const isTakenByUniqueRule = (groupIndex: number, ability: Ability) => {
    if (isDefaultASI) {
      const flexibleGroups = raceAsi.basic?.flexible?.groups ?? [];
      return Boolean(raceAsi.basic?.simple) && flexibleGroups.length > 0 && flexibleGroups.every((group) => group.unique) && ability in fixedBonuses;
    }
    return groups.length > 1 && groups.every((group) => group.unique)
      && choices.some((choice) => choice.groupIndex !== groupIndex && choice.selectedAbilities.includes(ability));
  };

  return (
    <>
      {groups.length === 0 && <p className="text-sm text-slate-400">Для цієї раси немає гнучких бонусів.</p>}
      {groups.map((group, groupIndex) => {
        const selected = choices.find((choice) => choice.groupIndex === groupIndex)?.selectedAbilities ?? [];
        const groupName = scoresToLower ? showBonusAsLoss(group.groupName) : group.groupName;
        return (
          <div key={groupIndex} role="group" aria-label={groupName} className="glass-panel border-gradient-rpg rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-white">{groupName}</p>
                <p className="text-xs text-slate-400">Оберіть {group.choiceCount}</p>
              </div>
              <Badge variant="secondary" className="bg-white/5 text-white">{formatBonus(scoresToLower ? -group.value : group.value)}</Badge>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {attributesUrkShort.map(({ eng, ukr }) => {
                const isSelected = selected.includes(eng);
                const isDisabled = (!isSelected && selected.length >= group.choiceCount) || isTakenByUniqueRule(groupIndex, eng);
                return (
                  <Button
                    key={eng}
                    type="button"
                    variant={isSelected ? "secondary" : "outline"}
                    aria-pressed={isSelected}
                    className={`justify-between border-white/15 bg-white/5 text-slate-200 hover:bg-white/7 hover:text-white ${isSelected ? "border-gradient-rpg border-gradient-rpg-active glass-active text-slate-100" : ""} ${isDisabled ? "opacity-60" : ""}`}
                    disabled={isDisabled}
                    onClick={() => onChange(toggleRacialChoice(choices, { groupIndex, choiceCount: group.choiceCount, ability: eng }))}
                  >
                    <span className="text-sm">{ukr}{scoresToLower && <span className={`ml-2 tabular-nums ${isSelected ? "text-slate-100" : "text-slate-400"}`}>{describeLoweredScore(eng, groupIndex, isSelected ? group.value : 0)}</span>}</span>
                    {isSelected && <Check className="h-4 w-4" />}
                  </Button>
                );
              })}
            </div>
          </div>
        );
      })}
      {isDefaultASI && Object.keys(fixedBonuses).length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {Object.entries(fixedBonuses).map(([ability, value]) => (
            <div key={ability} className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-4 py-3">
              <span className="font-semibold text-white">{attributes.find(({ eng }) => eng === ability)?.ukr}{scoresToLower && <span className="ml-2 font-normal tabular-nums text-slate-300">{describeLoweredScore(ability as Ability, groups.length, Number(value))}</span>}</span>
              <Badge variant="outline" className="border-white/15 bg-white/5 text-slate-100">{formatBonus(scoresToLower ? -Number(value) : Number(value))}</Badge>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function RacialBonusModeSwitch({ isDefaultASI, onChange, id = "isDefaultASI", hint = "Вимкніть, щоб перейти на правила Таші з вільним розподілом." }: { isDefaultASI: boolean; onChange: (isDefaultASI: boolean) => void; id?: string; hint?: string }) {
  return (
    <div className="glass-panel border-gradient-rpg space-y-3 rounded-2xl p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-white">Базові расові бонуси</p>
          <p className="text-xs text-slate-400">{hint}</p>
        </div>
        <div className="flex items-center gap-3">
          <Switch id={id} checked={isDefaultASI} onCheckedChange={onChange} />
          <Label htmlFor={id} className="text-slate-200">Базові</Label>
        </div>
      </div>
    </div>
  );
}

function formatBonus(value: number): string {
  return value > 0 ? `+${value}` : `−${Math.abs(value)}`;
}

function toggleRacialChoice(choices: readonly RacialChoice[], { groupIndex, choiceCount, ability }: { groupIndex: number; choiceCount: number; ability: Ability }): RacialChoice[] {
  const current = choices.find((choice) => choice.groupIndex === groupIndex);
  if (!current) return [...choices, { groupIndex, choiceCount, selectedAbilities: [ability] }];
  const selectedAbilities = current.selectedAbilities.includes(ability)
    ? current.selectedAbilities.filter((selected) => selected !== ability)
    : [...current.selectedAbilities, ability];
  if (selectedAbilities.length > choiceCount) return [...choices];
  return choices.map((choice) => (choice === current ? { ...choice, choiceCount, selectedAbilities } : choice));
}

function listSubraceBonuses(subrace: Props["subrace"]): Record<string, number> {
  if (!subrace || subrace.replacesASI || !subrace.additionalASI || typeof subrace.additionalASI !== "object") return {};
  return Object.fromEntries(Object.entries(subrace.additionalASI)
    .map(([ability, value]) => [ability, Number(value)] as const)
    .filter(([ability, value]) => ability in Ability && Number.isFinite(value) && value !== 0));
}
