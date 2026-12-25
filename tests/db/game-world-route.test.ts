import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId: async () => signedIn.userId }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as draftRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/draft/route";
import * as publishRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/publish/route";
import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import type { WorldNode } from "@/rules/world3d/nodes";
import { activateGameScene, createGameScene } from "@/server/db/game-scenes";
import { setGameSessionArchived } from "@/server/db/game-sessions";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, buildMove, CHEST, createMill, createUser, edit, GALLERY, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

type Handler = (request: NextRequest, context: { params: Promise<{ id: string; sceneId: string }> }) => Promise<Response>;

async function call(handler: Handler, mill: Pick<Mill, "sessionId" | "sceneId">, userId: number | null, body?: unknown) {
  signedIn.userId = userId;
  const init = body === undefined ? {} : { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) };
  const response = await handler(new NextRequest("http://localhost/world", init), { params: Promise.resolve({ id: String(mill.sessionId), sceneId: String(mill.sceneId) }) });
  return { status: response.status, cache: response.headers.get("Cache-Control"), text: await response.text() };
}

const enter = () => ({ v: 1, commandId: randomUUID(), kind: "enter" });
const draftSave = { edits: [edit(CHEST.id, null, CHEST)] };

describe("хто потрапляє в маршрути світу", () => {
  it("кожна роль бачить своє, а відмова не каже, чи є тут світ", async () => {
    const mill = await createMill();
    const [viewer, stranger] = [await createUser("viewer"), await createUser("stranger")];
    await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: viewer.id, role: "PLAYER" } });
    const hidden = await createGameScene(mill.sessionId, mill.gm.id, "Таємний льох", { kind: "world", template: "mill" });
    if (!hidden.ok) throw new Error(hidden.error);
    const secret = { ...mill, sceneId: hidden.value.id };
    await activateGameScene(mill.sessionId, mill.gm.id, mill.sceneId);

    const read = (userId: number | null, target: Pick<Mill, "sessionId" | "sceneId"> = mill) => call(worldRoute.GET, target, userId).then((response) => response.status);
    expect(await Promise.all([null].map((userId) => read(userId)))).toEqual([401]);
    expect(await read(stranger.id)).toBe(403);
    for (const userId of [mill.gm.id, mill.player.id, viewer.id]) expect(await read(userId)).toBe(200);
    expect(await read(mill.gm.id, secret)).toBe(200);
    const [closed, missing] = [await call(worldRoute.GET, secret, mill.player.id), await call(worldRoute.GET, { ...mill, sceneId: 999_999 }, mill.player.id)];
    expect(closed).toEqual(missing);
    expect(closed).toEqual({ status: 404, cache: "no-store, private", text: '{"error":"bad_scene"}' });

    for (const userId of [mill.player.id, viewer.id]) {
      expect((await call(draftRoute.GET, mill, userId)).status).toBe(403);
      expect((await call(draftRoute.POST, mill, userId, draftSave)).text).toContain('"forbidden"');
      expect((await call(publishRoute.POST, mill, userId, { draftRevision: 1 })).text).toContain('"forbidden"');
      expect((await call(publishRoute.POST, mill, userId, { draftRevision: 1, restore: 1 })).text).toContain('"forbidden"');
    }
    expect((await call(draftRoute.GET, mill, mill.gm.id)).status).toBe(200);
  });

  it("архів лише показує, вимкнена 3D закриває все", async () => {
    const mill = await createMill();
    await setGameSessionArchived(mill.sessionId, mill.gm.id, true);
    expect((await call(worldRoute.GET, mill, mill.player.id)).status).toBe(200);
    expect((await call(worldRoute.POST, mill, mill.player.id, enter())).text).toContain('"archived"');
    expect((await call(draftRoute.GET, mill, mill.gm.id)).status).toBe(403);
    vi.stubEnv("WORLD_3D_ACCESS", "");
    for (const handler of [worldRoute.GET, draftRoute.GET]) expect((await call(handler, mill, mill.gm.id)).status).toBe(404);
  });

  it("завелике, зіпсоване й чуже тіло відхиляються без сліду в базі", async () => {
    const mill = await createMill();
    const post = (handler: Handler, body: unknown) => call(handler, mill, mill.gm.id, body).then((response) => response.status);
    expect(await post(worldRoute.POST, { ...enter(), junk: "я".repeat(5000) })).toBe(413);
    expect(await post(draftRoute.POST, " ".repeat(4 * 1024 * 1024 + 1))).toBe(413);
    expect(await post(publishRoute.POST, " ".repeat(2000))).toBe(413);
    for (const body of ["", "{", "null", { ...enter(), kind: "drop" }, { ...enter(), commandId: "1" }, { ...enter(), v: 2 }]) expect(await post(worldRoute.POST, body)).toBe(400);
    for (const doc of [{ ...CHEST, model: "__proto__" }, { ...CHEST, yaw: 1e9 }, { ...CHEST, html: "<script>" }, { ...CHEST, id: "інше" }]) expect(await post(draftRoute.POST, { edits: [edit(CHEST.id, null, doc as WorldNode)] })).toBe(400);
    expect(await post(publishRoute.POST, { draftRevision: -1 })).toBe(400);
    expect(await prisma.gameWorld.findFirstOrThrow()).toMatchObject({ draftRevision: 1, publishedRevision: 1, runtimeRevision: 1 });
  });
});

