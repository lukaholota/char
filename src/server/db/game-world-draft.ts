import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { carryHidden, dropHidden } from "@/rules/world3d/combat/hidden-groups";
import { describeHomeless, planActorPlaces, type SettlingActor } from "@/rules/world3d/edit/actor-places";
import { inspectWorld, type WorldProblem } from "@/rules/world3d/inspect";
import { tripPublishedTraps } from "@/rules/world3d/mechanisms";
import { WORLD_LIMITS, type WorldDocument, type WorldNode, type WorldRuntime, type WorldSettings } from "@/rules/world3d/nodes";
import { buildActorKey, type DraftConflict, type DraftEdit, type DraftReply, type PublishReply, type WorldDraft } from "@/rules/world3d/protocol";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { listWorldActors } from "@/server/db/game-world-actors";
import { retryWhenBusy } from "@/server/db/game-world-busy";
import { loadPublishedWorld, readWorldNode, readWorldNodes, readWorldRuntime, readWorldSettings, toJson } from "@/server/db/game-world-documents";
import { findWorldViewer, signalGameWorld } from "@/server/db/game-worlds";
import { findAssetProblem, findRestoreProblem } from "@/server/db/world-asset-access";
import { canBuildWorlds } from "@/server/game-sessions/world-access";

type Transaction = Prisma.TransactionClient;
type DraftWorld = NonNullable<Awaited<ReturnType<typeof findDraftWorld>>>;
/// played — чернетка без того, що майстер сховав: на ній стоять фігури й спрацьовують пастки.
type Publication = { document: WorldDocument; published: WorldDocument; played: WorldDocument; runtime: WorldRuntime; space: WorldSpace; problems: WorldProblem[]; actors: (SettlingActor & { id: number; key: string; isAlly: boolean })[]; isMovingActors: boolean };
const KEPT_VERSIONS = 10;
const PUBLISH_ATTEMPTS = 3;
export const LONG_TRANSACTION = { timeout: 20_000 };
const DRAFT_WORLD_SELECT = { id: true, draftRevision: true, settingsRevision: true, publishedRevision: true, settings: true, runtime: true } as const;
export const FORBIDDEN = { ok: false, reason: "forbidden", message: "Світ може змінювати лише майстер" } as const;

/// Чернетку бачить і править лише майстер неархівної кампанії, якому відкрито 3D.
export async function findDraftWorld(sessionId: number, userId: number, sceneId: number) {
  const viewer = await findWorldViewer(sessionId, userId, sceneId);
  if (!viewer?.isGm || viewer.isArchived || !canBuildWorlds(userId)) return null;
  return prisma.gameWorld.findFirst({ where: { sceneId, scene: { sessionId } }, select: DRAFT_WORLD_SELECT });
}

export async function findWorldDraft(sessionId: number, userId: number, sceneId: number): Promise<WorldDraft | null> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return null;
  const [nodes, versions] = await Promise.all([
    prisma.gameWorldNode.findMany({ where: { worldId: world.id }, orderBy: { nodeId: "asc" }, select: { revision: true, doc: true } }),
    prisma.gameWorldVersion.findMany({ where: { worldId: world.id }, orderBy: { publishedRevision: "desc" }, select: { publishedRevision: true, createdAt: true } }),
  ]);
  return {
    draftRevision: world.draftRevision,
    settingsRevision: world.settingsRevision,
    publishedRevision: world.publishedRevision,
    settings: readWorldSettings(world.settings),
    nodes: nodes.map((node) => ({ revision: node.revision, doc: readWorldNode(node.doc) })),
    versions: versions.map((version) => ({ revision: version.publishedRevision, createdAt: version.createdAt.toISOString() })),
  };
}

