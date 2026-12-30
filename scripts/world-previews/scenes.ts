import { applyEdits } from "@/rules/world3d/edit/document";
import { furnishHall, HALL } from "@/rules/world3d/edit/furnish-hall";
import { buildHomestead, dressHomestead, HOMESTEAD } from "@/rules/world3d/edit/homestead";
import { buildRoom } from "@/rules/world3d/edit/building";
import { placeAssembly } from "@/rules/world3d/edit/presets";
import { VIGNETTE_IDS, VIGNETTES, type VignettePart } from "@/rules/world3d/edit/vignette-sets";
import type { WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import type { PreviewKind } from "@/rules/world3d/preview-url";
import { WORLD_TEMPLATES } from "@/rules/world3d/template-names";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

/// shown — те, що має влізти в кадр; floor — точка всередині будинку, щоб дах і ближні стіни розкрились.
export type PreviewScene = { kind: PreviewKind; id: string; build: () => { document: WorldDocument; shown: readonly WorldNode[] } };

let serial = 0;
const makeId = (kind: string) => `preview-${kind}-${(serial += 1)}`;
const openGround = () => buildWorldFromTemplate("empty");
const addToGround = (nodes: WorldNode[]) => {
  const ground = openGround();
  return { document: applyEdits(ground, { put: nodes }), shown: nodes };
};

export const PREVIEW_SCENES: readonly PreviewScene[] = [
  ...WORLD_TEMPLATES.map((id): PreviewScene => ({
    kind: "map", id,
    build: () => {
      const document = buildWorldFromTemplate(id);
      return { document, shown: document.nodes };
    },
  })),
  ...LIBRARY_ASSEMBLIES.map(({ id, build }): PreviewScene => ({
    kind: "library", id,
    build: () => {
      const ground = openGround();
      const { put = [], settings } = placeAssembly(ground, build(), [0, 0, 0], makeId);
      return { document: applyEdits(ground, { put, settings }), shown: put };
    },
  })),
  ...VIGNETTE_IDS.map((id): PreviewScene => ({
    kind: "set", id,
    build: () => addToGround((VIGNETTES[id].variants[0].parts as readonly VignettePart[]).map((part) => ({
      id: makeId("prop"), kind: "prop", model: part.model, at: [part.at[0], part.above ?? 0, part.at[1]], yaw: part.yaw, scale: part.scale ?? 1,
    }))),
  })),
  {
    kind: "set", id: HOMESTEAD,
    build: () => {
      const ground = openGround();
      const house = buildHomestead(ground, { at: [0, 0, 0], yaw: 0, seed: 3, group: "Хата з двором" }, makeId);
      if (!("edits" in house)) throw new Error(house.advice);
      const built = applyEdits(ground, house.edits);
      const things = dressHomestead(built, house, makeId);
      return { document: applyEdits(built, { put: things }), shown: [...(house.edits.put ?? []), ...things] };
    },
  },
  {
    kind: "set", id: HALL,
    build: () => {
      const ground = openGround();
      const room = buildRoom(ground, { outline: [[-6000, -4500], [6000, -4500], [6000, 4500], [-6000, 4500]], y: 0, walls: { height: 3000, thickness: 300, material: "timber" }, floor: "planks", name: "Зала", group: "Зала" }, makeId);
      const built = applyEdits(ground, room);
      const hall = furnishHall(built.nodes, { at: [0, 100, 0], seed: 3, nameGroup: (name) => name, findHook: () => null }, makeId);
      if (!("nodes" in hall)) throw new Error(hall.advice);
      return { document: applyEdits(built, { put: hall.nodes }), shown: [...(room.put ?? []), ...hall.nodes] };
    },
  },
];
