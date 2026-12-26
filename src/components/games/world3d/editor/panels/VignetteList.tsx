import { HALL } from "@/rules/world3d/edit/furnish-hall";
import { HOMESTEAD } from "@/rules/world3d/edit/homestead";
import { VIGNETTE_IDS, VIGNETTES, type VignettePlace } from "@/rules/world3d/edit/vignette-sets";
import { startVignette } from "../editor-actions";
import { PanelPart } from "./fields";
import { PresetRow } from "./PresetRow";
import { useEditor } from "./use-editor";

const PLACE_NAMES: Record<VignettePlace, string> = { yard: "двір", wild: "дика місцина", indoor: "у домі", cave: "печера" };

/// Готові групи речей: кожна наступна складена трохи інакше.
export function VignetteList() {
  const editor = useEditor();
  return (
    <PanelPart title="Сценки">
      <ul>
        <PresetRow name="Хата з двором" note="щоразу інша" onTake={() => startVignette(editor, HOMESTEAD)} />
        <PresetRow name="Наповнити залу" note="столи, вогнище, шинквас" onTake={() => startVignette(editor, HALL)} />
        {VIGNETTE_IDS.map((id) => <PresetRow key={id} name={VIGNETTES[id].name} note={PLACE_NAMES[VIGNETTES[id].place]} onTake={() => startVignette(editor, id)} />)}
      </ul>
    </PanelPart>
  );
}
