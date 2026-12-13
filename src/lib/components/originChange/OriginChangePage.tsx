import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ModeLink } from "@/components/no-ai/ModeLink";
import { NetworkRequiredNotice } from "@/components/ui/NetworkRequiredNotice";
import { PersEditionPin } from "@/components/ui/PersEditionPin";
import { findPersEditProblem } from "@/lib/actions/pers-edit-access";
import { findCharacterCreationOptions } from "@/lib/content/creator-content";
import { collectCreationStepRuleExcerpts } from "@/lib/content/creation-step-rule-excerpts";
import type { OriginKind } from "@/lib/stores/formerOriginDraft";
import type { BackgroundI, FeatPrisma } from "@/lib/types/model-types";
import { findOriginChangePers } from "@/server/db/origin-change-pers";
import { BackgroundChangeWizard } from "./BackgroundChangeWizard";
import type { RaceWithTraits } from "./former-origin";
import { findOriginChangeLabels } from "./origin-change-labels";
import { RaceChangeWizard } from "./RaceChangeWizard";

type Props = { kind: OriginKind; params: Promise<{ id: string }> };

export async function OriginChangePage({ kind, params }: Props) {
  const persId = parseInt((await params).id);
  if (isNaN(persId)) notFound();

  return (
    <>
      <NetworkRequiredNotice action={findOriginChangeLabels(kind, "RULES_2014").title} />
      <Suspense fallback={<OriginChangeFallback />}>
        <OriginChangeData kind={kind} persId={persId} />
      </Suspense>
    </>
  );
}

async function OriginChangeData({ kind, persId }: { kind: OriginKind; persId: number }) {
  const accessProblem = await findPersEditProblem(persId);
  const pers = accessProblem ? null : await findOriginChangePers(persId);
  if (!pers) return <AccessProblem persId={persId} problem={accessProblem ?? "Персонажа не знайдено"} />;

  const content = findCharacterCreationOptions(pers.ruleset);
  const feats = content.feats as unknown as FeatPrisma[];
  const ruleExcerpts = collectCreationStepRuleExcerpts();
  return (
    <>
      <PersEditionPin ruleset={pers.ruleset} />
      {kind === "race" ? (
        <RaceChangeWizard pers={pers} races={content.races as unknown as RaceWithTraits[]} feats={feats} ruleExcerpts={ruleExcerpts} />
      ) : (
        <BackgroundChangeWizard pers={pers} backgrounds={content.backgrounds as unknown as BackgroundI[]} feats={feats} ruleExcerpts={ruleExcerpts} />
      )}
    </>
  );
}

function AccessProblem({ persId, problem }: { persId: number; problem: string }): ReactNode {
  return (
    <section className="mx-auto max-w-xl space-y-4 px-4 py-8">
      <h1 className="text-xl font-semibold text-slate-100">Не вдалося відкрити заміну</h1>
      <p className="text-slate-300">{problem}. Увійдіть в акаунт власника персонажа й спробуйте ще раз.</p>
      <ModeLink href={`/char/${persId}`} className="inline-flex min-h-10 items-center rounded-md text-arcane-300 underline focus-visible:outline focus-visible:outline-2">Повернутися до персонажа</ModeLink>
    </section>
  );
}

function OriginChangeFallback() {
  return (
    <div className="container mx-auto max-w-6xl space-y-4 px-4 py-8">
      <div className="h-28 rounded-2xl border border-white/10 bg-white/5" />
      <div className="h-[60vh] rounded-xl border border-white/10 bg-white/5" />
    </div>
  );
}
