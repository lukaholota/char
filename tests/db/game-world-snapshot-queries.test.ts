import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import { prisma } from "@/lib/prisma";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { startCombat } from "@/server/db/game-combat";
import { ACTOR_SELECT, listWorldActorRows } from "@/server/db/game-world-actors";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, createUser, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, findMagic, findWeapon, placeLoot, putChest, type Hero } from "./game-world-table";
import { listQueries } from "./query-log";
import { call } from "./world-http-setup";

vi.setConfig({ testTimeout: 60_000 });
/// Разом із трьома запитами доступу: хто це, чи він за столом, чи не архів.
const QUERY_LIMIT = 20;

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function createAsset(ownerUserId: number, purpose: "character" | "creature", report: object = {}) {
  const { id } = await prisma.worldAsset.create({ data: { ownerUserId, purpose, name: "Модель", author: "Автор", license: "own", rightsConfirmedAt: new Date(), currentVersion: 2 } });
  await prisma.worldAssetVersion.createMany({ data: [1, 2].map((version) => ({ assetId: id, version, sourceDigest: String(id).padStart(64, "0"), sourceBytes: 1, storedBytes: 1, storageKey: `query-test/${id}/${version}`, files: [], report })) });
  return id;
}

const wear = (hero: Hero, assetId: number) => prisma.persAppearance.create({ data: { persId: hero.persId, assetId, recipe: { v: 1 } } });

async function seeByHeroes(mill: Mill) {
  const { document } = await look(mill, mill.gm.id);
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, sight: "heroes" });
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

/// Кімната, де є все, за чим знімок ходить у базу.
async function fillRoom() {
  const { mill, arwen, borin } = await createTable();
  await putChest(mill);
  await seeByHeroes(mill);
  const goblin = await addGoblin(mill, [-15_000, 0, 6800]);
  await prisma.gameWorldActor.updateMany({ where: { creatureId: goblin.creatureId }, data: { assetId: await createAsset(mill.gm.id, "creature", { rig: "file", acts: { idle: "Idle" } }), assetVersion: 1 } });
  await wear(arwen, await createAsset(arwen.userId, "character"));
  const [sword, potion] = [await findWeapon("LONGSWORD"), await findMagic({ itemType: "POTION" })];
  await placeLoot(mill, sword);
  await placeLoot(mill, potion, { isUnidentified: true, disguise: "Пляшечка" });
  await placeLoot(mill, { kind: "armor", id: (await prisma.armor.findFirstOrThrow({ where: { ruleset: "RULES_2014" } })).armorId }, { nodeId: "chest-new", isHidden: true });
  const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: sword.id } });
  expect(await send(mill, arwen.userId, { kind: "loot-give", actor: arwen.actor, item: { kind: "weapon", id: persWeaponId }, quantity: 1, toMemberId: borin.memberId })).toMatchObject({ ok: true });
  await startCombat(mill.sessionId, mill.gm.id);
  expect(await send(mill, mill.gm.id, { kind: "zone-cast", actor: arwen.actor, spell: "spike-growth", volume: { shape: "cylinder", origin: [-15_000, 0, 8000], sizeFeet: 20, heightFeet: 5 }, rollKey: null })).toMatchObject({ ok: true });
  return { mill, arwen, borin, goblin };
}

it("знімок повної сцени коштує базі не більше двадцяти запитів", async () => {
  const { mill, arwen, borin } = await fillRoom();
  const read = async (userId: number) => JSON.parse((await call(worldRoute.GET, mill, userId)).text) as WorldSnapshot;
  const shown = await read(borin.userId);
  expect([shown.actors.length, shown.actors.filter(({ model }) => model).length, shown.zones.length, shown.loot.items.length, shown.loot.requests.length, shown.turn !== undefined]).toEqual([3, 2, 1, 2, 1, true]);
  for (const userId of [mill.gm.id, arwen.userId, borin.userId]) {
    await read(userId);
    const queries = await listQueries(() => read(userId));
    expect(queries.length, queries.join("\n")).toBeLessThanOrEqual(QUERY_LIMIT);
  }
});

it("зміну листа читають раз на сцену, скільки б людей на неї не дивилося", async () => {
  const { mill, arwen, borin } = await fillRoom();
  const watchers = await Promise.all(["third", "fourth", "fifth"].map(createUser));
  await prisma.gameSessionMember.createMany({ data: watchers.map(({ id }) => ({ gameSessionId: mill.sessionId, userId: id, role: "PLAYER" })) });
  const countReads = async (userIds: readonly number[]) => {
    await prisma.pers.updateMany({ data: { currentHp: { decrement: 1 } } });
    const queries = await listQueries(() => Promise.all(userIds.map(async (userId) => expect((await call(worldRoute.GET, mill, userId)).status).toBe(200))));
    const count = (part: string) => queries.filter((text) => text.includes(part)).length;
    return { scenes: count("m.hero_slot = 0"), stamps: count("md5(string_agg"), sheets: count('FROM "public"."pers" ') };
  };
  await countReads([mill.gm.id]);
  const [two, six] = [await countReads([arwen.userId, borin.userId]), await countReads([mill.gm.id, arwen.userId, borin.userId, ...watchers.map(({ id }) => id)])];
  expect(two.sheets).toBeGreaterThan(0);
  expect([two.stamps, six.stamps], JSON.stringify({ two, six })).toEqual([two.scenes, six.scenes]);
  expect(six.scenes).toBeLessThan(6);
  expect(six.sheets, JSON.stringify({ two, six })).toBeLessThanOrEqual(two.sheets);
});

it("сирий рядок учасника каже те саме, що й вибір Prisma", async () => {
  const { mill, arwen, borin, goblin } = await fillRoom();
  const { worldId } = await prisma.gameWorldActor.findFirstOrThrow({ select: { worldId: true } });
  await prisma.persWildshape.createMany({ data: [{ persId: borin.persId, creatureKey: "wolf", isActive: true }, { persId: borin.persId, creatureKey: "cat" }] });
  await prisma.gameSessionMember.update({ where: { id: borin.memberId }, data: { conditions: ["prone"], exhaustionLevel: 2 } });
  await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { controllerMemberId: arwen.memberId, conditions: ["prone"], lightBrightFeet: 10, lightDimFeet: 20 } });
  await prisma.gameSceneHeroToken.updateMany({ where: { memberId: arwen.memberId }, data: { lightBrightFeet: 20, lightDimFeet: 40, darkvisionFeet: 60 } });
  const rows = await listWorldActorRows(worldId);
  expect(rows.map(({ token: _token, ...row }) => row)).toEqual(await prisma.gameWorldActor.findMany({ where: { worldId }, orderBy: { id: "asc" }, select: ACTOR_SELECT }));
  const findToken = (memberId: number | null) => rows.find((row) => row.memberId === memberId)?.token;
  expect([findToken(arwen.memberId), findToken(null)]).toEqual([{ lightBrightFeet: 20, lightDimFeet: 40, darkvisionFeet: 60 }, { lightBrightFeet: 10, lightDimFeet: 20, darkvisionFeet: null }]);
});
