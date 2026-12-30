"use client";

import { BookmarkPlus, Pencil, Replace, SquareDashedMousePointer, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ComponentProps } from "react";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { PrefabSummary } from "@/server/db/game-world-prefabs";
import { changePrefab, createPrefab, readPrefab, readPrefabs, removePrefab } from "../../assets/library-client";
import { listForPrefab, startPreset, startStamp } from "../editor-actions";
import { countThings } from "../editor-names";
import { drawGroupPicture } from "../group-picture";
import { describeContents, listPresetCards } from "../preset-cards";
import { IconButton, PanelButton, PanelPart, TextField } from "./fields";
import { LibraryList } from "./LibraryList";
import { PresetRow } from "./PresetRow";
import { VignetteList } from "./VignetteList";
import { useEditor, useEditorState } from "./use-editor";
import { OwnModels } from "../../workshop/import/OwnModels";

const explain = (error: unknown) => (error instanceof Error ? error.message : "Не вдалося виконати дію. Спробуйте ще раз.");

/// Заготовка сцени — це названа група в ній самій; «мої» лежать на сервері й доступні в усіх сценах майстра.
export function PresetLibrary() {
  const editor = useEditor();
  const [mine, setMine] = useState<PrefabSummary[] | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const reload = useCallback(() => readPrefabs().then((prefabs) => { setMine(prefabs); setTrouble(null); }, (error: unknown) => setTrouble(explain(error))), []);
  useEffect(() => void reload(), [reload]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    await action().catch((error: unknown) => editor.notify(explain(error), true));
    setBusy(false);
  };
  const save = (group: string, name: string) => run(async () => {
    await createPrefab(name, editor.document.nodes.filter((node) => node.group === group));
    await reload();
    editor.notify(`«${name}» тепер у ваших заготовках: її можна поставити в будь-якій сцені.`);
  });
  const take = ({ id, name }: PrefabSummary) => run(async () => startStamp(editor, (await readPrefab(id)).nodes, `«${name}»`));
  /// Список перечитуємо й після відмови: інакше стара ревізія відмовляла б і далі.
  const change = ({ id, revision }: PrefabSummary, name: string, nodes?: readonly WorldNode[]) => run(async () => {
    await changePrefab(id, revision, name, nodes).finally(reload);
    setOpenId(null);
    editor.notify(nodes ? `«${name}» оновлено: ${countThings(nodes.length)}.` : `Заготовка тепер зветься «${name}».`);
  });
  const replace = async (prefab: PrefabSummary, nodes: readonly WorldNode[]) => {
    const isSure = await askToConfirm({ title: `Замінити вміст «${prefab.name}»?`, description: `Було: ${countThings(prefab.nodeCount)}. Стане вибране у сцені: ${countThings(nodes.length)}. Уже поставлені копії не зміняться.`, confirmLabel: "Замінити" });
    if (isSure) await change(prefab, prefab.name, nodes);
  };
  const drop = async ({ id, name }: PrefabSummary) => {
    if (!(await askToConfirm({ title: `Видалити «${name}»?`, description: "Заготовка зникне з вашого списку. Уже поставлені копії лишаться у сценах.", confirmLabel: "Видалити" }))) return;
    await run(async () => { await removePrefab(id); await reload(); });
  };

  return (
    <>
      <VignetteList />
      <LibraryList />
      <PresetList isBusy={isBusy} onSave={(group, name) => void save(group, name)} />
      <PanelPart title="Мої заготовки">
        {trouble ? <div className="grid gap-2"><p role="alert" className="text-sm text-rose-200">{trouble}</p><PanelButton onClick={() => void reload()}>Спробувати ще раз</PanelButton></div> : null}
        {!mine && !trouble ? <p role="status" className="text-sm text-slate-400">Завантажуємо…</p> : null}
        {mine?.length === 0 ? <p className="text-sm text-slate-400">Збережіть сюди групу зі сцени, щоб ставити її і в інших сценах.</p> : null}
        <ul>
          {mine?.map((prefab) => (
            <PrefabRow key={prefab.id} prefab={prefab} isDisabled={isBusy} onTake={() => void take(prefab)}>
              <span className="flex w-full justify-end gap-1">
                <IconButton icon={Pencil} label={`Змінити заготовку «${prefab.name}»`} isOn={openId === prefab.id} isDisabled={isBusy} onClick={() => setOpenId(openId === prefab.id ? null : prefab.id)} />
                <IconButton icon={Trash2} label={`Видалити заготовку «${prefab.name}»`} isDisabled={isBusy} onClick={() => void drop(prefab)} />
              </span>
              {openId === prefab.id ? <PrefabForm prefab={prefab} isBusy={isBusy} onRename={(name) => void change(prefab, name)} onReplace={(nodes) => void replace(prefab, nodes)} /> : null}
            </PrefabRow>
          ))}
        </ul>
      </PanelPart>
      <OwnModels />
    </>
  );
}

