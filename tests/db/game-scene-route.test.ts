import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId: async () => signedIn.userId }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn() }));

import { POST } from "@/app/api/game-sessions/[id]/scenes/route";
import { createGameSession } from "@/server/db/game-sessions";

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const createUser = () => prisma.user.create({ data: { email: `${randomUUID()}@scene-route.test`, name: "Майстер" } });

async function saveScene(sessionId: number, fields: Record<string, string | Blob>) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  const response = await POST(new NextRequest(`http://localhost/api/game-sessions/${sessionId}/scenes`, { method: "POST", body }), { params: Promise.resolve({ id: String(sessionId) }) });
  return response.json();
}

it("маршрут сцен створює сцену з мапою, перейменовує її й не пускає чужих", async () => {
  const [gm, stranger] = [await createUser(), await createUser()];
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  const pixels = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  const file = new Blob([new Uint8Array(pixels)], { type: "image/png" });
  const findScene = () => prisma.gameScene.findFirst({ where: { sessionId, name: { startsWith: "Вежа" } } });

  expect(await saveScene(sessionId, { name: "Вежа", file })).toMatchObject({ ok: false });
  signedIn.userId = stranger.id;
  expect(await saveScene(sessionId, { name: "Вежа", file })).toMatchObject({ ok: false });
  expect(await findScene()).toBeNull();

  signedIn.userId = gm.id;
  expect(await saveScene(sessionId, { name: "Вежа", folder: "Замок", file })).toMatchObject({ ok: true });
  const scene = (await findScene())!;
  expect(scene).toMatchObject({ folder: "Замок", mapImageKey: expect.stringContaining(`games/${sessionId}/map/`) });

  expect(await saveScene(sessionId, { sceneId: String(scene.id), name: "Вежа магів", folder: "" })).toMatchObject({ ok: true });
  expect(await findScene()).toMatchObject({ id: scene.id, name: "Вежа магів", folder: "", mapImageKey: scene.mapImageKey });
});
