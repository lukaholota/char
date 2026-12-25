import { NextResponse, type NextRequest } from "next/server";
import type { WorldNode } from "@/rules/world3d/nodes";
import { readNodes } from "@/rules/world3d/edit/presets";
import { rowNumber } from "@/rules/world3d/row-number";
import { PREFAB_LIMITS, type PrefabReply } from "@/server/db/game-world-prefabs";
import { NO_STORE_HEADERS } from "@/server/game-sessions/game-session-request";
import { readBoundedJson } from "@/server/game-sessions/world-request";

const PREFAB_BYTES = 1024 * 1024;
const REFUSALS = {
  missing: [404, "Цієї заготовки вже немає"],
  conflict: [409, "Заготовку щойно змінено в іншій вкладці. Оновіть список."],
  quota: [409, `У вас уже ${PREFAB_LIMITS.perOwner} заготовок — це межа. Видаліть непотрібні.`],
} as const;

export const respondWithRefusal = (reason: keyof typeof REFUSALS) => explain(REFUSALS[reason][0], reason, REFUSALS[reason][1]);
export const respondWithPrefab = (reply: PrefabReply) => (reply.ok ? NextResponse.json(reply.prefab, { headers: NO_STORE_HEADERS }) : respondWithRefusal(reply.reason));
const explain = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status, headers: NO_STORE_HEADERS });

/// nodes null — у запиті їх немає: заготовку лише перейменовують. revision null — її не названо або вона неможлива.
export async function readPrefabForm(request: NextRequest): Promise<{ name: string; nodes: WorldNode[] | null; revision: number | null } | NextResponse> {
  const body = await readBoundedJson(request, PREFAB_BYTES);
  if (body instanceof NextResponse) return body;
  const { name, nodes, revision: rawRevision } = (body ?? {}) as Record<string, unknown>;
  const revision = rowNumber.safeParse(rawRevision).data ?? null;
  const title = typeof name === "string" ? name.trim() : "";
  if (!title || title.length > PREFAB_LIMITS.name) return explain(400, "bad_prefab", `Назвіть заготовку: до ${PREFAB_LIMITS.name} символів`);
  if (nodes === undefined) return { name: title, nodes: null, revision };
  if (!Array.isArray(nodes) || !nodes.length || nodes.length > PREFAB_LIMITS.nodes) return explain(400, "bad_prefab", `У заготовці має бути від 1 до ${PREFAB_LIMITS.nodes} предметів`);
  const read = readNodes(nodes);
  if (read.broken.length) return explain(400, "bad_prefab", `Заготовку не збережено: «${read.broken[0]}» має розмір або отвори поза межами. Виправте це у сцені й збережіть ще раз.`);
  return { name: title, nodes: read.nodes, revision };
}
