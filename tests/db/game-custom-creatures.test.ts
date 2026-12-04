import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: async () => undefined, deleteMediaObject: async () => undefined }));

import { editCreatureStatblock } from "@/server/db/creature-edit";
import { addMapCreatures } from "@/server/db/game-map-creatures";
import { createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { refreshLinkedCreatures, refreshRolledCreatures } from "@/server/db/linked-creatures";
import { findRoomCreature } from "@/server/db/room-creatures";
import { setActiveSceneMap } from "./game-scene-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(resetUserData);
afterAll(disconnectDatabase);

const createUser = (label: string) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@npc.test`, name: label } });

async function createPers(userId: number, name: string) {
  const cls = await prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } });
  const race = await prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } });
  const background = await prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } });
  const pers = await prisma.pers.create({ data: { userId, name, ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 10, maxHp: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
  return pers.persId;
}

async function createTable() {
  const gm = await createUser("gm");
  const player = await createUser("player");
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  await setActiveSceneMap(sessionId, gm.id, new Blob([new Uint8Array(bytes)], { type: "image/png" }));
  return { gm, player, sessionId };
}

const addCreatures = (sessionId: number, userId: number, creatureKey: string, count = 1, customName: string | null = null) => addMapCreatures(sessionId, userId, { creatureKey, ruleset: "RULES_2014", count, customName });
const listRows = (sessionId: number) => prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId }, orderBy: { id: "asc" } });

describe("НІП на основі персонажа", () => {
  it("чужого персонажа не віддає, а власний стає статблоком без id власника", async () => {
    const { gm, player, sessionId } = await createTable();
    expect((await addCreatures(sessionId, gm.id, `pers-${await createPers(player.id, "Чужий")}`)).ok).toBe(false);
    expect(await listRows(sessionId)).toEqual([]);

    const persId = await createPers(gm.id, "Барон");
    expect((await addCreatures(sessionId, gm.id, `pers-${persId}`)).ok).toBe(true);
    const [row] = await listRows(sessionId);
    expect(row).toMatchObject({ customName: "Барон", hpMax: 10 });
    const creature = await findRoomCreature(row.creatureKey, "RULES_2014");
    expect(creature).toMatchObject({ name: "Барон", persId });
    expect(creature).not.toHaveProperty("linkedByUserId");
  });

  it("зміни листа доходять до статблока й хітів, а після втрати доступу лишається останній знімок", async () => {
    const { gm, player, sessionId } = await createTable();
    const persId = await createPers(gm.id, "Барон");
    await addCreatures(sessionId, gm.id, `pers-${persId}`);
    const [before] = await listRows(sessionId);
    await prisma.gameMapCreature.update({ where: { id: before.id }, data: { hpCurrent: 4 } });

    await prisma.pers.update({ where: { persId }, data: { maxHp: 30, str: 18 } });
    await refreshRolledCreatures(sessionId, [before.id]);
    expect((await listRows(sessionId))[0]).toMatchObject({ hpMax: 30, hpCurrent: 24 });
    expect((await findRoomCreature(before.creatureKey, "RULES_2014"))!.strength).toContain("18");

    await prisma.pers.update({ where: { persId }, data: { userId: player.id, str: 8 } });
    await refreshLinkedCreatures([before.creatureKey]);
    expect((await findRoomCreature(before.creatureKey, "RULES_2014"))!.strength).toContain("18");
    expect(await editCreatureStatblock(sessionId, gm.id, before.id, { name: "Інший" })).toMatchObject({ ok: false });
  });
});

describe("правка статблока в грі", () => {
  it("змінює однакових істот на сцені разом із хітами, а інших не чіпає", async () => {
    const { gm, player, sessionId } = await createTable();
    await addCreatures(sessionId, gm.id, "goblin", 2);
    await addCreatures(sessionId, gm.id, "goblin", 1, "Ватажок");
    const [first, , leader] = await listRows(sessionId);
    expect(await editCreatureStatblock(sessionId, player.id, first.id, { hp: "40" })).toEqual({ ok: false, error: "forbidden" });

    expect(await editCreatureStatblock(sessionId, gm.id, first.id, { hp: "40", strength: 18 })).toEqual({ ok: true, value: null });
    const rows = await listRows(sessionId);
    expect(rows.map((row) => row.hpMax)).toEqual([40, 40, leader.hpMax]);
    expect(rows[2].creatureKey).toBe("goblin");
    expect(rows[0].creatureKey).toBe(rows[1].creatureKey);
    const original = await findRoomCreature("goblin", "RULES_2014");
    expect(await findRoomCreature(rows[0].creatureKey, "RULES_2014")).toMatchObject({ hp: "40", strength: "18 (+4)", actions: original!.actions });

    expect((await editCreatureStatblock(sessionId, gm.id, first.id, { name: "Гоблін-велет" })).ok).toBe(true);
    expect(await findRoomCreature((await listRows(sessionId))[1].creatureKey, "RULES_2014")).toMatchObject({ name: "Гоблін-велет", hp: "40" });
  });
});
