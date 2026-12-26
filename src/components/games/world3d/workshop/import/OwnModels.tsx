"use client";

import { Ban } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { makeRandomId } from "@/rules/world3d/edit/document";
import type { AssetNode } from "@/rules/world3d/nodes";
import type { CampaignAsset } from "@/server/db/world-asset-access";
import { forbidModel, readCampaignModels } from "../../assets/library-client";
import { startStamp } from "../../editor/editor-actions";
import { IconButton, PanelButton, PanelPart } from "../../editor/panels/fields";
import { PresetRow } from "../../editor/panels/PresetRow";
import { useEditor } from "../../editor/panels/use-editor";
import { ModelShelf } from "./ModelShelf";
import { announceModelChange } from "./newer-version";
import { MAX_SIDE_MM } from "./scene-side";

type PlaceableModel = Pick<CampaignAsset, "assetId" | "version" | "name" | "report">;
const buildNode = ({ assetId, version, name, report }: PlaceableModel): AssetNode => ({ id: makeRandomId("asset"), at: [0, 0, 0], yaw: 0, kind: "asset", assetId, version, size: report.sizeMm, scale: 1, name });
const explain = (error: unknown) => (error instanceof Error ? error.message : "Не вдалося виконати дію. Спробуйте ще раз.");

/// Вільно рухати й масштабувати поставлену модель уміє сам редактор.
export function OwnModels() {
  const editor = useEditor();
  const place = (model: PlaceableModel) => {
    if (Math.max(...model.report.sizeMm) > MAX_SIDE_MM) throw new Error("Модель більша за 60 м, і сцена її не вмістить. Завантажте її ще раз із меншою висотою.");
    startStamp(editor, [buildNode(model)], `«${model.name}»`);
  };
  return (
    <>
      <PanelPart title="Мої моделі"><ModelShelf use={{ label: "Поставити на сцену", purposes: ["prop", "creature", "character"], run: place }} /></PanelPart>
      <PlayerModels place={place} />
    </>
  );
}

/// Моделі, якими гравці поділилися з кампанією. Порожнього розділу майстер не бачить.
function PlayerModels({ place }: { place: (model: PlaceableModel) => void }) {
  const editor = useEditor();
  const { sessionId } = editor.session.context.world;
  const [models, setModels] = useState<CampaignAsset[]>([]);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const reload = useCallback(() => readCampaignModels(sessionId).then((all) => (setModels(all.filter(({ isMine }) => !isMine)), setTrouble(null)), (error: unknown) => setTrouble(explain(error))), [sessionId]);
  useEffect(() => void reload(), [reload]);
  const run = async (work: () => unknown) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      editor.notify(explain(error), true);
    } finally {
      setBusy(false);
    }
  };
  const forbid = async ({ assetId, name }: CampaignAsset) => {
    const isSure = await askToConfirm({ title: `Забрати дозвіл на «${name}»?`, description: "Поставити її знову не вийде, доки власник не дозволить. Уже поставлене лишається у сценах.", confirmLabel: "Забрати" });
    if (isSure) await run(async () => { await forbidModel(sessionId, assetId); announceModelChange(); await reload(); });
  };
  if (!models.length && !trouble) return null;
  return (
    <PanelPart title="Моделі гравців">
      {trouble ? <div className="grid gap-2"><p role="alert" className="text-sm text-rose-200">{trouble}</p><PanelButton onClick={() => void reload()}>Спробувати ще раз</PanelButton></div> : null}
      <ul>
        {models.map((model) => (
          <PresetRow key={model.assetId} name={model.name} note={`версія ${model.version}`} isDisabled={isBusy} onTake={() => void run(() => place(model))}>
            <IconButton icon={Ban} label={`Забрати дозвіл на «${model.name}»`} isDisabled={isBusy} onClick={() => void forbid(model)} />
          </PresetRow>
        ))}
      </ul>
    </PanelPart>
  );
}
