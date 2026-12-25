import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId: async () => signedIn.userId }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as creatureModelRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/model/route";
import * as actsRoute from "@/app/api/world-assets/[assetId]/acts/route";
import * as assetRoute from "@/app/api/world-assets/[assetId]/route";
import * as libraryRoute from "@/app/api/world-assets/route";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import type { ClipActs } from "@/rules/world3d/assets/clip-acts";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import { copyGameSession, copySceneToCampaign } from "@/server/db/game-campaign-copy";
import { setGameSessionArchived } from "@/server/db/game-sessions";
import { findRoomAssetFile, grantAsset, revokeAsset } from "@/server/db/world-asset-access";
import { findUnusedAssets, findAssetLibrary, hideAsset } from "@/server/db/world-assets";
import { findWorldViewer } from "@/server/db/game-worlds";
import { saveModel } from "@/server/media/world3d/save-model";
import { draftBox } from "../rules/world3d/assets/build-glb";
import { writeWolfGlb } from "../routes/world3d/wolf-glb";
import { addGoblin, createMill, createUser, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const folder = mkdtempSync(join(tmpdir(), "creature-models-test-"));
let wolf: Uint8Array;
let otherWolf: Uint8Array;

beforeAll(async () => {
  wolf = (await writeWolfGlb()).bytes;
  otherWolf = (await writeWolfGlb(["Wolf_Idle", "Wolf_Run", "Wolf_Howl"])).bytes;
});
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  vi.stubEnv("WORLD_ASSET_DIR", folder);
  await resetWorlds();
  rmSync(join(folder, "models"), { recursive: true, force: true });
});
afterAll(async () => {
  rmSync(folder, { recursive: true, force: true });
  await disconnectDatabase();
});

const listStoredFolders = () => (existsSync(join(folder, "models")) ? readdirSync(join(folder, "models")) : []);
const WOLF_ACTS: ClipActs = { idle: "Wolf_Idle", walk: "Wolf_Walk", attack: "Wolf_Bite", cast: null };

async function addModel(userId: number, bytes: Uint8Array = draftBox().build(), assetId: number | null = null, purpose: AssetPurpose = "creature"): Promise<AssetVersion> {
  const reply = await saveModel({ userId, assetId, purpose, details: { name: "Вовк", author: "Майстер", sourceUrl: null, license: "own" }, fit: DEFAULT_FITS[purpose], thumbnail: null, bytes });
  if (!reply.ok) throw new Error(reply.message);
  return reply.asset;
}

const readReply = async (response: Response) => ({ status: response.status, body: (await response.json()) as { error?: string } });
async function putModel(target: { sessionId: number; sceneId: number }, userId: number | null, creatureId: number, body: unknown) {
  signedIn.userId = userId;
  const params = { id: String(target.sessionId), sceneId: String(target.sceneId), creatureId: String(creatureId) };
  return readReply(await creatureModelRoute.PUT(new NextRequest("http://localhost/model", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve(params) }));
}
async function putActs(userId: number, assetId: number, acts: unknown) {
  signedIn.userId = userId;
  return readReply(await actsRoute.PUT(new NextRequest("http://localhost/acts", { method: "PUT", body: JSON.stringify(acts) }), { params: Promise.resolve({ assetId: String(assetId) }) }));
}

const findShown = async (mill: Mill, userId: number, creatureId: number) => (await look(mill, userId)).actors.find(({ key }) => key === `creature:${creatureId}`);
async function canOpenFile(target: { sessionId: number; sceneId: number }, userId: number, model: AssetVersion): Promise<boolean> {
  const viewer = await findWorldViewer(target.sessionId, userId, target.sceneId);
  return (await findRoomAssetFile(target.sessionId, target.sceneId, viewer!, model, "0.glb")) !== null;
}
/// Обидва стоять поруч на подвірʼї: гравець бачить гобліна.
async function openYard() {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const [hero] = (await look(mill, mill.player.id)).actors;
  const { creatureId } = await addGoblin(mill, [hero.at[0] + 3000, hero.at[1], hero.at[2]]);
  expect(await findShown(mill, mill.player.id, creatureId)).toBeDefined();
  return { mill, creatureId };
}

