import { isDeepStrictEqual } from "node:util";
import { prisma } from "@/lib/prisma";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { DraftReply } from "@/rules/world3d/protocol";
import { SAVE_LIMITS, type WorldSave, type WorldSaveList, type WorldSaveReply } from "@/rules/world3d/edit/saves";
import { retryWhenBusy } from "@/server/db/game-world-busy";
import { readWorldNodes, readWorldSettings, toJson } from "@/server/db/game-world-documents";
import { findDraftWorld, FORBIDDEN, lockWorld, LONG_TRANSACTION, putIntoDraft } from "@/server/db/game-world-draft";

type Scene = { sessionId: number; userId: number; sceneId: number };
const MISSING = { ok: false, reason: "invalid", message: "Цього збереження вже немає" } as const;
const CLOSED = { ok: false, reason: "invalid", message: "Збереження зараз недоступні. Чернетка ціла." } as const;

const listSaves = async (worldId: number, tx: Pick<typeof prisma, "gameWorldSave"> = prisma): Promise<WorldSave[]> => {
  const saves = await tx.gameWorldSave.findMany({ where: { worldId }, orderBy: { id: "desc" }, select: { id: true, label: true, createdAt: true } });
  return saves.map(({ createdAt, ...save }) => ({ ...save, createdAt: createdAt.toISOString() }));
};

/// Збереження — додаток до чернетки: коли їх не прочитати, редактор і публікація працюють далі.
export async function listWorldSaves({ sessionId, userId, sceneId }: Scene): Promise<WorldSaveList | null> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return null;
  return listSaves(world.id).then((saves) => ({ saves }), (error: unknown) => {
    console.error("Не прочитано збережень світу", world.id, error);
    return { saves: [], isUnavailable: true };
  });
}

/// Що саме порівняти з чернеткою: збереження або опубліковану версію.
export async function findStoredWorld({ sessionId, userId, sceneId }: Scene, stored: { save: number } | { version: number }): Promise<WorldDocument | null> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return null;
  const select = { settings: true, nodes: true } as const;
  const found = "save" in stored
    ? await prisma.gameWorldSave.findFirst({ where: { id: stored.save, worldId: world.id }, select })
    : await prisma.gameWorldVersion.findFirst({ where: { publishedRevision: stored.version, worldId: world.id }, select });
  return found && { settings: readWorldSettings(found.settings), nodes: readWorldNodes(found.nodes) };
}

export async function createWorldSave({ sessionId, userId, sceneId }: Scene, label: string, draftRevision: number): Promise<WorldSaveReply> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return FORBIDDEN;
  return refuseWithoutTable(retryWhenBusy(() => prisma.$transaction(async (tx): Promise<WorldSaveReply> => {
    const locked = await lockWorld(tx, sessionId, world.id);
    if (locked?.draft_revision !== draftRevision) return { ok: false, reason: "conflict", message: "Чернетка щойно змінилася. Перегляньте її й збережіть ще раз." };
    const [rows, newest, count] = await Promise.all([
      tx.gameWorldNode.findMany({ where: { worldId: world.id }, orderBy: { nodeId: "asc" }, select: { doc: true } }),
      tx.gameWorldSave.findFirst({ where: { worldId: world.id }, orderBy: { id: "desc" }, select: { label: true, settings: true, nodes: true } }),
      tx.gameWorldSave.count({ where: { worldId: world.id } }),
    ]);
    const save = { label, settings: locked.settings, nodes: rows.map(({ doc }) => doc) };
    /// Та сама назва й той самий вміст — повтор після загубленої відповіді.
    if (!isDeepStrictEqual(newest, save)) {
      if (count >= SAVE_LIMITS.perWorld) return { ok: false, reason: "invalid", message: `Збережень уже ${SAVE_LIMITS.perWorld} — це межа. Видаліть непотрібне.` };
      await tx.gameWorldSave.create({ data: { worldId: world.id, label, settings: toJson(save.settings), nodes: toJson(save.nodes), createdByUserId: userId }, select: { id: true } });
    }
    return { ok: true, saves: await listSaves(world.id, tx) };
  }, LONG_TRANSACTION)));
}

export async function removeWorldSave({ sessionId, userId, sceneId }: Scene, id: number): Promise<WorldSaveReply> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return FORBIDDEN;
  return refuseWithoutTable((async () => {
    await prisma.gameWorldSave.deleteMany({ where: { id, worldId: world.id } });
    return { ok: true, saves: await listSaves(world.id) } as const;
  })());
}

export async function restoreWorldSave({ sessionId, userId, sceneId }: Scene, id: number, draftRevision: number): Promise<DraftReply> {
  const world = await findDraftWorld(sessionId, userId, sceneId);
  if (!world) return FORBIDDEN;
  return refuseWithoutTable((async () => {
    const save = await prisma.gameWorldSave.findFirst({ where: { id, worldId: world.id }, select: { settings: true, nodes: true } });
    return save ? putIntoDraft({ sessionId, userId, sceneId, worldId: world.id }, save, draftRevision) : MISSING;
  })());
}

/// Таблиця приходить на прод окремим SQL від власника: доти кнопка пояснює, а не ламає редактор.
const refuseWithoutTable = <Reply>(reply: Promise<Reply>): Promise<Reply | typeof CLOSED> =>
  reply.catch((error: unknown) => {
    if (!(error instanceof Error && "code" in error && error.code === "P2021")) throw error;
    console.error("Немає таблиці збережень світу", error);
    return CLOSED;
  });
