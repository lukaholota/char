import { findActorBody } from "@/rules/world3d/actor-body";
import { hideGroup, showGroup, splitHidden } from "@/rules/world3d/combat/hidden-groups";
import { buildLiveNodes, buildLivePassage, findActorIn, findActorOn, findCutOff, findDisturbed, findGroundIn, findLiveId, isLiveOf, isPassageNear, nameLive, type LiveBuild, type PassageGoal } from "@/rules/world3d/combat/live-builds";
import { inspectLinks } from "@/rules/world3d/links";
import { WORLD_LIMITS, type WorldDocument, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prisma } from "@/lib/prisma";
import { loadPublishedWorld, toJson } from "@/server/db/game-world-documents";
import { carryExploration, listRememberedRevisions } from "@/server/db/game-world-exploration";
import { PlanRefusal, refuse, type Plan, type Planned, type Scene, type Transaction } from "@/server/db/game-world-scene";

type CommandOf<Kind extends WorldCommand["kind"]> = Extract<WorldCommand, { kind: Kind }>;
type LiveChange = { published: WorldDocument; next: WorldDocument; added: WorldNode[]; removed: WorldNode[]; remembered: number[] };

const TOO_MANY = `У світі може бути до ${WORLD_LIMITS.nodes} частин`;
const HUMAN = findActorBody("MEDIUM");

/// Збірку видно всім одразу, тож вона мусить потрапити і в опубліковане, і в чернетку: інакше наступна публікація її б стерла.
export async function planLivePlace(scene: Scene, { commandId, build, at, yaw }: CommandOf<"live-place">): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const added = buildLiveNodes(findLiveId(commandId), build, at, yaw, findGroundIn(scene.space), nameNext(scene, build));
  if (!added) return refuse("invalid", "Тут замало рівного місця — поставте трохи далі від краю");
  const change = await prepareChange(scene, { added });
  const after = buildSpaceOf(splitHidden(change.next, scene.runtime), scene.runtime);
  const inTheWay = findDisturbed(scene.space, after, listStanding(scene));
  if (inTheWay) return refuse("occupied", `Тут стоїть ${inTheWay.name} — поставте поруч`);
  const cutOff = findCutOffHero(scene, scene.whole.nodes, after);
  if (cutOff) return refuse("blocked", `Так ${cutOff.name} не матиме, як вийти, — поставте інакше`);
  return planChange(scene, change);
}

export async function planLivePassage(scene: Scene, { commandId, at, to }: CommandOf<"live-passage">): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const problem = "scene" in to ? await findSceneProblem(scene, to.scene) : null;
  if (problem) return refuse("invalid", problem);
  const ends = settleEnds(scene.space, "scene" in to ? [at] : [at, to.at]);
  if (!ends) return refuse("invalid", "Перехід можна поставити лише там, де можна стати");
  const goal: PassageGoal = "scene" in to ? to : { at: ends[1] };
  const added = buildLivePassage(findLiveId(commandId), ends[0], goal, nameNext(scene, "passage"));
  if (ends.some((end) => isPassageNear(scene.whole.nodes, end)) || (ends[1] && isPassageNear(added.slice(0, 1), ends[1]))) return refuse("occupied", "Тут уже є перехід — поставте далі від нього");
  const inTheWay = findActorIn(added, listStanding(scene));
  if (inTheWay) return refuse("occupied", `Тут стоїть ${inTheWay.name} — поставте поруч`);
  return planChange(scene, await prepareChange(scene, { added }));
}

export async function planLiveRemove(scene: Scene, { liveId }: CommandOf<"live-remove">): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const change = await prepareChange(scene, { liveId });
  if (!change.removed.length) return refuse("gone");
  const after = buildSpaceOf(splitHidden(change.next, scene.runtime), scene.runtime);
  const standing = findDisturbed(scene.space, after, listStanding(scene));
  if (standing) return refuse("occupied", `На цьому стоїть ${standing.name} — спершу перемістіть`);
  const cutOff = findCutOffHero(scene, scene.whole.nodes, after);
  if (cutOff) return refuse("blocked", describeCutOff(cutOff));
  const broken = findBrokenLink(change);
  return broken ? refuse("blocked", `Прибрати не можна. ${broken}`) : planChange(scene, change);
}

