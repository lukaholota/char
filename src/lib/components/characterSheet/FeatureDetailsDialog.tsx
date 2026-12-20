"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, Pencil, Repeat, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormattedDescription } from "@/components/ui/FormattedDescription";
import { LazyRichTextEditor } from "@/components/ui/rich-text/LazyRichTextEditor";
import type { CharacterFeatureItem } from "@/lib/actions/pers";
import { saveFeatureDescription, saveFeatureName } from "@/lib/actions/feature-descriptions";
import { buildEditableDescription } from "@/lib/logic/feature-descriptions";
import { Input } from "@/components/ui/input";
import { MAX_CUSTOM_FEATURE_NAME, canRemoveFromSheet } from "@/rules/sheet-feature-overrides";
import { RemoveFromSheetButton } from "@/lib/components/characterSheet/RemovedFeatures";
import { SubclassOptionRechoiceDialog } from "@/lib/components/characterSheet/SubclassOptionRechoiceDialog";
import { MetamagicChoiceDialog } from "@/lib/components/characterSheet/MetamagicChoiceDialog";
import { buildSpellLinkForSpell, openSpellLink } from "@/lib/spell-link";
import type { FeatureSpellRow } from "@/lib/logic/free-feat-spell-casts";
import { capturePostHogEvent } from "@/lib/monitoring/posthog-client";
import { findSheetFeatureResourceKey, PinSheetResource } from "./sheet-resource-pins";
import { UsesMaxBonusField } from "./UsesMaxBonusField";

type Props = {
  persId: number;
  feature: CharacterFeatureItem | null;
  /** Заклинання, які дала ця риса: з її опису до самого заклинання інакше не дійти. */
  spells?: readonly FeatureSpellRow[];
  title: string;
  isReadOnly?: boolean;
  onClose: () => void;
  onDescriptionSaved: () => void;
};

export function FeatureDetailsDialog({ persId, feature, spells, title, isReadOnly, onClose, onDescriptionSaved }: Props) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [nameDraft, setNameDraft] = useState("");
  const [isSaving, startSaving] = useTransition();
  const [isRechoiceOpen, setIsRechoiceOpen] = useState(false);
  const canEdit = !isReadOnly && Boolean(feature?.descriptionTarget);
  const rechoosableGroupName = !isReadOnly ? feature?.rechoosableGroupName ?? null : null;
  const canChangeMetamagic = !isReadOnly && Boolean(feature?.canChangeMetamagic);
  const [isMetamagicOpen, setIsMetamagicOpen] = useState(false);

  const savedDraft = feature ? buildEditableDescription(feature.description, Boolean(feature.hasCustomDescription)) : "";

  useEffect(() => {
    setIsEditing(false);
    setDraft(feature ? buildEditableDescription(feature.description, Boolean(feature.hasCustomDescription)) : "");
    setNameDraft(feature?.name ?? "");
  }, [feature]);

  const submit = (description: string) => {
    if (!feature?.descriptionTarget) return;
    const target = feature.descriptionTarget;
    startSaving(async () => {
      const result = await saveFeatureDescription({ persId, target, description });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(result.description === null ? "Повернуто оригінальний опис" : "Опис збережено");
      capturePostHogEvent("feature_description_saved", { kind: target.kind, action: result.description === null ? "reset" : "save" });
      setIsEditing(false);
      onDescriptionSaved();
    });
  };

  const submitEdits = () => {
    if (!feature?.descriptionTarget) return;
    const target = feature.descriptionTarget;
    const name = findNameToSave(feature, nameDraft);
    const isDescriptionChanged = draft !== savedDraft;
    startSaving(async () => {
      if (name !== null) {
        const result = await saveFeatureName({ persId, target, name });
        if (!result.success) return void toast.error(result.error);
        capturePostHogEvent("feature_name_saved", { kind: target.kind, action: result.name === null ? "reset" : "save" });
      }
      if (isDescriptionChanged) {
        const result = await saveFeatureDescription({ persId, target, description: draft });
        if (!result.success) return void toast.error(result.error);
        capturePostHogEvent("feature_description_saved", { kind: target.kind, action: result.description === null ? "reset" : "save" });
      }
      if (name !== null || isDescriptionChanged) {
        toast.success("Збережено");
        onDescriptionSaved();
      }
      setIsEditing(false);
    });
  };

  return (
    <Dialog open={Boolean(feature)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="pr-6 text-lg font-bold sm:text-xl">{title}</DialogTitle>
          {feature?.originalName && !isEditing ? <p className="text-xs text-slate-400">Оригінальна назва: {feature.originalName}</p> : null}
          {feature?.hasCustomDescription ? <CustomDescriptionBadge /> : null}
        </DialogHeader>

        {isEditing && feature ? (
          <>
            <NameEditor value={nameDraft} originalName={feature.originalName ?? feature.name} onChange={setNameDraft} />
            <DescriptionEditor draft={draft} onDraftChange={setDraft} />
          </>
        ) : feature?.description ? (
          <div className="glass-panel rounded-xl border border-slate-800/70 p-3 sm:p-4">
            <FormattedDescription content={feature.description} className="text-slate-200/90" />
          </div>
        ) : null}

        {spells && spells.length > 0 && !isEditing ? <FeatureSpellLinks spells={spells} onOpen={onClose} /> : null}

        {!isReadOnly && !isEditing && feature?.featureId && typeof feature.usesPer === "number" ? (
          <UsesMaxBonusField persId={persId} feature={feature} onSaved={onDescriptionSaved} />
        ) : null}

        {!isReadOnly && !isEditing && feature?.featureId && typeof feature.usesPer === "number" && feature.usesPer > 0 ? (
          <PinSheetResource persId={persId} resourceKey={findSheetFeatureResourceKey(feature)} />
        ) : null}

        {rechoosableGroupName && !isEditing ? (
          <Button type="button" variant="secondary" className="h-11 gap-2 sm:h-9 sm:self-start" onClick={() => setIsRechoiceOpen(true)}>
            <Repeat className="h-4 w-4" />
            Змінити вибір
          </Button>
        ) : null}

        {canChangeMetamagic && !isEditing ? (
          <Button type="button" variant="secondary" className="h-11 gap-2 sm:h-9 sm:self-start" onClick={() => setIsMetamagicOpen(true)}>
            <Repeat className="h-4 w-4" />
            Змінити метамагію
          </Button>
        ) : null}

        {canEdit ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {isEditing ? (
              <>
                {feature?.descriptionTarget && canRemoveFromSheet(feature.descriptionTarget) ? (
                  <RemoveFromSheetButton persId={persId} target={feature.descriptionTarget} name={feature.name} isDisabled={isSaving} onRemoved={() => { onClose(); onDescriptionSaved(); }} onReturned={onDescriptionSaved} />
                ) : null}
                <Button type="button" variant="secondary" className="h-11 sm:h-9" onClick={() => setIsEditing(false)} disabled={isSaving}>
                  Скасувати
                </Button>
                <Button type="button" className="h-11 sm:h-9" onClick={submitEdits} disabled={isSaving}>
                  {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Зберегти"}
                </Button>
              </>
            ) : (
              <>
                {feature?.hasCustomDescription ? (
                  <Button type="button" variant="secondary" className="h-11 gap-2 sm:h-9" onClick={() => submit("")} disabled={isSaving}>
                    <RotateCcw className="h-4 w-4" />
                    Повернути оригінал
                  </Button>
                ) : null}
                <Button type="button" className="h-11 gap-2 sm:h-9" onClick={() => { capturePostHogEvent("feature_description_edit_started", { kind: feature?.descriptionTarget?.kind }); setIsEditing(true); }}>
                  <Pencil className="h-4 w-4" />
                  Редагувати
                </Button>
              </>
            )}
          </div>
        ) : null}
      </DialogContent>
      {rechoosableGroupName ? (
        <SubclassOptionRechoiceDialog
          persId={persId}
          groupName={rechoosableGroupName}
          open={isRechoiceOpen}
          onOpenChange={setIsRechoiceOpen}
          onSaved={() => {
            onDescriptionSaved();
            onClose();
          }}
        />
      ) : null}
      {canChangeMetamagic ? (
        <MetamagicChoiceDialog
          persId={persId}
          open={isMetamagicOpen}
          onOpenChange={setIsMetamagicOpen}
          onSaved={() => {
            onDescriptionSaved();
            onClose();
          }}
        />
      ) : null}
    </Dialog>
  );
}

