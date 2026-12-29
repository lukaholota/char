"use client";

import { BookmarkPlus, ChevronDown, History, Loader2, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { compareWorlds } from "@/rules/world3d/edit/compare-worlds";
import { SAVE_LIMITS, type WorldSave } from "@/rules/world3d/edit/saves";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldRef } from "../../../world-client";
import { listSaves, readStoredWorld, removeSave, type StoredWorld } from "../draft-client";
import { ChangeList } from "./ChangeList";
import { PanelButton, PanelPart } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

type SavesState = WorldSave[] | "loading" | "failed";
const loadSaves = (world: WorldRef, onLoaded: (saves: SavesState) => void) => listSaves(world).then(({ saves, isUnavailable }) => onLoaded(isUnavailable ? "failed" : saves), () => onLoaded("failed"));

export function StoredVersions() {
  const editor = useEditor();
  const versions = useEditorState((state) => state.versions);
  const current = useEditorState((state) => state.publishedRevision);
  const [isBusy, setIsBusy] = useState(false);
  const restore = async (stored: StoredWorld, label: string) => {
    if (!(await askToConfirm({ title: `Повернути «${label}»?`, description: "Чернетка стане такою, як у цій версії. Крок можна скасувати, а гравці побачать зміну лише після публікації.", confirmLabel: "Повернути" }))) return;
    setIsBusy(true);
    const trouble = await editor.sync.restore(stored, label);
    setIsBusy(false);
    editor.notify(trouble ?? `У чернетці тепер «${label}». Перегляньте її й опублікуйте.`, trouble !== null);
  };
  return (
    <>
      <PanelPart title="Збережені версії">
        <SavedDrafts isBusy={isBusy} setIsBusy={setIsBusy} onRestore={restore} />
      </PanelPart>
      {versions.length ? (
        <PanelPart title="Опубліковані версії">
          <ul>
            {versions.map(({ revision, createdAt }) => <StoredRow key={revision} stored={{ kind: "version", id: revision }} label={`Версія ${revision}`} createdAt={createdAt} isCurrent={revision === current} isBusy={isBusy} onRestore={restore} />)}
          </ul>
        </PanelPart>
      ) : null}
    </>
  );
}

type RestoreStored = (stored: StoredWorld, label: string) => Promise<void>;

function SavedDrafts({ isBusy, setIsBusy, onRestore }: { isBusy: boolean; setIsBusy: (isBusy: boolean) => void; onRestore: RestoreStored }) {
  const editor = useEditor();
  const { world } = editor.session.context;
  const [saves, setSaves] = useState<SavesState>("loading");
  useEffect(() => void loadSaves(world, setSaves), [world]);
  const remove = async ({ id, label }: WorldSave) => {
    if (!(await askToConfirm({ title: `Видалити «${label}»?`, description: "Повернути це збереження вже не вийде. Чернетка й опубліковані версії лишаться.", confirmLabel: "Видалити", isDestructive: true }))) return;
    setIsBusy(true);
    const reply = await removeSave(world, id).catch(() => null);
    setIsBusy(false);
    if (reply?.ok) setSaves(reply.saves);
    else editor.notify(reply?.message ?? "Не вдалося видалити збереження. Спробуйте ще раз.", true);
  };
  if (saves === "loading") return <p role="status" className="flex min-h-11 items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden />Відкриваємо список…</p>;
  if (saves === "failed") return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
      <p className="flex-1 basis-40">Список збережень зараз не відкрився. Чернетка ціла.</p>
      <PanelButton onClick={() => { setSaves("loading"); void loadSaves(world, setSaves); }}>Спробувати ще раз</PanelButton>
    </div>
  );
  return (
    <>
      <SaveForm saves={saves} isBusy={isBusy} setIsBusy={setIsBusy} onSaved={setSaves} />
      <ul>
        {saves.map((save) => <StoredRow key={save.id} stored={{ kind: "save", id: save.id }} label={save.label} createdAt={save.createdAt} isBusy={isBusy} onRestore={onRestore} onRemove={() => void remove(save)} />)}
      </ul>
    </>
  );
}

