"use client";

import { BookmarkPlus, SquareDashedMousePointer, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { listPresets } from "@/rules/world3d/edit/presets";
import type { PrefabSummary } from "@/server/db/game-world-prefabs";
import { createPrefab, readPrefab, readPrefabs, removePrefab } from "../../assets/library-client";
import { startPreset, startStamp } from "../editor-actions";
import { countThings } from "../editor-names";
import { IconButton, PanelButton, PanelPart } from "./fields";
import { LibraryList } from "./LibraryList";
import { PresetRow } from "./PresetRow";
import { useEditor, useEditorState } from "./use-editor";
import { OwnModels } from "../../workshop/import/OwnModels";

const explain = (error: unknown) => (error instanceof Error ? error.message : "Не вдалося виконати дію. Спробуйте ще раз.");

/// Заготовка сцени — це названа група в ній самій; «мої» лежать на сервері й доступні в усіх сценах майстра.
export function PresetLibrary() {
  const editor = useEditor();
  const [mine, setMine] = useState<PrefabSummary[] | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const reload = useCallback(() => readPrefabs().then((prefabs) => { setMine(prefabs); setTrouble(null); }, (error: unknown) => setTrouble(explain(error))), []);
  useEffect(() => void reload(), [reload]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    await action().catch((error: unknown) => editor.notify(explain(error), true));
    setBusy(false);
  };
  const save = (group: string) => run(async () => {
    await createPrefab(group, editor.document.nodes.filter((node) => node.group === group));
    await reload();
    editor.notify(`«${group}» тепер у ваших заготовках: її можна поставити в будь-якій сцені.`);
  });
  const take = ({ id, name }: PrefabSummary) => run(async () => startStamp(editor, (await readPrefab(id)).nodes, `«${name}»`));
  const drop = async ({ id, name }: PrefabSummary) => {
    if (!(await askToConfirm({ title: `Видалити «${name}»?`, description: "Заготовка зникне з вашого списку. Уже поставлені копії лишаться у сценах.", confirmLabel: "Видалити" }))) return;
    await run(async () => { await removePrefab(id); await reload(); });
  };

  return (
    <>
      <LibraryList />
      <PresetList isBusy={isBusy} onSave={(group) => void save(group)} />
      <PanelPart title="Мої заготовки">
        {trouble ? <div className="grid gap-2"><p role="alert" className="text-sm text-rose-200">{trouble}</p><PanelButton onClick={() => void reload()}>Спробувати ще раз</PanelButton></div> : null}
        {!mine && !trouble ? <p role="status" className="text-sm text-slate-400">Завантажуємо…</p> : null}
        {mine?.length === 0 ? <p className="text-sm text-slate-400">Збережіть сюди групу зі сцени, щоб ставити її і в інших сценах.</p> : null}
        <ul>
          {mine?.map((prefab) => (
            <PresetRow key={prefab.id} name={prefab.name} note={countThings(prefab.nodeCount)} isDisabled={isBusy} onTake={() => void take(prefab)}>
              <IconButton icon={Trash2} label={`Видалити заготовку «${prefab.name}»`} isDisabled={isBusy} onClick={() => void drop(prefab)} />
            </PresetRow>
          ))}
        </ul>
      </PanelPart>
      <OwnModels />
    </>
  );
}

export function PresetList({ onSave, isBusy }: { isBusy?: boolean; onSave?: (group: string) => void }) {
  const editor = useEditor();
  const presets = listPresets(useEditorState((state) => state.document.nodes));
  return (
    <PanelPart title="Заготовки сцени">
      {presets.length ? (
        <ul>
          {presets.map(({ group, count }) => (
            <PresetRow key={group} name={group} note={countThings(count)} onTake={() => startPreset(editor, group)}>
              {onSave ? <IconButton icon={BookmarkPlus} label={`Зберегти «${group}» до моїх заготовок`} isDisabled={isBusy} onClick={() => onSave(group)} /> : null}
            </PresetRow>
          ))}
        </ul>
      ) : <p className="flex items-start gap-2 text-sm text-slate-400"><SquareDashedMousePointer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Виберіть кілька обʼєктів і дайте їм спільну назву — вони стануть заготовкою.</p>}
    </PanelPart>
  );
}
