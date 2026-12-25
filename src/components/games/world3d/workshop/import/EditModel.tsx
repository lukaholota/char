import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { parseAssetDetails } from "@/rules/world3d/assets/asset-details";
import type { LibraryAsset } from "@/server/db/world-assets";
import { changeModelDetails } from "../../assets/library-client";
import { DetailsFields, Problem } from "./ImportPanels";
import { useUnsavedWork, VersionNote, type FormEvents } from "./ModelForm";
import { findThumbnailUrl } from "./ModelRow";
import type { ModelLook } from "./model-studio";
import { readFit } from "./use-import";
import { draftDetails, useUpload } from "./use-upload";
import { ModelStage, UploadProgress, WizardFrame } from "./WizardFrame";

function useSavedLook({ assetId, version, purpose, report }: LibraryAsset): ModelLook {
  return useMemo(() => ({ kind: "saved", asset: { assetId, version, ...(report.acts ? { acts: report.acts } : {}) }, isWalking: false, hasSolid: purpose === "prop" }), [assetId, version, purpose, report.acts]);
}

/// Той самий файл новою обробкою: сервер бере його сам, тож на пристрій нічого не їде.
export function AgainForm({ model, ...events }: { model: LibraryAsset } & FormEvents) {
  const look = useSavedLook(model);
  const { progress, failure, note, send, cancel } = useUpload(events);
  useUnsavedWork(progress ? "Обробка зупиниться, нової версії не буде." : null, events.onUnsaved);
  const start = () => void send({ known: model, bytes: null, purpose: model.purpose, fit: readFit(model), details: draftDetails(model), drawThumbnail: () => readThumbnail(model) });
  return (
    <WizardFrame
      title={`Обробити знову: ${model.name}`} status={`Зараз версія ${model.version}`} heading="Обробити знову"
      stage={<ModelStage look={look} name={model.name} />}
      footer={progress ? <UploadProgress {...progress} onCancel={cancel} /> : <Button type="button" onClick={start} className="h-11 flex-1">Зберегти версію {model.version + 1}</Button>}
    >
      <p className="text-sm text-slate-300">Відколи ви завантажили модель, сайт навчився обробляти файли краще. Візьмемо той самий файл: розмір, напрям, рухи, назва й права лишаться.</p>
      <VersionNote model={model} />
      <Problem text={failure} />
      {note ? <p role="status" className="text-sm text-slate-200">{note}</p> : null}
    </WizardFrame>
  );
}

const readThumbnail = async (model: LibraryAsset): Promise<Blob | null> => {
  const url = findThumbnailUrl(model);
  const reply = url ? await fetch(url).catch(() => null) : null;
  return reply?.ok ? reply.blob() : null;
};

type DetailsProps = Pick<FormEvents, "onUnsaved"> & { model: LibraryAsset; onSaved: () => void; onClose: () => void };

export function DetailsForm({ model, onUnsaved, onSaved, onClose }: DetailsProps) {
  const look = useSavedLook(model);
  const [details, setDetails] = useState(() => draftDetails(model));
  const [failure, setFailure] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const before = draftDetails(model);
  const isChanged = (Object.keys(before) as (keyof typeof before)[]).some((field) => details[field] !== before[field]);
  useUnsavedWork(isChanged ? "Зміни назви, прав і джерела не збережуться." : null, onUnsaved);
  const save = async () => {
    const parsed = parseAssetDetails(details);
    if (!parsed.ok) return setFailure(parsed.reason);
    setSaving(true);
    setFailure(null);
    try {
      await changeModelDetails(model.assetId, parsed.details);
      onSaved();
      onClose();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Не вдалося зберегти. Спробуйте ще раз.");
      setSaving(false);
    }
  };
  return (
    <WizardFrame
      title={model.name} status="Назва, права й джерело" heading="Назва, права й джерело"
      stage={<ModelStage look={look} name={model.name} />}
      footer={<Button type="button" disabled={!isChanged || isSaving} onClick={() => void save()} className="h-11 flex-1">{isSaving ? "Зберігаємо…" : "Зберегти"}</Button>}
    >
      <Problem text={failure} />
      <fieldset disabled={isSaving} className="min-w-0 space-y-4"><DetailsFields details={details} describe={(change) => setDetails((known) => ({ ...known, ...change }))} /></fieldset>
    </WizardFrame>
  );
}
