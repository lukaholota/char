import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomebrewCreatureForm } from "@/components/homebrew/HomebrewCreatureForm";
import { HomebrewItemForm } from "@/components/homebrew/HomebrewItemForm";
import { HomebrewPageShell } from "@/components/homebrew/HomebrewPageShell";
import { HomebrewSpellForm } from "@/components/homebrew/HomebrewSpellForm";
import { readCreatureFormValues, readItemFormValues, readSpellFormValues } from "@/lib/logic/homebrew-form-values";
import { loadHomebrewEditValues } from "@/lib/actions/homebrew-actions";
import { parseHomebrewEntryId } from "@/lib/logic/homebrew-catalog";
import { listHomebrewItemBases } from "@/server/db/homebrew-item-bases";
import { listHomebrewSourceNames } from "@/server/db/homebrew-source-names";

export const metadata: Metadata = { title: "Редагування хоумбрю — ДнД українською", robots: { index: false } };

export default async function EditHomebrewPage({ params }: { params: Promise<{ entryId: string }> }) {
  const entryId = parseHomebrewEntryId((await params).entryId);
  if (!entryId) notFound();
  const basesPromise = listHomebrewItemBases();
  basesPromise.catch(() => undefined);
  const [edit, sourceNames] = await Promise.all([loadHomebrewEditValues(entryId), listHomebrewSourceNames()]);
  if (!edit) notFound();

  return (
    <HomebrewPageShell title={`Редагування: ${String(edit.values.name)}`} backHref={`/homebrew/${edit.entryId}`} backLabel="Назад">
      {edit.kind === "SPELL" ? (
        <HomebrewSpellForm entryId={edit.entryId} initialValues={readSpellFormValues(edit.values)} sourceNames={sourceNames} />
      ) : edit.kind === "ITEM" ? (
        <HomebrewItemForm entryId={edit.entryId} initialValues={readItemFormValues(edit.values)} initialImageUrl={edit.imageUrl} bases={await basesPromise} sourceNames={sourceNames} />
      ) : (
        <HomebrewCreatureForm entryId={edit.entryId} initialValues={readCreatureFormValues(edit.values)} initialImageUrl={edit.imageUrl} sourceNames={sourceNames} />
      )}
    </HomebrewPageShell>
  );
}