/// Мініатюра зʼявляється, щойно намальована; поки ні, рядок уже можна натиснути.
function useGroupPicture(key: string, nodes: readonly WorldNode[] | null) {
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => {
    let isWanted = true;
    if (nodes) void drawGroupPicture(key, nodes).then((url) => isWanted && setPicture(url), () => undefined);
    return () => { isWanted = false; };
  }, [key, nodes]);
  return picture;
}

type CardRowProps = Omit<ComponentProps<typeof PresetRow>, "picture"> & { pictureKey: string; nodes: readonly WorldNode[] };
function CardRow({ pictureKey, nodes, ...row }: CardRowProps) {
  return <PresetRow {...row} picture={useGroupPicture(pictureKey, nodes)} />;
}

type PrefabRowProps = Omit<ComponentProps<typeof PresetRow>, "name" | "note" | "picture"> & { prefab: PrefabSummary };
const prefabContents = new Map<string, Promise<readonly WorldNode[]>>();

function PrefabRow({ prefab: { id, name, revision, nodeCount }, ...row }: PrefabRowProps) {
  const key = `prefab ${id} ${revision}`;
  const [nodes, setNodes] = useState<readonly WorldNode[] | null>(null);
  useEffect(() => {
    let isWanted = true;
    const contents = prefabContents.get(key) ?? readPrefab(id).then((prefab) => prefab.nodes);
    prefabContents.set(key, contents);
    void contents.then((read) => isWanted && setNodes(read), () => prefabContents.delete(key));
    return () => { isWanted = false; };
  }, [id, key]);
  return <PresetRow {...row} name={name} note={nodes ? describeContents(nodes) : countThings(nodeCount)} picture={useGroupPicture(key, nodes)} />;
}

type FormProps = { prefab: PrefabSummary; isBusy: boolean; onRename: (name: string) => void; onReplace: (nodes: readonly WorldNode[]) => void };
function PrefabForm({ prefab, isBusy, onRename, onReplace }: FormProps) {
  const editor = useEditor();
  useEditorState((state) => state.document);
  useEditorState((state) => state.selection);
  const nodes = listForPrefab(editor);
  return (
    <div className="grid w-full gap-2 px-2 pb-3">
      <TextField label="Перейменувати" value={prefab.name} onCommit={onRename} />
      <PanelButton icon={Replace} isDisabled={isBusy || !nodes.length} onClick={() => onReplace(nodes)}>{nodes.length ? `Замінити вибраним: ${countThings(nodes.length)}` : "Замінити вибраним"}</PanelButton>
      {nodes.length ? null : <p className="text-sm text-slate-400">Спершу виберіть речі у сцені, тоді поверніться до «Заготовок».</p>}
    </div>
  );
}

export function PresetList({ onSave, isBusy }: { isBusy?: boolean; onSave?: (group: string, name: string) => void }) {
  const editor = useEditor();
  const nodes = useEditorState((state) => state.document.nodes);
  const cards = useMemo(() => listPresetCards(nodes), [nodes]);
  return (
    <PanelPart title="Заготовки сцени">
      {cards.length ? (
        <ul>
          {cards.map(({ group, title, note, nodes: members, key }) => (
            <CardRow key={group} name={title} note={note} pictureKey={key} nodes={members} onTake={() => startPreset(editor, group)}>
              {onSave ? <IconButton icon={BookmarkPlus} label={`Зберегти «${title}» до моїх заготовок`} isDisabled={isBusy} onClick={() => onSave(group, title)} /> : null}
            </CardRow>
          ))}
        </ul>
      ) : <p className="flex items-start gap-2 text-sm text-slate-400"><SquareDashedMousePointer className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />Виберіть кілька обʼєктів і дайте їм спільну назву — вони стануть заготовкою.</p>}
    </PanelPart>
  );
}