function CustomDescriptionBadge() {
  return (
    <span className="w-fit rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
      Ваш опис
    </span>
  );
}

function findNameToSave(feature: CharacterFeatureItem, draft: string): string | null {
  const name = draft.replace(/\s+/g, " ").trim();
  const originalName = feature.originalName ?? feature.name;
  if (!name || name === originalName) return feature.originalName ? "" : null;
  return name === feature.name ? null : name;
}

function NameEditor({ value, originalName, onChange }: { value: string; originalName: string; onChange: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <label htmlFor="feature-custom-name" className="text-sm text-slate-300">Назва</label>
      <Input id="feature-custom-name" aria-describedby="feature-custom-name-hint" value={value} maxLength={MAX_CUSTOM_FEATURE_NAME} placeholder={originalName} onChange={(event) => onChange(event.target.value)} />
      <p id="feature-custom-name-hint" className="text-xs text-slate-400">Зміниться лише на цьому листі. Порожня назва поверне «{originalName}».</p>
    </div>
  );
}

function DescriptionEditor({ draft, onDraftChange }: { draft: string; onDraftChange: (value: string) => void }) {
  return (
    <div className="space-y-1">
      <LazyRichTextEditor value={draft} onChange={onDraftChange} ariaLabel="Опис фічі" contentClassName="min-h-[45dvh] sm:min-h-72" isToolbarSticky />
      <p className="text-xs text-slate-400">Порожній опис поверне оригінал. Опис бачите лише ви та ті, кому відкрито лист.</p>
    </div>
  );
}

/// Модалка заклинання змонтована глобально й сама по собі модальна, тож картку риси спершу
/// закриваємо: два накладені Radix-діалоги забирають фокус один в одного.
function FeatureSpellLinks({ spells, onOpen }: { spells: readonly FeatureSpellRow[]; onOpen: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs uppercase tracking-wide text-slate-400">Заклинання риси</span>
      <div className="flex flex-wrap gap-2">
        {spells.map((spell) => (
          <Button
            key={spell.spellId}
            type="button"
            variant="secondary"
            className="h-11 gap-2 sm:h-9"
            onClick={() => {
              onOpen();
              openSpellLink(buildSpellLinkForSpell(spell));
            }}
          >
            <Sparkles className="h-4 w-4" />
            {spell.name}
          </Button>
        ))}
      </div>
    </div>
  );
}