function SaveForm({ saves, isBusy, setIsBusy, onSaved }: { saves: readonly WorldSave[]; isBusy: boolean; setIsBusy: (isBusy: boolean) => void; onSaved: (saves: WorldSave[]) => void }) {
  const editor = useEditor();
  const [label, setLabel] = useState("");
  if (saves.length >= SAVE_LIMITS.perWorld) return <p className="text-sm text-slate-300">Тут уже {SAVE_LIMITS.perWorld} збережень, більше не вміститься. Щоб зберегти нове, видаліть непотрібне.</p>;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!label.trim() || isBusy) return;
    setIsBusy(true);
    const reply = await editor.sync.keepVersion(label.trim());
    setIsBusy(false);
    if (!reply.ok) return editor.notify(reply.message, true);
    onSaved(reply.saves);
    setLabel("");
    editor.notify(`Збережено «${label.trim()}». Гравці цього не бачать.`);
  };
  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-wrap gap-2">
      <Input aria-label="Назва збереження" placeholder="Перед перебудовою вежі" maxLength={SAVE_LIMITS.label} autoComplete="off" value={label} onChange={(event) => setLabel(event.target.value)} className="h-11 min-w-0 flex-1 basis-56 rounded-xl border-white/10 bg-slate-950/60 text-slate-100" />
      <button type="submit" disabled={isBusy || !label.trim()} className="flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm ring-1 ring-inset ring-white/10 hover:bg-white/10 disabled:opacity-40">
        {isBusy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden /> : <BookmarkPlus className="h-4 w-4" aria-hidden />}Зберегти
      </button>
    </form>
  );
}

type StoredRowProps = { stored: StoredWorld; label: string; createdAt: string; isCurrent?: boolean; isBusy: boolean; onRestore: RestoreStored; onRemove?: () => void };

function StoredRow({ stored, label, createdAt, isCurrent, isBusy, onRestore, onRemove }: StoredRowProps) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li>
      <div className="flex items-center gap-1 text-sm text-slate-300">
        <button type="button" aria-expanded={isOpen} title="Порівняти з чернеткою" onClick={() => setIsOpen(!isOpen)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 pr-2 text-left hover:bg-white/10">
          <ChevronDown className={cn("h-4 w-4 shrink-0", isOpen && "rotate-180")} aria-hidden />
          <span className="min-w-0">
            <span className="block text-slate-200 [overflow-wrap:anywhere]">{label}</span>
            <span className="block text-xs text-slate-400">{new Date(createdAt).toLocaleString("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{isCurrent ? <span className="text-gold-200">, зараз у гравців</span> : null}</span>
          </span>
        </button>
        <PanelButton icon={History} isDisabled={isBusy} onClick={() => void onRestore(stored, label)}>Повернути</PanelButton>
      </div>
      {isOpen ? (
        <div className="space-y-2 pb-2 pl-6">
          <StoredChanges stored={stored} />
          {onRemove ? <PanelButton icon={Trash2} tone="danger" isDisabled={isBusy} onClick={onRemove}>Видалити збереження</PanelButton> : null}
        </div>
      ) : null}
    </li>
  );
}

function StoredChanges({ stored: { kind, id } }: { stored: StoredWorld }) {
  const { world } = useEditor().session.context;
  const draft = useEditorState((state) => state.document);
  const [kept, setKept] = useState<WorldDocument | "loading" | "failed">("loading");
  useEffect(() => {
    let isShown = true;
    const settle = (next: WorldDocument | "failed") => { if (isShown) setKept(next); };
    readStoredWorld(world, { kind, id }).then(settle, () => settle("failed"));
    return () => { isShown = false; };
  }, [world, kind, id]);
  const changes = useMemo(() => (typeof kept === "string" ? null : compareWorlds(kept, draft)), [kept, draft]);
  if (kept === "failed") return <p role="status" className="text-sm text-rose-200">Не вдалося відкрити цю версію. Згорніть і розгорніть її ще раз.</p>;
  if (!changes) return <p role="status" className="text-sm text-slate-400">Порівнюємо…</p>;
  return (
    <>
      <p className="text-xs text-slate-400">Що відтоді змінилося в чернетці</p>
      <ChangeList changes={changes} sameText="Чернетка точно така сама." />
    </>
  );
}
