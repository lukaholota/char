"use client";

import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import type { ClipActs } from "@/rules/world3d/assets/clip-acts";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { LibraryAsset } from "@/server/db/world-assets";
import { changeModelActs, LibraryRefusal } from "../../assets/library-client";
import type { LookViewer } from "../look-viewer";
import { AgainForm, DetailsForm } from "./EditModel";
import { ReadyPanel } from "./ImportPanels";
import { ModelForm, type FormEvents, type NewModelWay } from "./ModelForm";
import type { ModelLook } from "./model-studio";
import { startTrial, useModelTrial } from "../../../hero-workshop/model-trial";
import { ModelStage, WizardFrame } from "./WizardFrame";

/// Що зробити з готовою моделлю: поставити на сцену, дати істоті чи героєві.
export type ModelUse = { label: string; purposes: readonly AssetPurpose[]; run: (model: LibraryAsset) => unknown };
export type WizardWay = NewModelWay | { [Kind in "view" | "again" | "details"]: { kind: Kind; model: LibraryAsset } }["view" | "again" | "details"];
export type ImportWizardProps = Pick<FormEvents, "onLate" | "onUnsaved"> & { way: WizardWay; use: ModelUse; onSaved: () => void; onUse: (model: LibraryAsset) => void; onClose: () => void };
type Ready = { model: LibraryAsset; note: string | null };

export function ImportWizard({ way, use, onSaved, onUse, onClose, onLate, onUnsaved }: ImportWizardProps) {
  const [ready, setReady] = useState<Ready | null>(way.kind === "view" ? { model: way.model, note: null } : null);
  const events: FormEvents = { onDone: (model, note) => (setReady({ model, note }), onSaved()), onLate, onUnsaved };
  if (ready) return <ReadyModel {...ready} use={use} onSaved={onSaved} onUse={onUse} />;
  if (way.kind === "again") return <AgainForm model={way.model} {...events} />;
  if (way.kind === "details") return <DetailsForm model={way.model} onUnsaved={onUnsaved} onSaved={onSaved} onClose={onClose} />;
  return way.kind === "view" ? null : <ModelForm way={way} purposes={use.purposes} {...events} />;
}

function ReadyModel({ model, note, use, onSaved, onUse }: Ready & Pick<ImportWizardProps, "use" | "onSaved" | "onUse">) {
  const [viewer, setViewer] = useState<LookViewer<ModelLook> | null>(null);
  const [isWalking, setWalking] = useState(false);
  const { acts, isSaving, change } = useActs(model, onSaved);
  const isRoomOpen = useModelTrial((state) => state.isRoomOpen);
  const { assetId, version, purpose } = model;
  const tryInRoom = () => void startTrial({ asset: { assetId, version, ...(acts ? { acts } : {}) }, name: model.name, isLiving: purpose !== "prop", hasHands: purpose === "character" && model.report.rig === "room" });
  const look = useMemo<ModelLook>(() => ({ kind: "saved", asset: { assetId, version, ...(acts ? { acts } : {}) }, isWalking, hasSolid: purpose === "prop" }), [assetId, version, acts, isWalking, purpose]);
  return (
    <WizardFrame
      title={model.name} status={`Версія ${version} у вашій бібліотеці`} heading="Готово"
      stage={<ModelStage look={look} name={model.name} onViewer={setViewer} />}
      footer={(
        <>
          {use.purposes.includes(purpose) ? <Button type="button" disabled={isSaving} onClick={() => onUse(model)} className="h-11 basis-full">{use.label}</Button> : null}
          <DialogClose asChild><Button type="button" variant="outline" className="h-11 flex-1 px-2">До бібліотеки</Button></DialogClose>
          {isRoomOpen ? <Button type="button" variant="outline" disabled={isSaving} onClick={tryInRoom} className="h-11 flex-1 px-2">Показати в кімнаті</Button> : null}
        </>
      )}
    >
      {note ? <p role="status" className="rounded-xl border border-gold-300/30 bg-gold-300/10 p-3 text-sm text-gold-200">{note}</p> : null}
      <ReadyPanel model={model} acts={acts} isWalking={isWalking} isSaving={isSaving} onWalk={setWalking} play={(act) => viewer?.play(act)} onActs={change} />
    </WizardFrame>
  );
}

/// Показуємо новий рух одразу; після збою повертається той, що на сервері.
function useActs({ assetId, report }: LibraryAsset, onSaved: () => void) {
  const [acts, setActs] = useState(report.rig === "file" ? report.acts : null);
  const [isSaving, setSaving] = useState(false);
  const saved = useRef(acts);
  const queue = useRef(Promise.resolve());
  const change = (next: ClipActs) => {
    setActs(next);
    setSaving(true);
    const work = queue.current.then(async () => {
      try {
        await changeModelActs(assetId, next);
        saved.current = next;
        onSaved();
      } catch (error) {
        toast.error(error instanceof LibraryRefusal ? error.message : "Не вдалося зберегти рух. Спробуйте ще раз.");
        setActs((shown) => (shown === next ? saved.current : shown));
      }
    });
    queue.current = work;
    void work.then(() => queue.current === work && setSaving(false));
  };
  return { acts, isSaving, change };
}
