"use client";

import { ChevronDown, Eye, EyeOff, Focus, Layers, Lock, LockOpen, Pencil, Stamp, Trash2, VenetianMask } from "lucide-react";
import { type MouseEvent, useDeferredValue, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { listLevelNodes } from "@/rules/world3d/edit/dependents";
import { setNodeField } from "@/rules/world3d/edit/transform";
import type { WorldNode } from "@/rules/world3d/nodes";
import { changeNodes, renameGroup, startPreset } from "../editor-actions";
import { KIND_NAMES, nameNode } from "../editor-names";
import { removeLevel } from "../editor-removal";
import { showOnly } from "../shown-nodes";
import { ACTIVE, IconButton, SearchField, TextField } from "./fields";
import { GROUP_ICON, KIND_ICONS } from "./tool-list";
import { useEditor, useEditorState } from "./use-editor";

const ROWS_SHOWN = 60;
const NO_GROUP = "Без групи";
const ROW = "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl py-1 text-left text-sm hover:bg-white/10";
const ACTION = "text-slate-400 [@container(min-width:40rem)]:w-9";

const DOUBLE_CLICK_MS = 400;

/// Дії відкриваються під рядком, часто вже за краєм панелі. Одразу гортати не можна: друге натискання подвійного влучило б у «Сховати».
const scrollToActions = (row: Element | null) => setTimeout(() => row?.nextElementSibling?.scrollIntoView?.({ block: "nearest" }), DOUBLE_CLICK_MS);

const listTokens = (text: string) => ` ${text.toLocaleLowerCase("uk").match(/[\p{L}\p{N}]+/gu)?.join(" ") ?? ""} `;

/// «Кімната 1» стоїть перед «Кімната 10»: спершу цілі слова, потім решта збігів за назвою.
export function listBranches(nodes: readonly WorldNode[], wanted: string): { group: string | null; nodes: WorldNode[] }[] {
  const words = wanted.toLocaleLowerCase("uk").split(/\s+/).filter(Boolean);
  const phrase = listTokens(wanted);
  const branches = new Map<string | null, WorldNode[]>(), exact = new Set<WorldNode>();
  for (const node of nodes) {
    const name = `${nameNode(node)} ${KIND_NAMES[node.kind]} ${node.group ?? ""}`, text = name.toLocaleLowerCase("uk");
    if (!words.every((word) => text.includes(word))) continue;
    /// Плитки землі — не обʼєкти: їх міняє «Рельєф», а в списку вони лише однакові «Земля». Пошук їх знаходить.
    if (!words.length && node.kind === "terrain") continue;
    if (words.length && listTokens(name).includes(phrase)) exact.add(node);
    branches.set(node.group ?? null, [...(branches.get(node.group ?? null) ?? []), node]);
  }
  const compare = (a: string | null, b: string | null) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b, "uk", { numeric: true }));
  const rank = (node: WorldNode) => (exact.has(node) ? 0 : 1);
  return [...branches]
    .map(([group, members]) => ({ group, nodes: words.length ? members.toSorted((a, b) => rank(a) - rank(b) || compare(nameNode(a), nameNode(b))) : members }))
    .sort((a, b) => rank(a.nodes[0]) - rank(b.nodes[0]) || compare(a.group, b.group));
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
      {hidden.size ? <button type="button" onClick={() => editor.changeShown({ hidden: new Set() })} className="min-h-11 text-left text-sm text-gold-200 hover:underline">Показати все, що сховано в редакторі ({hidden.size})</button> : null}
      {search ? null : <LevelRows />}
      {branches.length ? branches.map((branch) => <Branch key={branch.group ?? NO_GROUP} {...branch} isFound={!!search} />) : <p className="py-2 text-sm text-slate-400">{search ? "Нічого не знайдено." : "Сцена порожня. Почніть з інструмента «Кімната»."}</p>}
    </div>
  );
}

function RowName({ children, isWhole }: { children: string; isWhole?: boolean }) {
  return <span title={children} className={cn("min-w-0 leading-tight [overflow-wrap:anywhere]", !isWhole && "line-clamp-2")}>{children}</span>;
}

/// Поверхи йдуть окремо від будівель: на одному поверсі може стояти кілька хат.
function LevelRows() {
  const editor = useEditor();
  const document = useEditorState((state) => state.document);
  const floors = useMemo(() => [...document.settings.levels].reverse().map((level) => ({ level, nodes: listLevelNodes(document, level) })), [document]);
  if (!floors.length) return null;
  return (
    <ul aria-label="Поверхи">
      {floors.map(({ level, level: { id, name }, nodes }) => (
        <li key={id} className="flex items-center">
          <button type="button" onClick={() => { editor.select(nodes.map((node) => node.id)); editor.focusOn(nodes); }} className={cn(ROW, "px-2 text-slate-100")}>
            <Layers className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
            <RowName>{name}</RowName>
            <span className="shrink-0 text-xs tabular-nums text-slate-400">{nodes.length}</span>
          </button>
          <IsolateButton name={name} nodes={nodes} />
          <IconButton icon={Trash2} label={`Видалити поверх «${name}»`} onClick={() => removeLevel(editor, level)} className={cn(ACTION, "text-rose-200")} />
        </li>
      ))}
    </ul>
  );
}

function IsolateButton({ name, nodes }: { name: string; nodes: readonly WorldNode[] }) {
  const editor = useEditor();
  const isOn = useEditorState((state) => state.isolation?.name === name);
  return <IconButton icon={Focus} label={`${isOn ? "Показати все, а не лише" : "Показати лише"}: ${name}`} isOn={isOn} isDisabled={!nodes.length} onClick={() => (isOn ? editor.changeShown({ isolation: null }) : showOnly(editor, name, nodes))} className={ACTION} />;
}

