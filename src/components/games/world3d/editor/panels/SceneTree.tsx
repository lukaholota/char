"use client";

import { ChevronDown, Eye, EyeOff, Lock, LockOpen, Pencil, Stamp, VenetianMask } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { setNodeField } from "@/rules/world3d/edit/transform";
import type { WorldNode } from "@/rules/world3d/nodes";
import { changeNodes, renameGroup, startPreset } from "../editor-actions";
import { KIND_NAMES, nameNode } from "../editor-names";
import { ACTIVE, IconButton, SearchField, TextField } from "./fields";
import { GROUP_ICON, KIND_ICONS } from "./tool-list";
import { useEditor, useEditorState } from "./use-editor";

const ROWS_SHOWN = 60;
const NO_GROUP = "Без групи";

export function listBranches(nodes: readonly WorldNode[], wanted: string): { group: string | null; nodes: WorldNode[] }[] {
  const words = wanted.toLocaleLowerCase("uk").split(/\s+/).filter(Boolean);
  const branches = new Map<string | null, WorldNode[]>();
  for (const node of nodes) {
    const text = `${nameNode(node)} ${KIND_NAMES[node.kind]} ${node.group ?? ""}`.toLocaleLowerCase("uk");
    if (words.every((word) => text.includes(word))) branches.set(node.group ?? null, [...(branches.get(node.group ?? null) ?? []), node]);
  }
  const compare = (a: string | null, b: string | null) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b, "uk"));
  return [...branches].map(([group, members]) => ({ group, nodes: members })).sort((a, b) => compare(a.group, b.group));
}

export function SceneTree() {
  const editor = useEditor();
  const nodes = useEditorState((state) => state.document.nodes);
  const hidden = useEditorState((state) => state.hidden);
  const [wanted, setWanted] = useState("");
  const search = useDeferredValue(wanted);
  const branches = useMemo(() => listBranches(nodes, search), [nodes, search]);
  return (
    <div className="space-y-2">
      <SearchField label="Знайти в сцені" value={wanted} onChange={setWanted} />
      {hidden.size ? <button type="button" onClick={() => editor.setHidden(new Set())} className="min-h-11 text-left text-sm text-gold-200 hover:underline">Показати все, що сховано в редакторі ({hidden.size})</button> : null}
      {branches.length ? branches.map((branch) => <Branch key={branch.group ?? NO_GROUP} {...branch} isFound={!!search} />) : <p className="py-2 text-sm text-slate-400">{search ? "Нічого не знайдено." : "Сцена порожня. Почніть з інструмента «Кімната»."}</p>}
    </div>
  );
}

function Branch({ group, nodes, isFound }: { group: string | null; nodes: WorldNode[]; isFound: boolean }) {
  const editor = useEditor();
  const [isOpen, setIsOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [limit, setLimit] = useState(ROWS_SHOWN);
  const isShown = isOpen || isFound;
  const selectAll = () => {
    editor.select(nodes.map(({ id }) => id));
    editor.focusOn(nodes);
  };
  return (
    <section aria-label={group ?? NO_GROUP}>
      <div className="flex items-center">
        <button type="button" aria-expanded={isShown} aria-label={`${isShown ? "Згорнути" : "Розгорнути"} «${group ?? NO_GROUP}»`} onClick={() => setIsOpen(!isOpen)} className="grid h-11 w-8 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-white/10"><ChevronDown className={cn("h-4 w-4", !isShown && "-rotate-90")} aria-hidden /></button>
        <button type="button" onClick={group ? selectAll : () => setIsOpen(!isOpen)} className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-1 text-left text-sm text-slate-100 hover:bg-white/10">
          <GROUP_ICON className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <span className="min-w-0 truncate">{group ?? NO_GROUP}</span>
          <span className="shrink-0 text-xs tabular-nums text-slate-400">{nodes.length}</span>
        </button>
        {group ? <IconButton icon={Pencil} label={`Перейменувати «${group}»`} isOn={isRenaming} onClick={() => setIsRenaming(!isRenaming)} className="w-9" /> : null}
        {group ? <IconButton icon={Stamp} label={`Поставити копію «${group}»`} onClick={() => startPreset(editor, group)} className="w-9" /> : null}
        <NodeFlags nodes={nodes} name={group ?? NO_GROUP} />
      </div>
      {group && isRenaming ? <div className="pb-1 pl-8"><TextField isLabelHidden label="Нова назва групи" value={group} onCommit={(name) => { renameGroup(editor, group, name); setIsRenaming(false); }} /></div> : null}
      {isShown ? (
        <ul className="pl-6">
          {nodes.slice(0, limit).map((node) => <NodeRow key={node.id} node={node} />)}
          {nodes.length > limit ? <li><button type="button" onClick={() => setLimit(limit + ROWS_SHOWN)} className="min-h-11 px-2 text-sm text-slate-300 hover:text-white">Показати ще {Math.min(ROWS_SHOWN, nodes.length - limit)}</button></li> : null}
        </ul>
      ) : null}
    </section>
  );
}

function NodeRow({ node }: { node: WorldNode }) {
  const editor = useEditor();
  const isChosen = useEditorState((state) => state.selection.includes(node.id));
  const Icon = KIND_ICONS[node.kind];
  return (
    <li className="flex items-center">
      <button
        type="button" aria-pressed={isChosen} onDoubleClick={() => editor.focusOn([node])}
        onClick={(event) => {
          if (editor.state.tool !== "select") editor.chooseTool("select");
          const { selection } = editor.state;
          const isAdding = event.shiftKey || event.metaKey || event.ctrlKey;
          editor.select(!isAdding ? [node.id] : isChosen ? selection.filter((id) => id !== node.id) : [...selection, node.id]);
          editor.store.setState({ panel: "tree" });
        }}
        className={cn("flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left text-sm text-slate-300 hover:bg-white/10", isChosen && ACTIVE)}
      >
        <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <span className="truncate">{nameNode(node)}</span>
      </button>
      <NodeFlags nodes={[node]} name={nameNode(node)} />
    </li>
  );
}

/// Три різні речі, які легко сплутати: сховати в редакторі, замкнути від змін, сховати від гравців.
function NodeFlags({ nodes, name }: { nodes: readonly WorldNode[]; name: string }) {
  const editor = useEditor();
  const hidden = useEditorState((state) => state.hidden);
  const isHidden = nodes.every(({ id }) => hidden.has(id));
  const isLocked = nodes.every((node) => node.isLocked), isSecret = nodes.every((node) => node.isSecret);
  const toggleHidden = () => {
    const next = new Set(hidden);
    for (const { id } of nodes) {
      if (isHidden) next.delete(id);
      else next.add(id);
    }
    editor.setHidden(next);
  };
  const quiet = "w-9 text-slate-500";
  return (
    <>
      <IconButton icon={isHidden ? EyeOff : Eye} label={`${isHidden ? "Показати" : "Сховати"} в редакторі: ${name}`} isOn={isHidden} onClick={toggleHidden} className={quiet} />
      <IconButton icon={isLocked ? Lock : LockOpen} label={`${isLocked ? "Відімкнути" : "Замкнути від змін"}: ${name}`} isOn={isLocked} onClick={() => changeNodes(editor, "Замок", nodes, (node) => setNodeField(node, "isLocked", !isLocked))} className={quiet} />
      <IconButton icon={VenetianMask} label={`${isSecret ? "Відкрити гравцям" : "Сховати від гравців"}: ${name}`} isOn={isSecret} onClick={() => changeNodes(editor, "Видимість для гравців", nodes, (node) => setNodeField(node, "isSecret", !isSecret))} className={quiet} />
    </>
  );
}