/// Правки різних вузлів зливаються самі; якщо хоч один вузол чи налаштування вже змінила інша вкладка — не пишемо нічого й показуємо, що там тепер.
/// settingsRevision null — вкладка, відкрита до появи ревізії налаштувань: її не перевіряємо.
export async function saveWorldDraft(
  sessionId: number, userId: number, sceneId: number, edits: readonly DraftEdit[], settings: WorldSettings | null, settingsRevision: number | null = null,
): Promise<DraftReply> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return FORBIDDEN;
  return retryWhenBusy(() => prisma.$transaction(async (tx): Promise<DraftReply> => {
    const locked = await lockWorld(tx, sessionId, world.id);
    if (!locked) return FORBIDDEN;
    const conflicts = await findDraftConflicts(tx, world.id, edits);
    const settingsNow = readWorldSettings(locked.settings);
    const isSettingsTaken = settings !== null && settingsRevision !== null && settingsRevision !== locked.settings_revision && !isDeepStrictEqual(settings, settingsNow);
    if (conflicts.length || isSettingsTaken) return { ok: false, reason: "conflict", conflicts, ...(isSettingsTaken ? { settings: { revision: locked.settings_revision, value: settingsNow } } : {}) };
    const assetProblem = await findAssetProblem(tx, sessionId, userId, { id: world.id, publishedRevision: locked.published_revision }, edits.map((edit) => edit.doc));
    if (assetProblem) return { ok: false, reason: "invalid", message: assetProblem };
    const draftRevision = locked.draft_revision + 1;
    await tx.gameWorldNode.deleteMany({ where: { worldId: world.id, nodeId: { in: edits.map((edit) => edit.nodeId) } } });
    await tx.gameWorldNode.createMany({ data: edits.flatMap(({ nodeId, doc }) => (doc ? [{ worldId: world.id, nodeId, revision: draftRevision, doc: toJson(doc) }] : [])) });
    if ((await tx.gameWorldNode.count({ where: { worldId: world.id } })) > WORLD_LIMITS.nodes) throw new TooManyNodes();
    const saved = await tx.gameWorld.update({
      where: { id: world.id },
      data: { draftRevision, ...(settings ? { settings: toJson(settings), settingsRevision: { increment: 1 } } : {}) },
      select: { settingsRevision: true },
    });
    await signalGameWorld(sessionId, sceneId, true, [], tx);
    return { ok: true, draftRevision, settingsRevision: saved.settingsRevision };
  }, LONG_TRANSACTION)).catch((error: unknown): DraftReply => {
    if (error instanceof TooManyNodes) return { ok: false, reason: "too_many", message: `У світі може бути до ${WORLD_LIMITS.nodes} частин` };
    throw error;
  });
}

class TooManyNodes extends Error {}

/// Порядок блокувань той самий, що в командах світу. null — кампанію встигли заархівувати або сцену видалили.
export async function lockWorld(tx: Transaction, sessionId: number, worldId: number) {
  const active = await tx.$queryRaw<unknown[]>`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} AND archived_at IS NULL FOR SHARE`;
  if (!active.length) return null;
  const [row] = await tx.$queryRaw<{ draft_revision: number; settings_revision: number; published_revision: number; settings: Prisma.JsonValue; runtime: Prisma.JsonValue }[]>`
    SELECT draft_revision, settings_revision, published_revision, settings, runtime FROM game_world WHERE world_id = ${worldId} FOR UPDATE`;
  return row ?? null;
}

async function findDraftConflicts(tx: Transaction, worldId: number, edits: readonly DraftEdit[]): Promise<DraftConflict[]> {
  const rows = await tx.gameWorldNode.findMany({ where: { worldId, nodeId: { in: edits.map((edit) => edit.nodeId) } }, select: { nodeId: true, revision: true, doc: true } });
  const current = new Map(rows.map((row) => [row.nodeId, row]));
  return edits.flatMap(({ nodeId, baseRevision, doc }) => {
    const row = current.get(nodeId);
    const now = row ? readWorldNode(row.doc) : null;
    /// Однаковий вміст — це повтор після загубленої відповіді, а не чужа правка.
    if ((row?.revision ?? null) === baseRevision || isDeepStrictEqual(now, doc)) return [];
    return [{ nodeId, revision: row?.revision ?? null, doc: now }];
  });
}