describe("таємниці майстра не доходять до гравця жодним шляхом", () => {
  const SECRET = "zmiina-taiemnytsia";

  it("ні в знімку, ні у відповідях, ні в ключі геометрії", async () => {
    const mill = await createMill();
    const { sessionId, sceneId, gm, player } = mill;
    await send(mill, player.id, { kind: "enter" });
    const before = await look(mill, player.id);
    const secrets: WorldNode[] = [
      { ...CHEST, id: `${SECRET}-chest`, name: SECRET, isSecret: true },
      { id: `${SECRET}-note`, kind: "zone", at: [0, 0, 0], yaw: 0, size: [1000, 1000, 1000], use: "note", name: SECRET },
      { id: `${SECRET}-slab`, kind: "slab", at: [-24_000, 0, 9000], yaw: 0, size: [2000, 200, 2000], material: "planks", holes: [], isSecret: true, name: SECRET },
    ];
    expect(await saveWorldDraft(sessionId, gm.id, sceneId, secrets.map((doc) => edit(doc.id, null, doc)), null)).toMatchObject({ ok: true });
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 2)).toMatchObject({ ok: true });
    const goblin = await addGoblin(mill, [-7500, GALLERY[1], -500]);
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: ["invisible"], customName: SECRET } });

    const seen = await call(worldRoute.GET, mill, player.id);
    expect(seen.text).not.toContain(SECRET);
    expect(seen.text).not.toContain(`creature:${goblin.creatureId}`);
    expect((await look(mill, player.id)).geometryKey).toBe(before.geometryKey);
    expect((await look(mill, gm.id)).geometryKey).not.toBe((await look(mill, player.id)).geometryKey);
    const replies = await Promise.all([
      call(worldRoute.POST, mill, player.id, { v: 1, commandId: randomUUID(), kind: "light", nodeId: `${SECRET}-chest`, state: "on" }),
      call(worldRoute.POST, mill, player.id, { v: 1, commandId: randomUUID(), kind: "light", nodeId: "nothing-here", state: "on" }),
    ]);
    expect(replies[0]).toEqual(replies[1]);
  });

  it("під ногами таємна підлога — гравець бачить, що стоїть, але не бачить чиєї", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY));
    const gallery = await prisma.gameWorldNode.findFirstOrThrow({ where: { nodeId: "mill-gallery" } });
    await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit("mill-gallery", 1, { ...(gallery.doc as unknown as WorldNode), isSecret: true })], null);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 2)).toMatchObject({ ok: true });
    expect((await look(mill, mill.player.id)).actors[0].supportId).toBeNull();
    expect((await look(mill, mill.gm.id)).actors[0].supportId).toBe("mill-gallery");
  });
});
