"use client";

import type { ReactNode } from "react";
import { attributes } from "@/lib/components/characterCreator/asi-fields";
import { featTranslations, skillTranslations } from "@/lib/refs/translation";
import type { FeatPrisma } from "@/lib/types/model-types";
import type { OriginChangePers } from "@/server/db/origin-change-pers";
import { findFeatName, translate } from "./FormerOriginStep";
import type { FormerOrigin } from "./former-origin";
import type { NextOrigin } from "./next-origin";
import { StepForm } from "./StepForm";

type Props = {
  pers: OriginChangePers;
  former: FormerOrigin;
  next: NextOrigin;
  previousName: string;
  nextName: string;
  feats: readonly FeatPrisma[];
  problem: string | null;
  formId: string;
  onNextDisabledChange: (disabled: boolean) => void;
  onSubmit: () => void;
};

export function ReviewStep({ pers, former, next, previousName, nextName, feats, problem, formId, onNextDisabledChange, onSubmit }: Props) {
  const changedScores = attributes.filter(({ eng }) => pers.scores[eng] !== next.scores[eng]);
  const lostSkills = former.removedSkills.filter((skill) => !next.addedSkills.includes(skill));
  const gainedSkills = next.addedSkills.filter((skill) => !former.removedSkills.includes(skill));
  const lostFeatIds = former.removedFeatIds.filter((featId) => featId !== next.gainedFeat?.featId);

  return (
    <StepForm formId={formId} title="Перевірте заміну" problem={problem} onNextDisabledChange={onNextDisabledChange} onSubmit={onSubmit}>
      <dl className="divide-y divide-white/10">
        <ReviewRow label="Походження">{previousName} → {nextName}</ReviewRow>
        <ReviewRow label="Характеристики">
          {changedScores.length > 0 ? changedScores.map(({ eng, ukr }) => <span key={eng} className="block">{ukr} {pers.scores[eng]} → {next.scores[eng]}</span>) : "Без змін"}
        </ReviewRow>
        {lostSkills.length > 0 ? <ReviewRow label="Зникнуть навички">{joinNames(skillTranslations, lostSkills)}</ReviewRow> : null}
        {gainedSkills.length > 0 ? <ReviewRow label="Нові навички">{joinNames(skillTranslations, gainedSkills)}</ReviewRow> : null}
        {lostFeatIds.length > 0 ? <ReviewRow label="Зникнуть риси">{lostFeatIds.map((featId) => findFeatName(feats, featId)).join(", ")}</ReviewRow> : null}
        {next.gainedFeat ? <ReviewRow label="Нова риса">{translate(featTranslations, next.gainedFeat.name)}</ReviewRow> : null}
      </dl>
      {next.gainedFeat || lostFeatIds.length > 0 ? <p className="text-sm text-slate-400">Якщо риса змінює характеристики, сайт врахує це під час збереження.</p> : null}
      <p className="text-sm text-slate-400">Здібності, мови й решту сайт оновить сам. Рівень, клас і спорядження не зміняться.</p>
    </StepForm>
  );
}

function ReviewRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[12rem,1fr]">
      <dt className="text-slate-400">{label}</dt>
      <dd className="text-slate-100">{children}</dd>
    </div>
  );
}

function joinNames(names: Readonly<Record<string, string>>, keys: readonly string[]): string {
  return keys.map((key) => translate(names, key)).join(", ");
}
