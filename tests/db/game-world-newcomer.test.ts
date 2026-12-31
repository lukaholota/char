import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as newcomerRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/newcomer/route";
import type { Vec3Mm } from "@/rules/world3d/units";
import { addMapCreatures } from "@/server/db/game-map-creatures";
import { createMill, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { call } from "./world-http-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const YARD: Vec3Mm = [-8000, 0, 5000];
const read = (mill: Mill, userId: number, query: string) => call(newcomerRoute.GET as never, mill, userId, { query });

async function addBear(mill: Mill) {
  expect(await addMapCreatures(mill.sessionId, mill.gm.id, { creatureKey: "brown-bear", ruleset: "RULES_2014", count: 1 })).toMatchObject({ ok: true });
  return (await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSceneId: mill.sceneId }, orderBy: { id: "desc" } })).id;
}

it("у руці майстра той самий вигляд, з яким учасник постане на сцені", async () => {
  const mill = await createMill();
  const creatureId = await addBear(mill);
  for (const [query, actor] of [[`?hero=${mill.actor.memberId}`, mill.actor], [`?creature=${creatureId}`, { kind: "creature", creatureId }]] as const) {
    const reply = await read(mill, mill.gm.id, query);
    expect(reply.status).toBe(200);
    const inHand = JSON.parse(reply.text);
    expect(await send(mill, mill.gm.id, { kind: "place", actor, goal: [...YARD] })).toMatchObject({ ok: true });
    const key = actor.kind === "hero" ? `hero:${actor.memberId}` : `creature:${actor.creatureId}`;
    const placed = (await look(mill, mill.gm.id)).actors.find((candidate) => candidate.key === key)!;
    expect(placed).toMatchObject(inHand);
    expect(inHand.size).toBe(actor.kind === "hero" ? "MEDIUM" : "LARGE");
  }
});

it("герой у подобі ведмедя — у руці ведмідь", async () => {
  const mill = await createMill();
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  await prisma.persWildshape.create({ data: { persId: persId!, creatureKey: "brown-bear", isActive: true } });
  expect(JSON.parse((await read(mill, mill.gm.id, `?hero=${mill.actor.memberId}`)).text)).toMatchObject({ size: "LARGE" });
});

it("вигляд ще не поставленого бачить лише майстер цієї кімнати й лише своїх", async () => {
  const [mill, other] = [await createMill(), await createMill()];
  const [ownId, foreignId] = [await addBear(mill), await addBear(other)];
  expect((await read(mill, mill.player.id, `?creature=${ownId}`)).status).toBe(403);
  expect((await read(mill, other.gm.id, `?creature=${ownId}`)).status).not.toBe(200);
  expect((await read(mill, mill.gm.id, `?creature=${foreignId}`)).status).toBe(404);
  expect((await read(mill, mill.gm.id, `?hero=${other.actor.memberId}`)).status).toBe(404);
  for (const query of ["", "?hero=0", "?creature=abc"]) expect((await read(mill, mill.gm.id, query)).status).toBe(400);
});
