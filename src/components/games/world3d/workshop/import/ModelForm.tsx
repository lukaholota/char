import { ArrowLeft } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import type { LibraryAsset } from "@/server/db/world-assets";
import { drawThumbnail } from "../../assets/draw-thumbnail";
import { readModelSource } from "../../assets/library-client";
import { FilePanel, FitPanel, Problem, RightsPanel } from "./ImportPanels";
import { isOldProcessing } from "./ModelRow";
import type { ModelLook } from "./model-studio";
import { readFit, useImport } from "./use-import";
import { useUpload } from "./use-upload";
import { ModelStage, UploadProgress, WizardFrame } from "./WizardFrame";

export const LOST_FILE = "Файл і налаштування доведеться вибрати знову.";
const isSameFit = (one: AssetFit, other: AssetFit) => (["tilt", "yaw", "heightMm", "pivot", "motion"] as const).every((field) => one[field] === other[field]);

/// onUnsaved: що людина втратить, якщо закриє майстер зараз; null — нічого.
export type FormEvents = { onDone: (model: LibraryAsset, note: string | null) => void; onLate: (model: LibraryAsset) => void; onUnsaved: (loss: string | null) => void };
export type NewModelWay = { kind: "new"; model: null } | { kind: "replace" | "refit"; model: LibraryAsset };

/// Нова модель, новий файл для відомої або той самий файл з іншим розміром і напрямом.
export function ModelForm({ way: { kind, model }, purposes, ...events }: { way: NewModelWay; purposes: readonly AssetPurpose[] } & FormEvents) {
  const state = useImport(purposes, model);
  const [step, setStep] = useState(0);
  const { progress, failure, note, send, cancel } = useUpload(events);
  const sourceTrouble = useSourceFile(kind === "refit" ? model : null, state.choose);
  const { opened, checked, fit, purpose, files, details } = state;
  const isReady = checked?.ok === true;
  const isFitting = kind === "refit" || step === 1;
  const look = useMemo<ModelLook | null>(() => (opened?.ok && isReady ? { kind: "file", bytes: opened.bytes, fit, hasSolid: purpose === "prop" && isFitting } : null), [opened, isReady, fit, purpose, isFitting]);
  const isChanged = kind !== "refit" || !model || !isSameFit(fit, readFit(model));
  useUnsavedWork(progress || (files.length > 0 && isChanged) ? LOST_FILE : null, events.onUnsaved);
  const upload = () => {
    if (!opened?.ok) return;
    const { bytes } = opened;
    void send({ purpose, fit, details, drawThumbnail: () => drawThumbnail(bytes, fit), ...(model ? { known: model, bytes: kind === "refit" ? null : bytes } : { known: null, bytes }) });
  };
  const fitStep = { name: "Розмір і напрям", panel: <FitPanel state={state} />, isDone: isReady };
  const steps = kind === "refit" ? [{ ...fitStep, isDone: isReady && (isChanged || (model !== null && isOldProcessing(model))) }] : [
    { name: "Файл", panel: <FilePanel state={state} purposes={model ? [] : purposes} />, isDone: isReady }, fitStep,
    { name: "Права на модель", panel: <RightsPanel state={state} />, isDone: isReady && state.hasRights },
  ];
  const { name, panel, isDone } = steps[step];
  const isLast = step === steps.length - 1;
  return (
    <WizardFrame
      title={model ? `${kind === "refit" ? name : "Нова версія"}: ${model.name}` : "Нова модель"} status={kind === "refit" ? `Зараз версія ${model?.version}` : `Крок ${step + 1} з 4: ${name}`} heading={name}
      stage={<ModelStage look={look} name={details.name} isReading={(files.length > 0 && !opened) || (kind === "refit" && !files.length && !sourceTrouble)} />}
      footer={progress ? <UploadProgress {...progress} onCancel={cancel} /> : (
        <>
          {step ? <Button type="button" variant="outline" onClick={() => setStep(step - 1)} className="h-11 gap-2"><ArrowLeft className="h-4 w-4" aria-hidden />Назад</Button> : null}
          <Button type="button" disabled={!isDone} onClick={isLast ? upload : () => setStep(step + 1)} className="h-11 flex-1">{!isLast ? "Далі" : model ? `Зберегти версію ${model.version + 1}` : "Завантажити модель"}</Button>
        </>
      )}
    >
      {model ? <VersionNote model={model} /> : null}
      <Problem text={sourceTrouble ?? failure} />
      {note ? <p role="status" className="text-sm text-slate-200">{note}</p> : null}
      <fieldset disabled={progress !== null} className="min-w-0 space-y-4">{panel}</fieldset>
    </WizardFrame>
  );
}

/// Модель лишається на місцях, де вже стоїть, а герой завжди носить останню версію.
export const VersionNote = ({ model: { purpose, version } }: { model: LibraryAsset }) => (
  <p className="text-sm text-slate-300">
    Це буде версія {version + 1}. {purpose === "prop" || purpose === "gear" ? "Речі на сценах лишаться на своїй версії, доки ви їх не оновите." : "Герої, які носять модель, одразу зміняться. Істоти й речі на сценах лишаться на своїй версії, доки ви їх не оновите."}
  </p>
);

export function useUnsavedWork(loss: string | null, onUnsaved: FormEvents["onUnsaved"]) {
  useEffect(() => {
    onUnsaved(loss);
    return () => onUnsaved(null);
  }, [loss, onUnsaved]);
}

/// Вихідний файл їде до власника лише для повторного вирівнювання: побачити зміни можна тільки на ньому.
function useSourceFile(model: LibraryAsset | null, choose: (files: readonly File[]) => void): string | null {
  const [trouble, setTrouble] = useState<string | null>(null);
  const assetId = model?.assetId ?? null;
  useEffect(() => {
    if (assetId === null) return;
    const work = new AbortController();
    readModelSource(assetId, work.signal).then(
      (bytes) => work.signal.aborted || choose([new File([bytes as Uint8Array<ArrayBuffer>], "model.glb")]),
      (error: unknown) => work.signal.aborted || setTrouble(error instanceof Error ? error.message : "Не вдалося відкрити файл моделі. Спробуйте ще раз."),
    );
    return () => work.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- choose щоразу нова, а файл потрібен один раз.
  }, [assetId]);
  return trouble;
}
