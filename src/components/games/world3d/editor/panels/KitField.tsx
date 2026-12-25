import { ARCHITECTURE_KIT_IDS, ARCHITECTURE_KITS, type ArchitectureKitId } from "@/rules/world3d/edit/kits";
import { Segmented } from "../../../MapToolbar";
import type { WorldEditor } from "../world-editor";
import type { ToolOptions } from "../editor-store";
import { useEditor, useEditorState } from "./use-editor";

/// Один вибір узгоджує матеріали стін, підлог, даху й сходів; окремі поля нижче лишаються для винятків.
export function KitField() {
  const editor = useEditor();
  const current = useEditorState((state) => findKit(state.options));
  return <Segmented label="Архітектура" value={current ?? ""} options={ARCHITECTURE_KIT_IDS.map((value) => ({ value: value as ArchitectureKitId | "", label: ARCHITECTURE_KITS[value].name }))} onChange={(kit) => kit && applyKit(editor, kit)} />;
}

export function findKit({ wall, building, stairs }: ToolOptions): ArchitectureKitId | null {
  return ARCHITECTURE_KIT_IDS.find((id) => {
    const kit = ARCHITECTURE_KITS[id];
    return wall.material === kit.wall.material && wall.trim === kit.wall.trim && wall.thickness === kit.wall.thickness && building.floor === kit.storey && building.roof === kit.roof.shape && building.roofMaterial === kit.roof.material && stairs.material === kit.stairs;
  }) ?? null;
}

export function applyKit(editor: WorldEditor, id: ArchitectureKitId) {
  const { wall, floor, storey, roof, stairs } = ARCHITECTURE_KITS[id];
  editor.setOptions("wall", wall);
  if (editor.state.options.room.floor !== "none") editor.setOptions("room", { floor });
  editor.setOptions("building", { floor: storey, roof: roof.shape, roofMaterial: roof.material });
  editor.setOptions("slab", { material: storey });
  editor.setOptions("stairs", { material: stairs });
}