function Branch({ group, nodes, isFound }: { group: string | null; nodes: WorldNode[]; isFound: boolean }) {
  const editor = useEditor();
  const [isOpen, setIsOpen] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [limit, setLimit] = useState(ROWS_SHOWN);
  const isShown = isOpen || isFound;
  const isChosen = useEditorState(({ selection }) => selection.length >= nodes.length && nodes.every(({ id }) => selection.includes(id)));
  const isActing = isChosen || (isOpen && !isFound), name = group ?? NO_GROUP;
  const selectAll = (event: MouseEvent<HTMLElement>) => {
    editor.select(nodes.map(({ id }) => id));
    editor.focusOn(nodes);
    scrollToActions(event.currentTarget.parentElement);
  };
  return (
    <section aria-label={name}>
      <div className="flex items-center">
        <button type="button" aria-expanded={isShown} aria-label={`${isShown ? "Згорнути" : "Розгорнути"} «${name}»`} onClick={() => setIsOpen(!isOpen)} className="grid h-11 w-11 shrink-0 [@container(min-width:40rem)]:w-8 place-items-center rounded-xl text-slate-400 hover:bg-white/10"><ChevronDown className={cn("h-4 w-4", !isShown && "-rotate-90")} aria-hidden /></button>
        <button type="button" onClick={group || isFound ? selectAll : () => setIsOpen(!isOpen)} className={cn(ROW, "px-1 text-slate-100")}>
          <GROUP_ICON className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <RowName>{name}</RowName>
          <span className="shrink-0 text-xs tabular-nums text-slate-400">{nodes.length}</span>
          <StateMarks nodes={nodes} />
        </button>
      </div>
      {isActing ? (
        <div role="group" aria-label={`Дії: ${name}`} className="flex flex-wrap pb-1">
          <IsolateButton name={name} nodes={nodes} />
          <NodeFlags nodes={nodes} name={name} />
          {group ? <IconButton icon={Pencil} label={`Перейменувати: ${group}`} isOn={isRenaming} onClick={() => setIsRenaming(!isRenaming)} className={ACTION} /> : null}
          {group ? <IconButton icon={Stamp} label={`Поставити копію: ${group}`} onClick={() => startPreset(editor, group)} className={ACTION} /> : null}
        </div>
      ) : null}
      {group && isRenaming && isActing ? <div className="pb-1 pl-8"><TextField isLabelHidden label="Нова назва групи" value={group} onCommit={(next) => { renameGroup(editor, group, next); setIsRenaming(false); }} /></div> : null}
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
  const isOnlyChosen = useEditorState((state) => state.selection.length === 1 && state.selection[0] === node.id);
  const Icon = KIND_ICONS[node.kind], name = nameNode(node);
  return (
    <li>
      <button
        type="button" aria-pressed={isChosen} onDoubleClick={() => editor.focusOn([node])}
        onClick={(event) => {
          if (editor.state.tool !== "select") editor.chooseTool("select");
          const { selection } = editor.state;
          const isAdding = event.shiftKey || event.metaKey || event.ctrlKey;
          editor.select(!isAdding ? [node.id] : isChosen ? selection.filter((id) => id !== node.id) : [...selection, node.id]);
          editor.store.setState({ panel: "tree" });
          scrollToActions(event.currentTarget);
        }}
        className={cn(ROW, "w-full px-2 text-slate-300", isChosen && ACTIVE)}
      >
        <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <RowName isWhole={isOnlyChosen}>{name}</RowName>
        <StateMarks nodes={[node]} />
      </button>
      {isOnlyChosen ? <div role="group" aria-label={`Дії: ${name}`} className="flex"><NodeFlags nodes={[node]} name={name} /></div> : null}
    </li>
  );
}

function StateMarks({ nodes }: { nodes: readonly WorldNode[] }) {
  const isHidden = useEditorState(({ hidden }) => nodes.every(({ id }) => hidden.has(id)));
  const marks = [
    { isOn: isHidden, icon: EyeOff, text: "сховано в редакторі" },
    { isOn: nodes.every((node) => node.isLocked), icon: Lock, text: "замкнено" },
    { isOn: nodes.every((node) => node.isSecret), icon: VenetianMask, text: "сховано від гравців" },
  ].filter(({ isOn }) => isOn);
  if (!marks.length) return null;
  return (
    <span className="ml-auto flex shrink-0 gap-1 text-gold-200">
      {marks.map(({ icon: Icon, text }) => <span key={text} title={text}><Icon className="h-4 w-4" aria-hidden /><span className="sr-only">, {text}</span></span>)}
    </span>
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
    editor.changeShown({ hidden: next });
  };
  return (
    <>
      <IconButton icon={isHidden ? EyeOff : Eye} label={`${isHidden ? "Показати" : "Сховати"} в редакторі: ${name}`} isOn={isHidden} onClick={toggleHidden} className={ACTION} />
      <IconButton icon={isLocked ? Lock : LockOpen} label={`${isLocked ? "Відімкнути" : "Замкнути від змін"}: ${name}`} isOn={isLocked} onClick={() => changeNodes(editor, "Замок", nodes, (node) => setNodeField(node, "isLocked", !isLocked))} className={ACTION} />
      <IconButton icon={VenetianMask} label={`${isSecret ? "Відкрити гравцям" : "Сховати від гравців"}: ${name}`} isOn={isSecret} onClick={() => changeNodes(editor, "Видимість для гравців", nodes, (node) => setNodeField(node, "isSecret", !isSecret))} className={ACTION} />
    </>
  );
}
