"use client";

import { FileUp } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { WorkshopDialog } from "@/components/games/hero-workshop/WorkshopDialog";
import { Button } from "@/components/ui/button";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { useModelTrial } from "@/components/games/hero-workshop/model-trial";
import type { AssetLibrary, LibraryAsset } from "@/server/db/world-assets";
import { allowModel, forbidModel, readLibrary, removeModel } from "../../assets/library-client";
import type { ImportWizardProps, ModelUse, WizardWay } from "./ImportWizard";
import { findThumbnailUrl, ModelRow, type ModelShare } from "./ModelRow";
import { announceModelChange } from "./newer-version";

const loadWizard = () => import("./ImportWizard").then(({ ImportWizard }) => ImportWizard);
const explain = (error: unknown) => (error instanceof Error ? error.message : "Не вдалося виконати дію. Спробуйте ще раз.");
const tellLate = ({ name, version }: LibraryAsset) => toast(version === 1 ? `«${name}» усе ж збережено: вона у списку моделей.` : `Версію ${version} моделі «${name}» усе ж збережено.`);

/// Що може стояти на місці героя чи істоти.
export const LIVING: ModelUse["purposes"] = ["character", "creature"];

type Props = { use: ModelUse; /** Модель, яка вже стоїть там, куди її ставлять. */ usedId?: number | null; /** Без версії вважаємо, що там остання. */ usedVersion?: number | null };

/// Власні моделі людини. Майстер імпорту і рушій для нього вантажаться лише після натискання.
export function ModelShelf({ use, usedId = null, usedVersion = null }: Props) {
  const { library, trouble, reload } = useLibrary();
  const playerRoomId = useModelTrial((state) => state.playerRoomId);
  const [way, setWay] = useState<WizardWay | null>(null);
  const [unsaved, setUnsaved] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const run = async (work: () => unknown) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.error(explain(error));
    } finally {
      setBusy(false);
    }
  };
  const refresh = () => (announceModelChange(), reload());
  const close = () => setWay(null);
  const drop = async ({ assetId, name, campaigns }: LibraryAsset) => {
    const description = campaigns.length ? "Модель зникне з бібліотеки. Де вона вже стоїть, гравці побачать звичайну фігурку або простий обʼєм." : "Модель зникне з вашої бібліотеки.";
    if (await askToConfirm({ title: `Видалити «${name}»?`, description, confirmLabel: "Видалити" })) await run(() => removeModel(assetId).then(refresh));
  };
  const buildShare = ({ assetId, name, campaigns }: LibraryAsset): ModelShare | null => {
    if (playerRoomId === null) return null;
    const isAllowed = campaigns.some(({ sessionId }) => sessionId === playerRoomId);
    const change = async () => {
      await (isAllowed ? forbidModel : allowModel)(playerRoomId, assetId);
      toast(isAllowed ? `Майстер більше не поставить «${name}». Уже поставлене лишається у сценах.` : `Тепер майстер може поставити «${name}» у цій кампанії.`);
      await refresh();
    };
    return { isAllowed, toggle: () => void run(change) };
  };
  const wizard: ImportWizardProps = {
    way: way ?? { kind: "new", model: null }, use, onUnsaved: setUnsaved, onClose: close, onSaved: () => void refresh(),
    onLate: (model) => (tellLate(model), void refresh()), onUse: (model) => (close(), void run(() => use.run(model))),
  };
  const models = library?.assets.filter(({ purpose }) => use.purposes.includes(purpose));
  return (
    <div className="space-y-2">
      {library?.canImport === false ? null : <Button type="button" variant="outline" onClick={() => setWay({ kind: "new", model: null })} className="h-11 w-full gap-2"><FileUp className="h-4 w-4" aria-hidden />Завантажити модель</Button>}
      {trouble ? <div className="grid gap-2"><p role="alert" className="text-sm text-rose-200">{trouble}</p><Button type="button" variant="outline" onClick={() => void reload()} className="h-11">Спробувати ще раз</Button></div> : null}
      {!library && !trouble ? <p role="status" className="text-sm text-slate-400">Завантажуємо…</p> : null}
      {models?.length === 0 ? <p className="text-sm text-slate-400">{library?.canImport ? "Ваших моделей тут ще немає. Підійде файл GLB, GLTF, OBJ або STL." : "Завантажувати власні моделі зараз не можна, а дозволених моделей тут немає."}</p> : null}
      <ul className="space-y-1">
        {models?.map((model) => {
          const isUsed = model.assetId === usedId;
          return <ModelRow key={model.assetId} model={model} use={use} isUsed={isUsed} usedVersion={isUsed ? usedVersion : null} isBusy={isBusy} canImport={library?.canImport === true} share={buildShare(model)} onUse={() => void run(() => use.run(model))} onOpen={setWay} onDrop={() => void drop(model)} />;
        })}
      </ul>
      <WorkshopDialog title={way?.model?.name ?? "Нова модель"} portraitUrl={way?.model ? findThumbnailUrl(way.model) : null} loadWorkshop={loadWizard} workshop={wizard} unsaved={unsaved} isOpen={way !== null} onOpenChange={(isOpen) => isOpen || close()} />
    </div>
  );
}

function useLibrary() {
  const [library, setLibrary] = useState<AssetLibrary | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const reload = useCallback(() => readLibrary().then((next) => (setLibrary(next), setTrouble(null)), (error: unknown) => setTrouble(explain(error))), []);
  useEffect(() => void reload(), [reload]);
  return { library, trouble, reload };
}
