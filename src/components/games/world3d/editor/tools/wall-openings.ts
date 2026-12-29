import type { WallNode, WallOpening, WorldNode } from "@/rules/world3d/nodes";
import { layDoorTrails } from "@/rules/world3d/edit/door-trails";
import { addOpening, findWallPlace, OPENING_PRESETS, type OpeningPreset } from "@/rules/world3d/edit/openings";
import { snapValue } from "@/rules/world3d/edit/snap";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findOpeningBox } from "../node-links";
import { INK, type EditorInk } from "../editor-ink";
import type { WorldEditor } from "../world-editor";
import { isTerrain } from "./aim";

/// Куди саме торкнулися цієї стіни; у стіни, вибраної з дерева сцени, такої точки немає.
export const findTouched = (editor: WorldEditor, wall: WallNode) => (editor.state.touched?.id === wall.id ? editor.state.touched.point : null);

export type PlannedOpening = { wall: WallNode; opening: WallOpening };

/// Без точки отвір стає посередині стіни. null — стіна низька, коротка або вже зайнята.
export function planOpening(editor: WorldEditor, wall: WallNode, preset: OpeningPreset, point: Vec3Mm | null, isFree: boolean): PlannedOpening | null {
  const place = point ? findWallPlace(wall, point) : 0;
  const added = addOpening(wall, preset, isFree ? place : snapValue(place, toMm(editor.state.stepFeet) / 2), editor.makeId);
  const opening = added?.wall.openings.find(({ id }) => id === added.openingId);
  return added && opening ? { wall: added.wall, opening } : null;
}

export function layTrails(editor: WorldEditor, planned: PlannedOpening): WorldNode[] {
  const { nodes } = editor.document;
  return layDoorTrails(nodes.filter(isTerrain), nodes, [planned]);
}

export function cutOpening(editor: WorldEditor, wall: WallNode, preset: OpeningPreset, point: Vec3Mm | null): boolean {
  const planned = planOpening(editor, wall, preset, point, editor.state.isFree);
  if (!planned) {
    editor.notify("На цій стіні бракує місця для такого отвору.", true);
    return false;
  }
  return editor.commit(OPENING_PRESETS[preset].name, { put: [planned.wall, ...layTrails(editor, planned)] });
}

export const drawPlannedOpening = (ink: EditorInk, { wall, opening }: PlannedOpening) => ink.box(findOpeningBox(wall, opening), { color: INK.warm, width: 3 });