/// Перевіряємо поза блокуванням, а під ним звіряємо, що чернетка, двері й учасники за цей час лишилися придатними.
/// isMovingActors — майстер дозволив відсунути тих, кому нова геометрія не лишила місця.
export async function publishWorldDraft(sessionId: number, userId: number, sceneId: number, draftRevision: number, isMovingActors = false): Promise<PublishReply> {
  for (let attempt = 0; attempt < PUBLISH_ATTEMPTS; attempt += 1) {
    const world = await findDraftWorld(sessionId, userId, sceneId);
    if (!world) return { ok: false, reason: "forbidden", problems: [] };
    if (world.draftRevision !== draftRevision) break;
    const publication = await preparePublication(world, isMovingActors);
    publication.problems.push(...(await findExitProblems(publication.document, sessionId, sceneId)));
    if (isPublishedAlready(publication)) return { ok: true, publishedRevision: world.publishedRevision, problems: publication.problems };
    const problems = [...publication.problems, ...findActorProblems(publication)];
    if (hasErrors(problems)) return { ok: false, reason: "problems", problems };
    const publishedRevision = await commitPublication(sessionId, userId, sceneId, world, publication);
    if (publishedRevision === null) continue;
    return { ok: true, publishedRevision, problems: publication.problems };
  }
  return { ok: false, reason: "stale", problems: [] };
}

/// Повтор після загубленої відповіді чи порожня публікація не витісняє старих версій.
const isPublishedAlready = ({ document, published }: Publication) =>
  isDeepStrictEqual(document.settings, published.settings) && isDeepStrictEqual(indexNodes(document.nodes), indexNodes(published.nodes));
const indexNodes = (nodes: readonly WorldNode[]) => new Map(nodes.map((node) => [node.id, node]));

const hasErrors = (problems: readonly WorldProblem[]) => problems.some((problem) => problem.level === "error");

function findActorProblems({ space, actors, isMovingActors }: Publication): WorldProblem[] {
  const { blocked, homeless } = planActorPlaces(space, actors);
  if (homeless.length || !blocked.length || isMovingActors) return describeHomeless(homeless);
  return [{ level: "error", text: `Фігури на заваді: ${blocked.map(({ name }) => name).join(", ")}` }];
}

/// Які сцени є в кампанії, правила світу не знають.
async function findExitProblems({ nodes }: WorldDocument, sessionId: number, sceneId: number): Promise<WorldProblem[]> {
  const exits = nodes.flatMap((node) => (node.kind === "zone" && node.use === "exit" && node.target && "scene" in node.target ? [{ id: node.id, name: node.name ?? "Вихід", scene: node.target.scene }] : []));
  if (!exits.length) return [];
  const scenes = await prisma.gameScene.findMany({ where: { sessionId, id: { in: exits.map(({ scene }) => scene) } }, select: { id: true } });
  const known = new Set(scenes.map(({ id }) => id));
  return exits.flatMap(({ id, name, scene }): WorldProblem[] =>
    scene === sceneId ? [{ level: "error", text: `${name}: веде в цю саму сцену`, nodeId: id }] : known.has(scene) ? [] : [{ level: "error", text: `${name}: сцени, куди веде, у кампанії немає`, nodeId: id }]);
}

