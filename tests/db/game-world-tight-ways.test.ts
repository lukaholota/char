import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { addMapCreatures } from "@/server/db/game-map-creatures";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { PARKING, TIGHT_NODES, TIGHT_WAYS } from "../fixtures/world3d/tight-ways";
import { createMill, edit, look, planOnClient, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

type Walker = { key: string; userId: number; ref: Mill["actor"] | { kind: "creature"; creatureId: number } };
let mill: Mill;
let walkers: Record<"MEDIUM" | "LARGE", Walker>;

beforeAll(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
  mill = await createMill();
  const { sessionId, sceneId, gm, player, actor } = mill;
  const saved = await saveWorldDraft(sessionId, gm.id, sceneId, TIGHT_NODES.map((node) => edit(node.id, null, node)), null);
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  expect(await publishWorldDraft(sessionId, gm.id, sceneId, saved.draftRevision)).toMatchObject({ ok: true });
  expect(await addMapCreatures(sessionId, gm.id, { creatureKey: "ogre", ruleset: "RULES_2014", count: 1 })).toMatchObject({ ok: true });
  const { id: creatureId } = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSceneId: sceneId } });
  walkers = {
    MEDIUM: { key: `hero:${actor.memberId}`, userId: player.id, ref: actor },
    LARGE: { key: `creature:${creatureId}`, userId: gm.id, ref: { kind: "creature", creatureId } },
  };
});
afterAll(disconnectDatabase);

const readWalker = async ({ key, userId }: Walker) => {
  const { actors, geometryKey } = await look(mill, userId);
  const { at, revision, size } = actors.find((actor) => actor.key === key)!;
  return { at, size, expect: { actorRev: revision, geometryKey } };
};

describe("екран і сервер про вузькі, низькі й круті місця", () => {
  it.each(TIGHT_WAYS)("$name: одна відповідь", async (way) => {
    const { from, goal, size } = way;
    const mode = way.modeAtTable ?? way.mode;
    const walker = walkers[size];
    /// Інакше відмову дало б зайняте місце, а не габарит.
    const other = size === "LARGE" ? "MEDIUM" : "LARGE";
    expect(await send(mill, mill.gm.id, { kind: "place", actor: walkers[other].ref, goal: [...PARKING[other]] })).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: walker.ref, goal: [...from] })).toMatchObject({ ok: true });
    const start = await readWalker(walker);
    expect(start.size).toBe(size);
    const shown = await planOnClient(mill, walker.userId, goal, [], walker.key).catch(() => null);
    expect(shown?.mode ?? null).toBe(mode);
    const move = async (by: "walk" | "climb" | "jump", to = goal) => send(mill, walker.userId, { kind: "move", actor: walker.ref, expect: (await readWalker(walker)).expect, goal: [...to], mode: by });
    for (const wrong of (["walk", "climb", "jump"] as const).slice(0, mode === null ? 3 : mode === "walk" ? 0 : 1)) expect(await move(wrong), wrong).toMatchObject({ ok: false });
    expect((await readWalker(walker)).at).toEqual(start.at);
    if (!shown || shown.mode !== mode || mode === null) return;
    expect(await move(mode as "walk" | "climb", shown.goal)).toMatchObject({ ok: true });
    expect((await readWalker(walker)).at).toEqual(shown.goal);
    if (way.modeAtTable) expect(Object.values((await look(mill, walker.userId)).runtime.openings ?? {})).toContain("open");
  });
});
