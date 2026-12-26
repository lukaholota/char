import type { GameSceneListItem } from "@/rules/game-scenes";
import { findNodeBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import { listPullableKeys } from "@/rules/world3d/links";
import { findPassageTarget } from "@/rules/world3d/mechanisms";
import { buildOpeningKey, type WallNode, type WallOpening, type WorldNode, type ZoneNode, type ZoneTrap } from "@/rules/world3d/nodes";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { INK, type EditorInk } from "./editor-ink";
import { nameNode } from "./editor-names";
import type { Patch } from "./look";
import type { WorldEditor } from "./world-editor";

export const OPENING_NAMES: Record<WallOpening["kind"], string> = { door: "Двері", window: "Вікно", arch: "Арка" };

export type Pulled = { key: string; name: string; box: NodeBox };

export const findOpeningBox = (wall: WallNode, opening: WallOpening): NodeBox => ({
  center: placeLocal(wall.at, wall.yaw, [opening.at, opening.sill + opening.height / 2, 0]), size: [opening.width, opening.height, wall.size[2] + 60], yaw: wall.yaw,
});

export function findPulled(nodes: readonly WorldNode[], key: string): Pulled | null {
  const node = nodes.find((known) => listPullableKeys(known).includes(key));
  if (!node) return null;
  if (node.kind !== "wall") return { key, name: nameNode(node), box: findNodeBox(node) };
  const index = node.openings.findIndex(({ id }) => buildOpeningKey(node.id, id) === key);
  const opening = node.openings[index];
  return { key, name: `${OPENING_NAMES[opening.kind]} ${index + 1}${node.name ? `, ${node.name}` : ""}`, box: findOpeningBox(node, opening) };
}

export function listCampaignScenes({ session: { context } }: WorldEditor): readonly GameSceneListItem[] {
  return (context.readView().scenes ?? []).filter(({ id }) => id !== context.world.sceneId);
}
/// У порожню сцену перейти нікуди.
export const listExitScenes = (editor: WorldEditor) => listCampaignScenes(editor).filter(({ hasMap, isWorld }) => hasMap || isWorld);

/// Разом із призначенням зони зникає те, що їй уже не пасує: сервер такої пари не прийме.
export function changeUse({ target, trap }: ZoneNode, use: ZoneNode["use"]): Patch<ZoneNode> {
  const isTargetKept = target && ("scene" in target ? use === "exit" : use === "portal" || use === "descent");
  return { use, target: isTargetKept ? target : undefined, trap: use === "trap" ? trap : undefined };
}

/// Складність і половина шкоди без ряткидка нічого не означають.
export function changeTrap(trap: ZoneTrap, patch: { [Field in keyof ZoneTrap]?: ZoneTrap[Field] | undefined }): ZoneTrap {
  const next = { ...trap, ...patch };
  return Object.fromEntries(Object.entries({
    ...next, dc: next.save && (next.dc ?? 13), isHalfOnSave: next.save && next.damage && next.isHalfOnSave,
  }).filter(([, value]) => value !== undefined)) as ZoneTrap;
}

const findMiddle = ({ center: [x, y, z], size }: NodeBox): Vec3Mm => [x, y + size[1] / 2, z];

/// Куди веде зона і що перемикає важіль: лінія від вибраного до кожної цілі.
export function drawLinks(ink: EditorInk, { document }: WorldEditor, node: WorldNode) {
  const from = findMiddle(findNodeBox(node));
  if (node.kind === "zone") {
    const target = findPassageTarget(node, document.nodes);
    if (target) drawLink(ink, from, findNodeBox(target), nameNode(target));
  }
  if (node.kind !== "prop") return;
  for (const key of node.pulls ?? []) {
    const pulled = findPulled(document.nodes, key);
    if (pulled) drawLink(ink, from, pulled.box, pulled.name);
  }
}

function drawLink(ink: EditorInk, from: Vec3Mm, box: NodeBox, name: string) {
  const to = findMiddle(box);
  ink.line([from, to], { color: INK.good, dash: [8, 6] });
  ink.box(box, { color: INK.good, width: 1.5 });
  ink.label(to, name, INK.good);
}
