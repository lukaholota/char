import type { WorldNode } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import { findPropSpec, type PropModel } from "@/rules/world3d/props";
import { findBuildingZone } from "@/rules/world3d/edit/building";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { snapDirection, type Snapped } from "@/rules/world3d/edit/snap";
import { keepOnGround } from "@/rules/world3d/edit/terrain-brush";
import type { NodeMarks } from "@/rules/world3d/edit/walls";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { INK, type EditorInk } from "../editor-ink";
import type { Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";

/// Перша точка задає висоту, решта лягає на ту саму площину: план рівний і на схилі.
export function findAim(editor: WorldEditor, spot: ScreenSpot, { isShift, isAlt }: Grip, from?: Vec3Mm, ignored?: ReadonlySet<string>): Snapped | null {
  const raw = from ? editor.eye.findOnPlane(spot, from[1]) : editor.findPlace(spot, ignored);
  if (!raw) return null;
  const snapped = snapFlat(editor, raw, isAlt, from);
  return from && isShift ? { kind: "line", point: snapDirection(from, snapped.point, editor.state.yawStep) } : snapped;
}

/// Те, що ставлять одним дотиком, стоїть на землі саме там, куди його підсунула сітка.
export function findStand(editor: WorldEditor, spot: ScreenSpot, isFree: boolean, ignored?: ReadonlySet<string>): Vec3Mm | null {
  const raw = editor.findPlace(spot, ignored);
  return raw && seatOnGround(editor, raw, snapFlat(editor, raw, isFree).point);
}

export const seatOnGround = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => keepOnGround(editor.document.nodes.filter(isTerrain), from, to);

const LEAST_FOOTING = 0.9;

/// Менший бік того, чим річ стоїть на опорі.
export function findFooting(node: WorldNode): number {
  const { size: [width, , depth] } = findNodeBox(node);
  return Math.min(width, depth);
}

/// На балці чи на верху стіни стоїть лише те, що там уміститься: стіл лягає на підлогу під ними.
export function listNarrowSupports(editor: WorldEditor, spot: ScreenSpot, footing: number, ignored: ReadonlySet<string> = new Set()): ReadonlySet<string> {
  const narrow = new Set(ignored);
  for (;;) {
    const place = editor.findPlace(spot, narrow);
    const support = place && editor.session.stage.space.listSurfaces(place[0], place[2]).find(({ y, supportId }) => !narrow.has(supportId) && Math.abs(y - place[1]) <= 1);
    const node = support && editor.findNode(support.supportId);
    if (!node || (node.kind !== "block" && node.kind !== "wall") || Math.min(node.size[0], node.size[2]) >= footing * LEAST_FOOTING) return narrow;
    narrow.add(node.id);
  }
}

/// Прилипає лише в плані: висота лишається тією, на яку дивилися.
export function snapFlat(editor: WorldEditor, raw: Vec3Mm, isFree: boolean, from?: Vec3Mm): Snapped {
  const { point, ...snapped } = editor.snap(raw, { from, isFree });
  return { ...snapped, point: [point[0], raw[1], point[2]] };
}

const TABLETOPS: ReadonlySet<string> = new Set<PropModel>(["table", "roundTable", "desk", "workbench", "counter", "barrel", "crate", "chest", "altar", "sarcophagus", "stump", "millstone"]);
const TABLE_THING_MM = 650;
const FLAT_TOP_MM = 100;

export function isTableThing(node: WorldNode): boolean {
  if (node.kind === "light") return node.style === "candle" || node.style === "crystal" || node.style === "lantern";
  const spec = node.kind === "prop" ? findPropSpec(node.model) : null;
  return node.kind === "prop" && spec?.body === "none" && spec.category !== "furniture" && findPropSize(node).every((side) => side <= TABLE_THING_MM);
}

/// Стіл не є підлогою для тіл, тож звичайний пошук поверхні провалює глек під нього. Сітка на стільниці завелика: точка лишається під курсором.
export function findTabletop(editor: WorldEditor, spot: ScreenSpot, ignored?: ReadonlySet<string>): Vec3Mm | null {
  const pick = editor.eye.listPicks(spot, editor.shownNodes).find(({ id }) => !ignored?.has(id));
  const node = pick && editor.findNode(pick.id);
  if (!pick || node?.kind !== "prop" || !TABLETOPS.has(node.model)) return null;
  const { center, size } = findNodeBox(node);
  const top = Math.round(center[1] + size[1] / 2);
  return pick.point[1] > top - FLAT_TOP_MM ? [Math.round(pick.point[0]), top, Math.round(pick.point[2])] : null;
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