async function preparePublication(world: DraftWorld, isMovingActors: boolean): Promise<Publication> {
  const [published, rows, actors] = await Promise.all([
    loadPublishedWorld(world),
    prisma.gameWorldNode.findMany({ where: { worldId: world.id }, orderBy: { nodeId: "asc" }, select: { doc: true } }),
    listWorldActors(world.id),
  ]);
  const document: WorldDocument = { settings: readWorldSettings(world.settings), nodes: rows.map((row) => readWorldNode(row.doc)) };
  const carried = carryHidden(readWorldRuntime(world.runtime), published.nodes, document.nodes);
  const runtime = dropOutdatedSky(carried, published.settings, document.settings);
  const played = dropHidden(document, runtime);
  const space = buildWorldSpace(played.nodes, runtime);
  /// Портал до схованої кімнати — не помилка: перевіряємо весь світ.
  const problems = inspectWorld(document, [], runtime, played === document ? space : undefined);
  return { document, published, played, runtime, space, isMovingActors, problems, actors: actors.map(({ id, ref, isAlly, name, at, size, row }) => ({ id, key: buildActorKey(ref), isAlly, name, at, size, mode: row.moveMode })) };
}

function commitPublication(sessionId: number, userId: number, sceneId: number, world: DraftWorld, publication: Publication): Promise<number | null> {
  return retryWhenBusy(() => prisma.$transaction(async (tx) => {
    const locked = await lockWorld(tx, sessionId, world.id);
    if (locked?.draft_revision !== world.draftRevision || locked.published_revision !== world.publishedRevision || !isDeepStrictEqual(locked.runtime, world.runtime)) return null;
    const settled = await settleActors(tx, world.id, publication);
    if (!settled) return null;
    const before = readWorldRuntime(locked.runtime);
    const runtime = tripPublishedTraps(publication.runtime, dropHidden(publication.published, before).nodes, publication.played.nodes, settled.filter(({ isAlly }) => isAlly), randomUUID);
    const publishedRevision = locked.published_revision + 1;
    await tx.gameWorldVersion.create({ data: { worldId: world.id, publishedRevision, createdByUserId: userId, settings: toJson(publication.document.settings), nodes: toJson(publication.document.nodes) } });
    const [oldest] = await tx.gameWorldVersion.findMany({ where: { worldId: world.id }, orderBy: { publishedRevision: "desc" }, skip: KEPT_VERSIONS, take: 1, select: { publishedRevision: true } });
    if (oldest) await tx.gameWorldVersion.deleteMany({ where: { worldId: world.id, publishedRevision: { lte: oldest.publishedRevision } } });
    await tx.gameWorld.update({ where: { id: world.id }, data: { publishedRevision, publishedAt: new Date(), runtimeRevision: { increment: 1 }, ...(!isDeepStrictEqual(runtime, before) && { runtime: toJson(runtime) }) } });
    await signalGameWorld(sessionId, sceneId, false, [], tx);
    return publishedRevision;
  }, LONG_TRANSACTION));
}

/// Місця рахуємо за свіжими координатами: учасник стає на змінену підлогу або відсувається. null — хтось щойно став там, де місця вже не буде.
async function settleActors(tx: Transaction, worldId: number, { space, actors: known, isMovingActors }: Publication): Promise<{ key: string; isAlly: boolean; from: Vec3Mm; to: Vec3Mm }[] | null> {
  const rows = await tx.gameWorldActor.findMany({ where: { worldId }, select: { id: true, xMm: true, yMm: true, zMm: true, supportId: true, moveMode: true } });
  const sizes = new Map(known.map((actor) => [actor.id, actor]));
  const actors = rows.flatMap((row) => {
    const actor = sizes.get(row.id);
    return actor ? [{ ...actor, row, at: [row.xMm, row.yMm, row.zMm] as [number, number, number], mode: row.moveMode }] : [];
  });
  const { places, blocked, homeless } = planActorPlaces(space, actors);
  if (actors.length !== rows.length || homeless.length || (blocked.length && !isMovingActors)) return null;
  const moved = new Set(blocked.map(({ id }) => id));
  for (const { id, at, row } of actors) {
    const place = places.get(id);
    if (!place || (isDeepStrictEqual(place.at, at) && place.supportId === row.supportId)) continue;
    const [xMm, yMm, zMm] = place.at;
    /// Старий шлях відсунутого вів би фігуру крізь нову стіну.
    await tx.gameWorldActor.updateMany({ where: { id }, data: { xMm, yMm, zMm, supportId: place.supportId, revision: { increment: 1 }, ...(moved.has(id) && { lastMove: Prisma.DbNull }) } });
  }
  return actors.map(({ id, key, isAlly, at }) => ({ key, isAlly, from: at, to: places.get(id)?.at ?? at }));
}

