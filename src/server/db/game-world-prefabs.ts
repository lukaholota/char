import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { WorldNode } from "@/rules/world3d/nodes";
import { readWorldNodes, toJson } from "@/server/db/game-world-documents";

export const PREFAB_LIMITS = { perOwner: 200, nodes: 500, name: 80 } as const;
export type PrefabSummary = { id: number; name: string; revision: number; nodeCount: number; updatedAt: string };
export type Prefab = PrefabSummary & { nodes: WorldNode[] };
export type PrefabReply = { ok: true; prefab: PrefabSummary } | { ok: false; reason: "missing" | "conflict" | "quota" };

const SUMMARY = { id: true, name: true, revision: true, nodeCount: true, updatedAt: true } as const;
const summarize = ({ updatedAt, ...row }: Prisma.WorldPrefabGetPayload<{ select: typeof SUMMARY }>): PrefabSummary => ({ ...row, updatedAt: updatedAt.toISOString() });

export async function listPrefabs(ownerUserId: number): Promise<PrefabSummary[]> {
  return (await prisma.worldPrefab.findMany({ where: { ownerUserId }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: SUMMARY })).map(summarize);
}

export async function findPrefab(ownerUserId: number, id: number): Promise<Prefab | null> {
  const row = await prisma.worldPrefab.findFirst({ where: { id, ownerUserId }, select: { ...SUMMARY, nodes: true } });
  if (!row) return null;
  const { nodes, ...summary } = row;
  return { ...summarize(summary), nodes: readWorldNodes(nodes) };
}

export function createPrefab(ownerUserId: number, name: string, nodes: readonly WorldNode[]): Promise<PrefabReply> {
  return prisma.$transaction(async (tx): Promise<PrefabReply> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('world_prefab'), ${ownerUserId})`;
    if ((await tx.worldPrefab.count({ where: { ownerUserId } })) >= PREFAB_LIMITS.perOwner) return { ok: false, reason: "quota" };
    return { ok: true, prefab: summarize(await tx.worldPrefab.create({ data: { ownerUserId, name, nodes: toJson(nodes), nodeCount: nodes.length }, select: SUMMARY })) };
  });
}

/// nodes null — лише перейменувати. Стара ревізія означає, що заготовку вже змінила інша вкладка.
export async function updatePrefab(ownerUserId: number, id: number, revision: number, name: string, nodes: readonly WorldNode[] | null): Promise<PrefabReply> {
  const content = nodes ? { nodes: toJson(nodes), nodeCount: nodes.length } : {};
  const [saved] = await prisma.worldPrefab.updateManyAndReturn({ where: { id, ownerUserId, revision }, data: { ...content, name, revision: { increment: 1 }, updatedAt: new Date() }, select: SUMMARY });
  if (saved) return { ok: true, prefab: summarize(saved) };
  return { ok: false, reason: (await prisma.worldPrefab.count({ where: { id, ownerUserId } })) ? "conflict" : "missing" };
}

export async function deletePrefab(ownerUserId: number, id: number): Promise<boolean> {
  return (await prisma.worldPrefab.deleteMany({ where: { id, ownerUserId } })).count === 1;
}