describe("власна модель істоти", () => {
  it("майстер ставить і знімає її: гравець бачить модель і може взяти файл, стіл чує кожну зміну", async () => {
    const { mill, creatureId } = await openYard();
    const model = await addModel(mill.gm.id, wolf);
    expect(await canOpenFile(mill, mill.player.id, model)).toBe(false);
    const room = await hearRoom(mill.sessionId);
    expect(await putModel(mill, mill.gm.id, creatureId, { assetId: model.assetId })).toMatchObject({ status: 200 });
    for (const { id } of [mill.gm, mill.player]) expect((await findShown(mill, id, creatureId))?.model).toEqual({ ...model, acts: WOLF_ACTS });
    expect(await canOpenFile(mill, mill.player.id, model)).toBe(true);

    expect(await putModel(mill, mill.gm.id, creatureId, { assetId: null })).toMatchObject({ status: 200 });
    for (const { id } of [mill.gm, mill.player]) expect(await findShown(mill, id, creatureId)).not.toHaveProperty("model");
    expect(await canOpenFile(mill, mill.player.id, model)).toBe(false);
    const wake = { worldSceneId: mill.sceneId, isGmOnly: false, ownerUserIds: [] };
    await room.expectHeard([wake, wake]);
  });

  it("гравець, чужинець, чужа й непридатна модель, архів — відмова без зміни", async () => {
    const { mill, creatureId } = await openYard();
    const stranger = await createUser("stranger");
    const [own, secret, chair] = [await addModel(mill.gm.id), await addModel(stranger.id), await addModel(mill.gm.id, draftBox().build(), null, "prop")];
    const players = await addModel(mill.player.id);
    expect(await putModel(mill, mill.player.id, creatureId, { assetId: players.assetId })).toEqual({ status: 403, body: { error: "forbidden" } });
    expect((await putModel(mill, stranger.id, creatureId, { assetId: secret.assetId })).status).toBe(403);
    expect((await putModel(mill, null, creatureId, { assetId: own.assetId })).status).toBe(401);
    for (const { assetId } of [secret, players, chair, { assetId: 999_999 }]) expect(await putModel(mill, mill.gm.id, creatureId, { assetId })).toEqual({ status: 404, body: { error: "bad_asset" } });
    expect(await putModel(mill, mill.gm.id, 999_999, { assetId: own.assetId })).toEqual({ status: 404, body: { error: "bad_creature" } });
    for (const body of [{}, { assetId: "1" }, { assetId: own.assetId, isGm: true }]) expect((await putModel(mill, mill.gm.id, creatureId, body)).status).toBe(400);
    expect(await prisma.gameSessionAsset.count()).toBe(0);

    const other = await createMill();
    expect(await putModel(other, other.gm.id, creatureId, { assetId: null })).toEqual({ status: 404, body: { error: "bad_creature" } });

    /// Гравець поділився своєю — тепер майстер може її поставити; відкликання вже поставленого не чіпає, але вдруге не дасть.
    expect(await grantAsset(mill.sessionId, mill.player.id, players.assetId)).toEqual({ ok: true });
    expect((await putModel(mill, mill.gm.id, creatureId, { assetId: players.assetId })).status).toBe(200);
    await revokeAsset(mill.sessionId, mill.player.id, players.assetId);
    expect((await findShown(mill, mill.player.id, creatureId))?.model).toMatchObject(players);
    expect((await putModel(mill, mill.gm.id, creatureId, { assetId: players.assetId })).status).toBe(404);

    expect(await setGameSessionArchived(mill.sessionId, mill.gm.id, true)).toMatchObject({ ok: true });
    expect((await putModel(mill, mill.gm.id, creatureId, { assetId: null })).status).toBe(409);
    expect((await prisma.gameWorldActor.findFirstOrThrow({ where: { creatureId } })).assetId).toBe(players.assetId);
  });

  it("прихована істота не видає своєї моделі, а власна картинка майстра ховає модель від усіх", async () => {
    const { mill, creatureId } = await openYard();
    const model = await addModel(mill.gm.id);
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
    const room = await hearRoom(mill.sessionId);
    expect((await putModel(mill, mill.gm.id, creatureId, { assetId: model.assetId })).status).toBe(200);
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds: [] }]);
    expect(JSON.stringify(await look(mill, mill.player.id))).not.toContain(`"assetId":${model.assetId}`);
    expect(await canOpenFile(mill, mill.player.id, model)).toBe(false);
    expect((await findShown(mill, mill.gm.id, creatureId))?.model).toMatchObject(model);

    const customImageKey = "tokens/disguise.webp";
    await prisma.userTokenImage.create({ data: { userId: mill.gm.id, imageKey: customImageKey } });
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: [], customImageKey } });
    for (const { id } of [mill.gm, mill.player]) expect(await findShown(mill, id, creatureId)).not.toHaveProperty("model");
    expect(await canOpenFile(mill, mill.player.id, model)).toBe(false);
    expect(await putModel(mill, mill.gm.id, creatureId, { assetId: model.assetId })).toEqual({ status: 409, body: { error: "own_picture" } });
    expect((await putModel(mill, mill.gm.id, creatureId, { assetId: null })).status).toBe(200);
  });

  it("модель на істоті не зникає з диска, коли її видалили з бібліотеки, а без істоти — зникає", async () => {
    const { mill, creatureId } = await openYard();
    const model = await addModel(mill.gm.id);
    await putModel(mill, mill.gm.id, creatureId, { assetId: model.assetId });
    expect(await hideAsset(mill.gm.id, model.assetId)).toBe(true);
    expect(await findUnusedAssets(mill.gm.id)).toEqual([]);
    expect((await findShown(mill, mill.player.id, creatureId))?.model).toMatchObject(model);
    await prisma.gameMapCreature.delete({ where: { id: creatureId } });
    expect(await findUnusedAssets(mill.gm.id)).toHaveLength(1);
  });

  it("копії кампанії та сцени беруть модель разом із дозволом і живуть без оригіналу", async () => {
    const { mill, creatureId } = await openYard();
    const other = await createMill();
    await prisma.gameSessionMember.updateMany({ where: { gameSessionId: other.sessionId, role: "GM" }, data: { userId: mill.gm.id } });
    const model = await addModel(mill.gm.id, wolf);
    await putModel(mill, mill.gm.id, creatureId, { assetId: model.assetId });
    const [campaign, scene] = [await copyGameSession(mill.sessionId, mill.gm.id), await copySceneToCampaign(other.sessionId, mill.gm.id, mill.sceneId)];
    if (!campaign.ok || !scene.ok) throw new Error("не скопійовано");
    await prisma.gameSession.delete({ where: { id: mill.sessionId } });
    const copies = await prisma.gameScene.findMany({ where: { OR: [{ id: scene.value.id }, { sessionId: campaign.value.id, world: { actors: { some: {} } } }] }, select: { id: true, sessionId: true } });
    expect(copies).toHaveLength(2);
    for (const copy of copies) {
      const target = { ...mill, sessionId: copy.sessionId, sceneId: copy.id };
      expect((await look(target, mill.gm.id)).actors.map((actor) => actor.model)).toContainEqual({ ...model, acts: WOLF_ACTS });
      expect(await prisma.gameSessionAsset.count({ where: { sessionId: copy.sessionId, assetId: model.assetId } })).toBe(1);
      expect(await canOpenFile(target, mill.gm.id, model)).toBe(true);
    }
  });
});

