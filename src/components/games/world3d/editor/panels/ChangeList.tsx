"use client";

import { ChevronDown, CircleCheck } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { WorldChanges } from "@/rules/world3d/edit/compare-worlds";
import type { WorldNode } from "@/rules/world3d/nodes";
import { countThings, nameNode } from "../editor-names";
import { IconButton } from "./fields";
import { useEditor } from "./use-editor";

const NAMES_SHOWN = 30;

export function ChangeList({ changes: { added, changed, removed, hasSettings }, sameText, onShow }: { changes: WorldChanges; sameText: string; onShow?: (nodes: readonly WorldNode[]) => void }) {
  const editor = useEditor();
  const parts = [["Додано", added], ["Змінено", changed], ["Прибрано", removed]] as const;
  const show = (nodes: readonly WorldNode[]) => {
    onShow?.(nodes);
    editor.focusOn(nodes);
  };
  if (!hasSettings && parts.every(([, nodes]) => !nodes.length)) return <p className="flex items-center gap-2 text-sm text-slate-400"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />{sameText}</p>;
  return (
    <ul className="space-y-0.5 text-sm text-slate-300">
      {parts.map(([label, nodes]) => (nodes.length ? <ChangedNodes key={label} label={label} nodes={nodes} onShow={show} /> : null))}
      {hasSettings ? <li className="px-2 py-2">Змінено час, погоду, поверхи або землю довкола</li> : null}
    </ul>
  );
}

function ChangedNodes({ label, nodes, onShow }: { label: string; nodes: readonly WorldNode[]; onShow: (nodes: readonly WorldNode[]) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <li>
      <div className="flex items-center">
        <button type="button" onClick={() => onShow(nodes)} className="flex min-h-11 min-w-0 flex-1 items-baseline gap-2 rounded-xl px-2 py-2.5 text-left hover:bg-white/10">
          <span className="shrink-0">{label}</span>
          <span className="min-w-0 flex-1 truncate text-slate-400">{nodes.slice(0, 3).map(nameNode).join(", ")}</span>
          {nodes.length > 1 ? <span className="shrink-0 tabular-nums">{countThings(nodes.length)}</span> : null}
        </button>
        {nodes.length > 1 ? <IconButton icon={ChevronDown} label={`${label}: усі назви`} isOn={isOpen} onClick={() => setIsOpen(!isOpen)} className={cn(isOpen && "[&_svg]:rotate-180")} /> : null}
      </div>
      {isOpen ? (
        <ul className="ml-2 border-l border-white/10 pl-1">
          {nodes.slice(0, NAMES_SHOWN).map((node) => <li key={node.id}><button type="button" onClick={() => onShow([node])} className="min-h-11 w-full truncate rounded-xl px-2 text-left hover:bg-white/10">{nameNode(node)}{node.group ? <span className="text-slate-400">, {node.group}</span> : null}</button></li>)}
          {nodes.length > NAMES_SHOWN ? <li className="px-2 py-2 text-slate-400">Ще {countThings(nodes.length - NAMES_SHOWN)}</li> : null}
        </ul>
      ) : null}
    </li>
  );
}