export async function planHideGroup(scene: Scene, { group, isHidden }: CommandOf<"group-hide">): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const { whole, runtime, space } = scene;
  const members = (isHidden ? whole.nodes : whole.hidden).filter((node) => (node.group ?? null) === group);
  if (!members.length) return refuse("gone", isHidden ? "Такої групи у світі вже немає" : "Цю групу вже показано");
  if (group === null && isHidden) return refuse("invalid", "Сховати можна лише групу");
  const change = (stored: WorldRuntime) => (isHidden && group !== null ? hideGroup(stored, group) : showGroup(stored, group, whole.hidden));
  const next = splitHidden({ settings: whole.settings, nodes: [...whole.nodes, ...whole.hidden] }, change(runtime));
  const after = buildSpaceOf(next, runtime);
  const actors = listStanding(scene);
  const inTheWay = findDisturbed(space, after, actors) ?? (isHidden ? findActorOn(space, members, actors) : findActorIn(members, actors));
  if (inTheWay) return refuse("occupied", isHidden ? `${inTheWay.name} стоїть на цій групі або в ній — спершу перемістіть` : `${inTheWay.name} стоїть там, де зʼявиться ця група, — спершу перемістіть`);
  const cutOff = findCutOffHero(scene, next.nodes, after);
  if (cutOff) return refuse("blocked", describeCutOff(cutOff));
  const isLastEntrance = isHidden && hasEntrance(whole.nodes) && !hasEntrance(next.nodes);
  return { changeRuntime: change, ...(isLastEntrance && { apply: async () => ({ message: NO_ENTRANCE }) }) };
}

const NO_ENTRANCE = "Разом із групою сховано єдиний «Вхід»: нові герої не зможуть увійти, доки не повернете її.";
const hasEntrance = (nodes: readonly WorldNode[]) => nodes.some((node) => node.kind === "zone" && node.use === "entrance");
const findCutOffHero = (scene: Scene, ways: readonly WorldNode[], after: WorldSpace) =>
  findCutOff(ways, scene.space, after, listStanding(scene).filter(({ ref }) => ref.kind === "hero"));
const describeCutOff = ({ name }: { name: string }) => `Так ${name} не матиме, як вийти, — спершу перемістіть`;

const nameNext = ({ whole }: Scene, build: LiveBuild | "passage") => nameLive(build, [...whole.nodes, ...whole.hidden]);
const listStanding = ({ actors, unseen }: Scene) => [...actors, ...unseen].map(({ ref, name, at, size }) => ({ ref, name, at, body: findActorBody(size) }));
const buildSpaceOf = ({ nodes }: Pick<WorldDocument, "nodes">, runtime: WorldRuntime) => buildWorldSpace(nodes, runtime);

function settleEnds(space: WorldSpace, points: readonly Vec3Mm[]): Vec3Mm[] | null {
  const findGround = findGroundIn(space);
  const ends = points.flatMap(([x, y, z]): Vec3Mm[] => {
    const ground = findGround([x, y, z]);
    return ground !== null && space.isBodyClear([x, ground, z], HUMAN) ? [[x, Math.round(ground), z]] : [];
  });
  return ends.length === points.length ? ends : null;
}

async function findSceneProblem({ sessionId, sceneId }: Scene, target: number): Promise<string | null> {
  if (target === sceneId) return "Перехід має вести в іншу сцену або в інше місце цієї";
  return (await prisma.gameScene.count({ where: { id: target, sessionId } })) ? null : "Такої сцени в кампанії вже немає";
}

