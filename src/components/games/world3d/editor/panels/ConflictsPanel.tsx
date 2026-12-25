"use client";

import { useEffect } from "react";
import { isSameValue } from "@/rules/world3d/edit/document";
import type { NodeConflict } from "@/rules/world3d/edit/draft-edits";
import type { WorldNode } from "@/rules/world3d/nodes";
import { nameNode } from "../editor-names";
import { PanelButton, PanelPart } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

const FIELD_NAMES: Record<string, string> = {
  at: "місце", yaw: "поворот", size: "розмір", material: "матеріал", openings: "отвори", holes: "прорізи", name: "назва", group: "група", level: "поверх", isSecret: "видимість", isLocked: "замок",
  heights: "рельєф", paint: "покриття", style: "вигляд", shape: "форма", model: "предмет", scale: "масштаб", tint: "колір", color: "колір", power: "яскравість", reach: "дальність", use: "призначення",
};
export function listDifferences(mine: WorldNode, theirs: WorldNode): string[] {
  const [a, b] = [mine, theirs] as unknown as Record<string, unknown>[];
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((field) => !isSameValue(a[field], b[field]));
  return [...new Set(fields.map((field) => FIELD_NAMES[field] ?? "інші властивості"))];
}

export function ConflictsPanel() {
  const editor = useEditor();
  const conflicts = useEditorState((state) => state.conflicts);
  const settingsConflict = useEditorState((state) => state.settingsConflict);
  useEffect(() => () => editor.showGesture(null), [editor]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">Те саме тим часом змінили в іншій вкладці або інший майстер. Нічого не перезаписано: виберіть, що лишити.</p>
      {conflicts.map((conflict) => <ConflictPart key={conflict.id} conflict={conflict} />)}
      {settingsConflict ? (
        <PanelPart title="Час, погода й земля">
          <div className="grid grid-cols-2 gap-2">
            <PanelButton onClick={() => editor.sync.resolveSettings("mine")}>Лишити моє</PanelButton>
            <PanelButton onClick={() => editor.sync.resolveSettings("theirs")}>Взяти їхнє</PanelButton>
          </div>
        </PanelPart>
      ) : null}
      {!conflicts.length && !settingsConflict ? <p role="status" className="text-sm text-slate-300">Усі розбіжності розвʼязано.</p> : null}
    </div>
  );
}

function ConflictPart({ conflict: { id, mine: known, theirs } }: { conflict: NodeConflict }) {
  const editor = useEditor();
  const mine = useEditorState((state) => state.document.nodes.find((node) => node.id === id)) ?? null;
  const node = mine ?? theirs ?? known;
  if (!node) return null;
  const settle = (choice: "mine" | "theirs" | "both") => {
    editor.showGesture(null);
    editor.sync.resolve(id, choice, editor.makeId(node.kind));
  };
  const story = !mine ? "Тут цей обʼєкт видалено, а в чернетці його змінили." : !theirs ? "Тут цей обʼєкт змінено, а з чернетки його видалили." : `Різняться: ${listDifferences(mine, theirs).join(", ")}.`;
  const preview = (isTheirs: boolean) => {
    editor.focusOn([node]);
    editor.showGesture(!isTheirs ? null : theirs ? { put: [theirs] } : { remove: [id] });
  };
  return (
    <PanelPart title={nameNode(node)}>
      <p className="text-sm text-slate-300">{story}</p>
      <div className="grid grid-cols-2 gap-2">
        <PanelButton onClick={() => preview(false)}>Показати моє</PanelButton>
        <PanelButton onClick={() => preview(true)}>Показати їхнє</PanelButton>
        <PanelButton tone="main" onClick={() => settle("mine")}>Лишити моє</PanelButton>
        <PanelButton tone="main" onClick={() => settle("theirs")}>Взяти їхнє</PanelButton>
      </div>
      {mine && theirs ? <div className="grid"><PanelButton onClick={() => settle("both")}>Лишити обидва</PanelButton></div> : null}
    </PanelPart>
  );
}
