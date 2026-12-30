import { findPreviewUrl } from "@/rules/world3d/preview-url";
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
        {LIBRARY_ASSEMBLIES.map(({ id, name, note, build }) => <PresetRow key={id} name={name} note={note} picture={findPreviewUrl("library", id)} onTake={() => startStamp(editor, build(), `«${name}»`)} />)}
      </ul>
    </PanelPart>
  );
}