/// Збірку додають і прибирають у повному опублікованому світі: сховані групи лишаються в ньому.
async function prepareChange({ world, runtime }: Scene, { added = [], liveId }: { added?: WorldNode[]; liveId?: string }): Promise<LiveChange> {
  const [published, remembered] = await Promise.all([loadPublishedWorld(world), listRememberedRevisions(world)]);
  const removed = liveId === undefined ? [] : published.nodes.filter((node) => isLiveOf(node, liveId));
  const nodes = [...published.nodes.filter((node) => !removed.includes(node)), ...added].sort((one, other) => (one.id < other.id ? -1 : 1));
  return { published, next: { settings: published.settings, nodes }, added, removed, remembered };
}

const listBrokenLinks = ({ nodes }: WorldDocument) => inspectLinks(nodes).filter(({ level }) => level === "error").map(({ text }) => text);
const findBrokenLink = ({ published, next }: LiveChange) => {
  const known = listBrokenLinks(published);
  return listBrokenLinks(next).find((text) => !known.includes(text)) ?? null;
};

function planChange(scene: Scene, change: LiveChange): Planned {
  if (change.next.nodes.length > WORLD_LIMITS.nodes) return refuse("invalid", TOO_MANY);
  const revision = scene.world.publishedRevision + 1;
  const from = findStreakStart(scene) ?? revision;
  return {
    apply: (tx) => writeChange(tx, scene, change, revision),
    changeRuntime: (runtime) => ({ ...dropStateOf(runtime, change.removed), liveSpan: { from, to: revision } }),
  };
}

/// Правки під час гри йдуть поспіль, доки їх не перервала публікація.
const findStreakStart = ({ world, runtime: { liveSpan } }: Scene) => (liveSpan?.to === world.publishedRevision ? liveSpan.from : null);

/// Іде під замком світу, тим самим, що й публікація: commitPlan уже звірив опубліковану версію.
async function writeChange(tx: Transaction, scene: Scene, { next, added, removed, remembered }: LiveChange, publishedRevision: number): Promise<void> {
  const { world, viewer } = scene;
  const { draftRevision } = await tx.gameWorld.update({ where: { id: world.id }, data: { draftRevision: { increment: 1 }, publishedRevision, publishedAt: new Date() }, select: { draftRevision: true } });
  await tx.gameWorldVersion.create({ data: { worldId: world.id, publishedRevision, createdByUserId: viewer.userId, settings: toJson(next.settings), nodes: toJson(next.nodes) } });
  await tx.gameWorldNode.createMany({ data: added.map((node) => ({ worldId: world.id, nodeId: node.id, revision: draftRevision, doc: toJson(node) })) });
  /// Частину, яку в чернетці вже переробили, лишаємо майстрові.
  for (const node of removed) await tx.gameWorldNode.deleteMany({ where: { worldId: world.id, nodeId: node.id, doc: { equals: toJson(node) } } });
  if (added.length && (await tx.gameWorldNode.count({ where: { worldId: world.id } })) > WORLD_LIMITS.nodes) throw new PlanRefusal("invalid", TOO_MANY);
  await removeStreakVersions(tx, scene);
  await carryExploration(tx, world.id, [...new Set([...remembered, world.publishedRevision])], publishedRevision);
}

/// Десяток барикад не має витіснити справжніх публікацій: між останньою з них і поточною версією лишається одна попередня.
async function removeStreakVersions(tx: Transaction, scene: Scene): Promise<void> {
  const from = findStreakStart(scene);
  if (from !== null) await tx.gameWorldVersion.deleteMany({ where: { worldId: scene.world.id, publishedRevision: { gte: from, lt: scene.world.publishedRevision } } });
}

function dropStateOf(runtime: WorldRuntime, removed: readonly WorldNode[]): WorldRuntime {
  if (!removed.length || !runtime.requests) return runtime;
  const gone = new Set(removed.map(({ id }) => id));
  return { ...runtime, requests: Object.fromEntries(Object.entries(runtime.requests).filter(([, zoneId]) => !gone.has(zoneId))) };
}
