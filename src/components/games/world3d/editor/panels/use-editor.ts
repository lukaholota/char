import { createContext, useContext } from "react";
import { useStore } from "zustand";
import type { EditorState, ToolId, ToolOptions } from "../editor-store";
import type { WorldEditor } from "../world-editor";

export const EditorContext = createContext<WorldEditor | null>(null);

export function useEditor(): WorldEditor {
  const editor = useContext(EditorContext);
  if (!editor) throw new Error("Панель редактора відкрито без редактора");
  return editor;
}

export const useEditorState = <Value,>(select: (state: EditorState) => Value): Value => useStore(useEditor().store, select);

export function useToolOptions<Id extends ToolId>(id: Id): [ToolOptions[Id], (patch: Partial<ToolOptions[Id]>) => void] {
  const editor = useEditor();
  return [useEditorState((state) => state.options[id]), (patch) => editor.setOptions(id, patch)];
}
