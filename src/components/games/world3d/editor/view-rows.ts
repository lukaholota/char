import { buildSiteImageUrl } from "@/lib/media-url";
import { buildLevelFile, buildRoomAssetUrl } from "@/rules/world3d/assets/asset-address";
import { findActorBody } from "@/rules/world3d/actor-body";
import { inspectWorld } from "@/rules/world3d/inspect";
import { isLightOn, WORLD_LIMITS, type AssetNode, type LightNode, type PropNode, type WorldNode } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";
import { buildLightReader, listShiningLamps } from "@/rules/world3d/sight/light";
import { buildWorldSight } from "@/rules/world3d/sight/sight";
import type { Vec3Mm } from "@/rules/world3d/units";
import { PROP_DRAWS } from "../draw-props";
import { findPackedModel } from "../prop-models";
import { countWords, formatExactFeet, KIND_NAMES, nameNode } from "./editor-names";
import { buildThingTest, type ViewMode } from "./scene-view";
import type { WorldEditor } from "./world-editor";

/// Рядок веде камеру до nodeIds або до точки at; без них це лише число.
export type ViewRow = { text: string; isProblem?: boolean; nodeIds?: readonly string[]; at?: Vec3Mm };

const LISTERS: Record<ViewMode, (editor: WorldEditor) => ViewRow[]> = { light: listLights, solids: listTroubles, sight: listSeen, load: listLoad, missing: listMissingModels };
export const listViewRows = (editor: WorldEditor, mode: ViewMode): ViewRow[] => LISTERS[mode](editor).sort((a, b) => Number(b.isProblem ?? false) - Number(a.isProblem ?? false));

