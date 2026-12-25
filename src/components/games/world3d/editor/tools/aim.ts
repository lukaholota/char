import type { WorldNode } from "@/rules/world3d/nodes";
import { findBuildingZone } from "@/rules/world3d/edit/building";
import { snapDirection, type Snapped } from "@/rules/world3d/edit/snap";
import type { NodeMarks } from "@/rules/world3d/edit/walls";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { INK, type EditorInk } from "../editor-ink";
import type { Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";

/// Перша точка задає висоту, решта лягає на ту саму площину: план рівний і на схилі.
export function findAim(editor: WorldEditor, spot: ScreenSpot, { isShift, isAlt }: Grip, from?: Vec3Mm): Snapped | null {
  const raw = from ? editor.eye.findOnPlane(spot, from[1]) : editor.findPlace(spot);
  if (!raw) return null;
  const snapped = snapFlat(editor, raw, isAlt, from);
  return from && isShift ? { kind: "line", point: snapDirection(from, snapped.point, editor.state.yawStep) } : snapped;
}

/// Прилипає лише в плані: висота лишається тією, на яку дивилися.
export function snapFlat(editor: WorldEditor, raw: Vec3Mm, isFree: boolean, from?: Vec3Mm): Snapped {
  const { point, ...snapped } = editor.snap(raw, { from, isFree });
  return { ...snapped, point: [point[0], raw[1], point[2]] };
}

export function drawAim(ink: EditorInk, editor: WorldEditor, aim: Snapped) {
  const spot = editor.eye.toScreen(aim.point);
  if (spot) ink.handle(spot, "dot", aim.kind === "anchor", aim.kind === "anchor" ? INK.good : aim.kind === "line" ? INK.warm : INK.main);
}

/// Нове в будівлі стає її частиною: переїде й зникне разом із нею.
export function findMarks(editor: WorldEditor, point: Vec3Mm): NodeMarks {
  const { nodes, settings } = editor.document;
  const group = findBuildingZone(nodes, point)?.group;
  const level = settings.levels.find(({ fromMm, toMm }) => point[1] >= fromMm && point[1] < toMm)?.id;
  return { ...(group && { group }), ...(group && level && { level }) };
}

export const isTerrain = (node: WorldNode): node is Extract<WorldNode, { kind: "terrain" }> => node.kind === "terrain";

/// Де ставити те, що задали числами, а не дотиком.
export function findScreenCenter(editor: WorldEditor): Vec3Mm {
  const { left, top, width, height } = editor.findFreeArea();
  return editor.findPlace({ x: left + width / 2, y: top + height / 2 }) ?? [0, 0, 0];
}

const NEAR_MM = 500;

export function isOnTerrain(editor: WorldEditor, [x, y, z]: Vec3Mm): boolean {
  const [under] = editor.session.stage.space.listSurfaces(x, z).filter((surface) => Math.abs(surface.y - y) < NEAR_MM).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y));
  return !!under && editor.findNode(under.supportId)?.kind === "terrain";
}

/// Настил, міст чи інша стіна: нове стоїть на них, а не на землі під ними.
export const isOnBuilt = (editor: WorldEditor, [x, y, z]: Vec3Mm): boolean =>
  editor.session.stage.space.listSurfaces(x, z).some((surface) => Math.abs(surface.y - y) < NEAR_MM && editor.findNode(surface.supportId)?.kind !== "terrain");