/// Стара версія повертається в чернетку: гравці побачать її лише після публікації.
export async function restoreWorldVersion(sessionId: number, userId: number, sceneId: number, publishedRevision: number, draftRevision: number): Promise<DraftReply> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return FORBIDDEN;
  const version = await prisma.gameWorldVersion.findUnique({ where: { worldId_publishedRevision: { worldId: world.id, publishedRevision } }, select: { settings: true, nodes: true } });
  if (!version) return { ok: false, reason: "invalid", message: "Цієї версії вже немає" };
  return putIntoDraft({ sessionId, userId, sceneId, worldId: world.id }, version, draftRevision);
}

type DraftPlace = { sessionId: number; userId: number; sceneId: number; worldId: number };

/// Уся чернетка стає збереженою раніше: версією чи власним збереженням майстра.
export function putIntoDraft({ sessionId, userId, sceneId, worldId }: DraftPlace, stored: { settings: Prisma.JsonValue; nodes: Prisma.JsonValue }, draftRevision: number): Promise<DraftReply> {
  const revision = draftRevision + 1;
  const nodes = readWorldNodes(stored.nodes);
  return retryWhenBusy(() => prisma.$transaction(async (tx): Promise<DraftReply> => {
    const locked = await lockWorld(tx, sessionId, worldId);
    if (locked?.draft_revision === revision && (await isDraftSame(tx, worldId, locked.settings, stored))) return { ok: true, draftRevision: revision, settingsRevision: locked.settings_revision };
    if (locked?.draft_revision !== draftRevision) return { ok: false, reason: "conflict", conflicts: [] };
    const message = await findRestoreProblem(tx, sessionId, userId, { id: worldId, publishedRevision: locked.published_revision }, nodes);
    if (message) return { ok: false, reason: "invalid", message };
    await tx.gameWorldNode.deleteMany({ where: { worldId } });
    await tx.gameWorldNode.createMany({ data: nodes.map((node) => ({ worldId, nodeId: node.id, revision, doc: toJson(node) })) });
    await signalGameWorld(sessionId, sceneId, true, [], tx);
    const { settingsRevision } = await tx.gameWorld.update({ where: { id: worldId }, data: { draftRevision: revision, settings: toJson(stored.settings), settingsRevision: { increment: 1 } }, select: { settingsRevision: true } });
    return { ok: true, draftRevision: revision, settingsRevision };
  }, LONG_TRANSACTION));
}

/// Повтор після загубленої відповіді: чернетка вже стала тією, яку просили.
async function isDraftSame(tx: Transaction, worldId: number, settings: Prisma.JsonValue, stored: { settings: Prisma.JsonValue; nodes: Prisma.JsonValue }): Promise<boolean> {
  const rows = await tx.gameWorldNode.findMany({ where: { worldId }, select: { doc: true } });
  return isDeepStrictEqual(settings, stored.settings) && isDeepStrictEqual(indexNodes(rows.map(({ doc }) => readWorldNode(doc))), indexNodes(readWorldNodes(stored.nodes)));
}

/// Нова година чи погода з редактора новіша за виставлену за столом.
function dropOutdatedSky({ hour, weather, ...runtime }: WorldRuntime, published: WorldSettings, draft: WorldSettings): WorldRuntime {
  return {
    ...runtime,
    ...(hour === undefined || published.hour !== draft.hour ? {} : { hour }),
    ...(weather === undefined || published.weather !== draft.weather ? {} : { weather }),
  };
}