const AROUND_MM = 400;
const AROUND: Vec3Mm[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

function listLights(editor: WorldEditor): ViewRow[] {
  const { stage: { space }, sync: { snapshot: { runtime } } } = editor.session;
  const isThing = buildThingTest(editor);
  const isWalledIn = (node: LightNode) => {
    const read = buildLightReader(space, "dark", listShiningLamps({ nodes: [node] }, runtime), isThing);
    return AROUND.every(([dx, dy, dz]) => read([node.at[0] + dx * AROUND_MM, node.at[1] + dy * AROUND_MM, node.at[2] + dz * AROUND_MM]).lamp === "dark");
  };
  return editor.document.nodes.filter((node): node is LightNode => node.kind === "light").map((node): ViewRow => {
    const row = { nodeIds: [node.id] };
    if (!isLightOn(node, runtime)) return { ...row, text: `${nameNode(node)}: вимкнено` };
    if (isWalledIn(node)) return { ...row, isProblem: true, text: `${nameNode(node)}: стоїть усередині стіни чи речі й нічого не освітлює` };
    return { ...row, text: `${nameNode(node)}: яскраво до ${formatExactFeet(node.reach / 2)}, тьмяно до ${formatExactFeet(node.reach)}` };
  });
}

function listTroubles({ document, session: { stage, sync } }: WorldEditor): ViewRow[] {
  return inspectWorld(document, [], sync.snapshot.runtime, stage.space).map(({ text, nodeId }) => ({ text, isProblem: true, nodeIds: nodeId ? [nodeId] : undefined }));
}

function listSeen({ document, state: { lookout }, session: { stage: { space }, sync: { snapshot: { actors, runtime } }, crew } }: WorldEditor): ViewRow[] {
  if (!lookout.at) return [];
  const sight = buildWorldSight({ space, document, runtime, eyes: [{ at: lookout.at, body: findActorBody(lookout.size), darkvisionFeet: lookout.darkvision }] });
  return actors.map(({ key, at, size }) => ({ at, text: `${crew.find(key)?.person.name ?? "Істота"}: ${sight.isBodySeen({ at, body: findActorBody(size) }) ? "видно" : "не видно"}` }));
}

/// shortcut: межі на весь кадр (глибина, барви, тіні) виведено з меж проходу барв 1 млн / 350 тис.; переміряти, коли зміниться склад кадру.
const FRAME_LIMITS = { high: { triangles: 2_400_000, calls: 400 }, light: { triangles: 500_000, calls: 230 } } as const;
const HEAVIEST_COUNT = 8;
/// Найвужча з ширин, у яких картинку бере земля: відповідь уже лежить у кеші сайту або знадобиться «Економному».
const PICTURE_WIDTH = 1080;

function listLoad(editor: WorldEditor): ViewRow[] {
  const { stage: { renderer, lamps, quality, world }, sync: { snapshot: { runtime } } } = editor.session;
  const { nodes } = editor.document;
  const limits = FRAME_LIMITS[quality];
  const { triangles, calls } = renderer.info.render;
  const shining = nodes.filter((node): node is LightNode => node.kind === "light" && isLightOn(node, runtime));
  const measured = [["Трикутники в кадрі", triangles, limits.triangles], ["Виклики малювання", calls, limits.calls], ["Обʼєкти сцени", nodes.length, WORLD_LIMITS.nodes]] as const;
  return [
    ...measured.map(([name, value, limit]) => ({ text: `${name}: ${value.toLocaleString("uk-UA")} з ${limit.toLocaleString("uk-UA")}`, isProblem: value > limit })),
    { text: `Запалені світла: ${shining.length}, відразу світить ${lamps.limit}`, isProblem: shining.length > lamps.limit, nodeIds: shining.map(({ id }) => id) },
    ...listHeaviest(nodes, world.weighNodes()),
  ];
}

function listHeaviest(nodes: readonly WorldNode[], weights: ReadonlyMap<string, number>): ViewRow[] {
  const heaps = new Map<string, { weight: number; nodeIds: string[] }>();
  for (const node of nodes) {
    const name = node.kind === "prop" ? nameNode({ ...node, name: undefined }) : KIND_NAMES[node.kind];
    const heap = heaps.get(name) ?? { weight: 0, nodeIds: [] };
    heap.weight += weights.get(node.id) ?? 0;
    heap.nodeIds.push(node.id);
    heaps.set(name, heap);
  }
  return [...heaps].filter(([, { weight }]) => weight > 0).sort(([, a], [, b]) => b.weight - a.weight).slice(0, HEAVIEST_COUNT)
    .map(([name, { weight, nodeIds }]) => ({ nodeIds, text: `${name} × ${nodeIds.length}: ${Math.round(weight).toLocaleString("uk-UA")} трикутників зблизька` }));
}

function listMissingModels({ document }: WorldEditor): ViewRow[] {
  const lost = groupNodes(document.nodes.filter((node): node is PropNode => node.kind === "prop" && !findPackedModel(node.model) && !PROP_DRAWS[node.model as PropModel]), ({ model }) => model);
  return lost.map((nodes) => ({ isProblem: true, nodeIds: nodes.map(({ id }) => id), text: `${nameNode({ ...nodes[0], name: undefined })}: модель не завантажилася, у ${countWords(nodes.length, "місці", "місцях", "місцях")} порожньо` }));
}

/// Файли майстра лежать на сервері, тож питаємо його: одна спроба на файл, моделі без завантаження вмісту.
export async function findMissingFiles({ document, session: { context: { world }, sync } }: WorldEditor): Promise<ViewRow[]> {
  const assets = groupNodes(document.nodes.filter((node): node is AssetNode => node.kind === "asset"), ({ assetId, version }) => `${assetId}:${version}`);
  const lost = await Promise.all(assets.map(async (nodes): Promise<ViewRow[]> => {
    if (await hasFile(buildRoomAssetUrl(world.sessionId, world.sceneId, nodes[0], buildLevelFile(2)))) return [];
    return [{ isProblem: true, nodeIds: nodes.map(({ id }) => id), text: `${nameNode(nodes[0])}: файл моделі недоступний` }];
  }));
  const { underlayUrl } = sync.snapshot;
  const hasPicture = !document.settings.underlay || (underlayUrl !== null && await hasFile(buildSiteImageUrl(underlayUrl, PICTURE_WIDTH), "GET"));
  return [...lost.flat(), ...(hasPicture ? [] : [{ isProblem: true, text: "Картинка мапи на землі недоступна. Сховати її можна у «Світі»." }])];
}

const hasFile = (url: string, method = "HEAD") => fetch(url, { method }).then(({ ok }) => ok, () => false);

function groupNodes<Node extends WorldNode>(nodes: readonly Node[], findKey: (node: Node) => string): Node[][] {
  const groups = new Map<string, Node[]>();
  for (const node of nodes) groups.set(findKey(node), [...(groups.get(findKey(node)) ?? []), node]);
  return [...groups.values()];
}
