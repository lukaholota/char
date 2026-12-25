import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId: async () => signedIn.userId }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as lookRoute from "@/app/api/characters/[characterId]/world-look/route";
import * as prefabRoute from "@/app/api/world-prefabs/[prefabId]/route";
import * as prefabsRoute from "@/app/api/world-prefabs/route";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import { PREFAB_LIMITS } from "@/server/db/game-world-prefabs";
import { CHEST, createMill, createUser, look, resetWorlds, send } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const request = (method: string, body?: unknown) => new NextRequest("http://localhost/look", { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
async function callLook(userId: number | null, persId: number, body?: unknown) {
  signedIn.userId = userId;
  const context = { params: Promise.resolve({ characterId: String(persId) }) };
  const response = await (body === undefined ? lookRoute.GET(request("GET"), context) : lookRoute.PUT(request("PUT", body), context));
  return { status: response.status, body: await response.json() };
}
const createAsset = async (ownerUserId: number, purpose: AssetPurpose) => {
  const { id } = await prisma.worldAsset.create({ data: { ownerUserId, purpose, name: "Модель", author: "—", license: "own", rightsConfirmedAt: new Date() } });
  return id;
};
async function enterWithHero() {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  return { ...mill, persId: persId! };
}
const changeBody = (change: object) => ({ ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, ...change } });
const tall = changeBody({ heightCm: 200 });

describe("вигляд персонажа", () => {
  it("чернетку бачить лише власник, інші — тільки застосоване", async () => {
    const mill = await enterWithHero();
    expect((await callLook(mill.player.id, mill.persId)).body).toEqual({ revision: 1, look: null, draftRevision: 1, draft: null, model: null, weapons: [], sheet: { seed: mill.persId, race: "HUMAN_2014", className: "FIGHTER_2014", armor: null, weapons: [], hasShield: false } });
    expect(await callLook(mill.player.id, mill.persId, { change: "draft", draftRevision: 1, look: tall })).toMatchObject({ status: 200, body: { draft: tall, draftRevision: 2, look: null } });
    expect((await look(mill, mill.gm.id)).actors[0].look).toBeNull();
    expect((await callLook(mill.gm.id, mill.persId)).body).toEqual({ revision: 1, model: null });
    expect(await callLook(mill.player.id, mill.persId, { change: "apply", revision: 1, draftRevision: 2 })).toMatchObject({ status: 200, body: { draft: null, look: tall, revision: 2, draftRevision: 3 } });
    expect((await look(mill, mill.gm.id)).actors[0].look).toEqual(tall);
    expect(await callLook(mill.player.id, mill.persId, { change: "apply", revision: 2, draftRevision: 3 })).toEqual({ status: 409, body: { error: "no_draft" } });
    await callLook(mill.player.id, mill.persId, { change: "draft", draftRevision: 3, look: DEFAULT_APPEARANCE });
    expect(await callLook(mill.player.id, mill.persId, { change: "drop", draftRevision: 4 })).toMatchObject({ status: 200, body: { draft: null, look: tall } });
  });

  it("власникові видно, з чого скласти перший вигляд: лише вдягнена броня, щит окремо, зброя в порядку аркуша", async () => {
    const { gm, player, persId } = await enterWithHero();
    const [armors, weapons] = [await prisma.armor.findMany({ where: { ruleset: "RULES_2014" } }), await prisma.weapon.findMany({ where: { ruleset: "RULES_2014" } })];
    const findArmor = (name: string) => armors.find((armor) => armor.name === name)!.armorId;
    const findWeapon = (name: string) => weapons.find((weapon) => weapon.name === name)!.weaponId;
    await prisma.persArmor.create({ data: { persId, armorId: findArmor("PLATE"), equipped: false } });
    for (const name of ["SHIELD", "CHAIN_MAIL"]) await prisma.persArmor.create({ data: { persId, armorId: findArmor(name), equipped: true } });
    for (const name of ["LONGSWORD", "DAGGER"]) await prisma.persWeapon.create({ data: { persId, weaponId: findWeapon(name) } });
    const readSheet = async () => (await callLook(player.id, persId)).body.sheet;
    expect(await readSheet()).toEqual({ seed: persId, race: "HUMAN_2014", className: "FIGHTER_2014", armor: "CHAIN_MAIL", weapons: ["LONGSWORD", "DAGGER"], hasShield: true });
    await prisma.persArmor.updateMany({ where: { persId }, data: { equipped: false } });
    expect(await readSheet()).toMatchObject({ armor: null, hasShield: false });
    await prisma.pers.update({ where: { persId }, data: { wearsShield: true } });
    expect(await readSheet()).toMatchObject({ armor: null, hasShield: true });
    expect((await callLook(gm.id, persId)).body).not.toHaveProperty("sheet");
  });

  it("дві вкладки: друга дістає відмову, нічого не затирається", async () => {
    const { player, persId } = await enterWithHero();
    const save = (heightCm: number) => callLook(player.id, persId, { change: "draft", draftRevision: 1, look: changeBody({ heightCm }) });
    const replies = await Promise.all([save(150), save(160), save(170)]);
    expect(replies.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
    expect((await callLook(player.id, persId)).body).toMatchObject({ draftRevision: 2, draft: replies.find(({ status }) => status === 200)!.body.draft });
  });

  it("чужий персонаж і зіпсований рецепт відхиляються; майстер може лише прибрати модель", async () => {
    const { gm, player, persId } = await enterWithHero();
    const stranger = await createUser("stranger");
    const save = { change: "draft", draftRevision: 1, look: tall };
    expect((await callLook(null, persId, save)).status).toBe(401);
    for (const user of [gm, stranger]) expect((await callLook(user.id, persId, save)).status).toBe(404);
    expect(await callLook(stranger.id, persId)).toEqual(await callLook(stranger.id, 999_999));
    for (const look of [null, changeBody({ heightCm: 900 }), changeBody({ skin: "url(x)" })]) expect((await callLook(player.id, persId, { ...save, look })).status).toBe(400);
    expect((await callLook(player.id, persId, { ...save, junk: "я".repeat(40_000) })).status).toBe(413);

    const [own, prop, foreign] = [await createAsset(player.id, "character"), await createAsset(player.id, "prop"), await createAsset(gm.id, "character")];
    for (const assetId of [prop, foreign, 999_999]) expect(await callLook(player.id, persId, { change: "model", revision: 1, assetId })).toEqual({ status: 404, body: { error: "bad_asset" } });
    expect(await callLook(player.id, persId, { change: "model", revision: 1, assetId: own })).toMatchObject({ status: 200, body: { revision: 2, model: { assetId: own, version: 1 } } });
    expect((await callLook(gm.id, persId, { change: "model", revision: 2, assetId: foreign })).status).toBe(404);
    expect((await callLook(gm.id, persId, { change: "model", revision: 1, assetId: null })).status).toBe(409);
    expect(await callLook(gm.id, persId, { change: "model", revision: 2, assetId: null })).toEqual({ status: 200, body: { ok: true } });
    expect((await callLook(player.id, persId)).body).toMatchObject({ revision: 3, model: null });
  });

  it("два однакові мечі мають різний вигляд, чужу зброю не змінити", async () => {
    const { gm, player, persId } = await enterWithHero();
    const { weaponId } = await prisma.weapon.findFirstOrThrow({ orderBy: { weaponId: "asc" } });
    const [one, two] = [await prisma.persWeapon.create({ data: { persId, weaponId } }), await prisma.persWeapon.create({ data: { persId, weaponId } })];
    const blade = { version: 1, item: "sword", metal: "#c0c4c8", grip: "#3a2416" };
    const gear = await createAsset(player.id, "gear");
    const save = (persWeaponId: number, revision: number, extra = {}) => callLook(player.id, persId, { change: "weapon", persWeaponId, revision, look: blade, assetId: null, ...extra });
    expect((await save(one.persWeaponId, 5)).status).toBe(409);
    expect(await prisma.persWeaponLook.count()).toBe(0);
    expect((await save(one.persWeaponId, 1, { assetId: gear })).status).toBe(200);
    expect((await save(two.persWeaponId, 1, { look: { ...blade, metal: "#d9b36a" } })).status).toBe(200);
    expect((await save(one.persWeaponId, 1)).status).toBe(409);
    expect((await callLook(player.id, persId)).body.weapons).toEqual([
      { persWeaponId: one.persWeaponId, revision: 2, look: blade, model: { assetId: gear, version: 1 } },
      { persWeaponId: two.persWeaponId, revision: 2, look: { ...blade, metal: "#d9b36a" }, model: null },
    ]);
    expect((await callLook(gm.id, persId, { change: "weapon", persWeaponId: one.persWeaponId, revision: 2, look: blade, assetId: null })).status).toBe(404);
    expect((await save(999_999, 1)).body).toEqual({ error: "bad_weapon" });
  });
});

describe("особисті заготовки", () => {
  const callPrefab = async (userId: number, method: "GET" | "PUT" | "DELETE", id: number, body?: unknown) => {
    signedIn.userId = userId;
    const response = await prefabRoute[method](request(method, body), { params: Promise.resolve({ prefabId: String(id) }) });
    return { status: response.status, body: await response.json() };
  };
  const create = async (userId: number, body: unknown) => {
    signedIn.userId = userId;
    const response = await prefabsRoute.POST(request("POST", body));
    return { status: response.status, body: await response.json() };
  };

  it("власник зберігає, перейменовує, оновлює й видаляє; чужа й неіснуюча не відрізняються", async () => {
    const [owner, other] = [await createUser("owner"), await createUser("other")];
    const { status, body: prefab } = await create(owner.id, { name: " Скриня ", nodes: [CHEST] });
    expect([status, prefab]).toEqual([200, { id: expect.any(Number), name: "Скриня", revision: 1, nodeCount: 1, updatedAt: expect.any(String) }]);
    expect((await callPrefab(owner.id, "GET", prefab.id)).body.nodes).toEqual([CHEST]);
    for (const method of ["GET", "DELETE"] as const) expect(await callPrefab(other.id, method, prefab.id)).toEqual(await callPrefab(other.id, method, 999_999));
    expect((await callPrefab(other.id, "PUT", prefab.id, { name: "Моя", revision: 1 })).status).toBe(404);
    expect(await callPrefab(owner.id, "PUT", prefab.id, { name: "Дві скрині", revision: 1, nodes: [CHEST, { ...CHEST, id: "chest-two" }] })).toMatchObject({ status: 200, body: { revision: 2, nodeCount: 2 } });
    expect(await callPrefab(owner.id, "PUT", prefab.id, { name: "Стара вкладка", revision: 1 })).toMatchObject({ status: 409, body: { error: "conflict" } });
    expect(await callPrefab(owner.id, "PUT", prefab.id, { name: "Скрині", revision: 2 })).toMatchObject({ body: { name: "Скрині", nodeCount: 2 } });
    signedIn.userId = other.id;
    expect(await (await prefabsRoute.GET()).json()).toEqual({ prefabs: [] });
    expect((await callPrefab(owner.id, "DELETE", prefab.id)).status).toBe(200);
    expect((await callPrefab(owner.id, "GET", prefab.id)).status).toBe(404);
  });

  it("порожнє, зіпсоване, завелике й понад межу відхиляється українською", async () => {
    const owner = await createUser("owner");
    const bad = [{ name: "", nodes: [CHEST] }, { name: "Без предметів" }, { name: "Порожня", nodes: [] }, { name: "Зіпсована", nodes: [{ ...CHEST, html: "<script>" }] }, { name: "Завелика", nodes: Array(PREFAB_LIMITS.nodes + 1).fill(CHEST) }];
    for (const body of bad) expect((await create(owner.id, body)).status).toBe(400);
    await prisma.worldPrefab.createMany({ data: Array.from({ length: PREFAB_LIMITS.perOwner - 1 }, () => ({ ownerUserId: owner.id, name: "—", nodeCount: 0, nodes: [] })) });
    const replies = await Promise.all([1, 2, 3].map(() => create(owner.id, { name: "Остання", nodes: [CHEST] })));
    expect(replies.map(({ status }) => status).sort()).toEqual([200, 409, 409]);
  });
});