describe("рухи моделі", () => {
  it("майстер міняє їх без нової версії, і всі бачать нове; чуже, невідомий рух і модель без рухів — відмова", async () => {
    const { mill, creatureId } = await openYard();
    const [model, box] = [await addModel(mill.gm.id, wolf), await addModel(mill.gm.id)];
    await putModel(mill, mill.gm.id, creatureId, { assetId: model.assetId });
    const changed: ClipActs = { idle: "Wolf_Walk", walk: null, attack: "Wolf_Bite", cast: "Wolf_Bite" };
    const room = await hearRoom(mill.sessionId);
    expect(await putActs(mill.gm.id, model.assetId, changed)).toMatchObject({ status: 200 });
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: false, ownerUserIds: [] }]);
    expect((await findShown(mill, mill.player.id, creatureId))?.model).toEqual({ ...model, acts: changed });
    expect(listStoredFolders()).toHaveLength(2);

    expect(await putActs(mill.player.id, model.assetId, WOLF_ACTS)).toEqual({ status: 404, body: { error: "bad_asset" } });
    expect(await putActs(mill.gm.id, model.assetId, { ...changed, cast: "Wolf_Fly" })).toEqual({ status: 400, body: { error: "bad_clip" } });
    expect(await putActs(mill.gm.id, model.assetId, { idle: null })).toEqual({ status: 400, body: { error: "bad_clip" } });
    expect(await putActs(mill.gm.id, box.assetId, { idle: null, walk: null, attack: null, cast: null })).toEqual({ status: 400, body: { error: "bad_clip" } });
    expect((await findAssetLibrary(mill.gm.id)).assets.find(({ assetId }) => assetId === model.assetId)?.report).toMatchObject({ acts: changed, clips: [{ name: "Wolf_Idle" }, { name: "Wolf_Walk" }, { name: "Wolf_Bite" }] });
  });

  it("нова версія береже вибір майстра, доки такий рух є у файлі", async () => {
    const { gm } = await createMill();
    const { assetId } = await addModel(gm.id, wolf);
    await putActs(gm.id, assetId, { idle: "Wolf_Idle", walk: "Wolf_Idle", attack: null, cast: "Wolf_Bite" });
    expect(await addModel(gm.id, otherWolf, assetId)).toEqual({ assetId, version: 2 });
    const [{ report }] = (await findAssetLibrary(gm.id)).assets;
    expect(report.acts).toEqual({ idle: "Wolf_Idle", walk: "Wolf_Idle", attack: null, cast: "Wolf_Howl" });
  });
});

