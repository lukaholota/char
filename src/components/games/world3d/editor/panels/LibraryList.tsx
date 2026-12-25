import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { startStamp } from "../editor-actions";
import { PanelPart } from "./fields";
import { PresetRow } from "./PresetRow";
import { useEditor } from "./use-editor";

export function LibraryList() {
  const editor = useEditor();
  return (
    <PanelPart title="Бібліотека">
      <ul>
        {LIBRARY_ASSEMBLIES.map(({ name, note, build }) => <PresetRow key={name} name={name} note={note} onTake={() => startStamp(editor, build(), `«${name}»`)} />)}
      </ul>
    </PanelPart>
  );
}
