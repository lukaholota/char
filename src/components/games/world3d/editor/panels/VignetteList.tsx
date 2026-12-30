import { HALL } from "@/rules/world3d/edit/furnish-hall";
import { HOMESTEAD } from "@/rules/world3d/edit/homestead";
import { VIGNETTE_IDS, VIGNETTES, type VignetteId } from "@/rules/world3d/edit/vignette-sets";
import { findPreviewUrl } from "@/rules/world3d/preview-url";
import { startVignette } from "../editor-actions";
import { PanelPart } from "./fields";
import { PresetRow } from "./PresetRow";
import { useEditor } from "./use-editor";

const NOTES: Record<VignetteId, string> = {
  firewood: "Дрова, колоди й пеньки: до двору чи узлісся",
  camp: "Багаття, спальники чи намети й припаси",
  lostCart: "Віз, розкидана поклажа й колія: слід для пригоди",
  millYard: "Віз, мішки з борошном і жорно",
  dugOut: "Вагонетка чи тачка, каміння й кайла для печери",
  setTable: "Стіл із їжею та сидіння довкола",
  storeCorner: "Ящики, бочки й мішки під стіною",
};

/// Готові групи речей: кожна наступна складена трохи інакше.
export function VignetteList() {
  const editor = useEditor();
  return (
    <PanelPart title="Сценки">
      <ul>
        <PresetRow name="Хата з двором" note="Житло з подвірʼям, щоразу інше" picture={findPreviewUrl("set", HOMESTEAD)} onTake={() => startVignette(editor, HOMESTEAD)} />
        <PresetRow name="Наповнити залу" note="Столи, вогнище й шинквас у порожню кімнату" picture={findPreviewUrl("set", HALL)} onTake={() => startVignette(editor, HALL)} />
        {VIGNETTE_IDS.map((id) => <PresetRow key={id} name={VIGNETTES[id].name} note={NOTES[id]} picture={findPreviewUrl("set", id)} onTake={() => startVignette(editor, id)} />)}
      </ul>
    </PanelPart>
  );
}