describe("поступ і скасування", () => {
  const openForm = (bytes: Uint8Array, signal?: AbortSignal) => {
    const form = new FormData();
    const fields = { purpose: "creature", fit: JSON.stringify(DEFAULT_FITS.creature), name: "Вовк", author: "Майстер", sourceUrl: "", license: "own", rightsConfirmed: "yes" };
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    form.set("file", new File([bytes as Uint8Array<ArrayBuffer>], "wolf.glb"));
    return new NextRequest("http://localhost/upload", { method: "POST", body: form, headers: { Accept: "application/x-ndjson" }, signal });
  };
  const readLines = (text: string) => text.trim().split("\n").map((line) => JSON.parse(line) as { stage?: string; status?: number; body?: object });

  it("кроки приходять рядками, останній — звичайна відповідь; видані файли мають кістки й рухи", async () => {
    const { gm } = await createMill();
    signedIn.userId = gm.id;
    const lines = readLines(await (await libraryRoute.POST(openForm(wolf))).text());
    expect(lines.map(({ stage }) => stage)).toEqual(["wait", "check", "textures", "near", "middle", "far", "save", undefined]);
    expect(lines.at(-1)).toEqual({ status: 200, body: { assetId: expect.any(Number), version: 1 } });
    const [stored] = listStoredFolders();
    for (const file of ["0.glb", "1.glb", "2.glb"]) {
      const bytes = readFileSync(join(folder, "models", stored, file));
      const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as { skins: { joints: number[] }[]; animations: { name: string }[]; meshes: { primitives: { targets?: object[] }[] }[] };
      expect(gltf.skins[0].joints.length).toBeGreaterThan(20);
      expect(gltf.animations.map(({ name }) => name)).toEqual(["Wolf_Idle", "Wolf_Walk", "Wolf_Bite"]);
      expect(gltf.meshes[0].primitives[0].targets).toHaveLength(1);
    }
    const refused = readLines(await (await libraryRoute.POST(openForm(new TextEncoder().encode("<html>")))).text());
    expect(refused.at(-1)).toMatchObject({ status: 422, body: { error: "refused", message: expect.stringMatching(/[а-яіїєґ]{4}/i) } });
  });

  it.each([["закрита відповідь", "reader"], ["обірваний запит", "request"]] as const)("%s зупиняє обробку: ні рядка, ні файлів, попередня версія лишається, повтор проходить", async (_name, way) => {
    const { gm } = await createMill();
    const before = await addModel(gm.id, wolf);
    const params = () => ({ params: Promise.resolve({ assetId: String(before.assetId) }) });
    signedIn.userId = gm.id;
    const leave = new AbortController();
    const reader = (await assetRoute.POST(openForm(otherWolf, leave.signal), params())).body!.getReader();
    let read = "";
    while (!read.includes('"near"')) read += new TextDecoder().decode((await reader.read()).value);
    if (way === "reader") await reader.cancel();
    else leave.abort();

    const send = async (bytes: Uint8Array) => readLines(await (await assetRoute.POST(openForm(bytes), params())).text()).at(-1);
    /// Доки обробка триває, місце зайняте; зламаний файл дочекається її кінця й сам нічого не збереже.
    await vi.waitFor(async () => expect(await send(new TextEncoder().encode("<html>"))).toMatchObject({ status: 422 }), { timeout: 30_000, interval: 300 });
    expect(await prisma.worldAssetVersion.count()).toBe(1);
    expect(listStoredFolders()).toHaveLength(1);
    expect(await send(otherWolf)).toEqual({ status: 200, body: { assetId: before.assetId, version: 2 } });
    expect(await prisma.worldAssetVersion.count()).toBe(2);
    expect(listStoredFolders()).toHaveLength(2);
  });
});
