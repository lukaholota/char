import { readdirSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as campaignRoute from "@/app/api/game-sessions/[id]/world-assets/route";
import * as ownFileRoute from "@/app/api/world-assets/[assetId]/[version]/[file]/route";
import * as assetRoute from "@/app/api/world-assets/[assetId]/route";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import { DEFAULT_FITS } from "@/rules/world3d/assets/fit-model";
import { ASSET_LIMITS, ASSET_QUOTA } from "@/rules/world3d/assets/limits";
import { copyGameSession, copySceneToCampaign } from "@/server/db/game-campaign-copy";
import { removeGameSessionMember, setGameSessionArchived } from "@/server/db/game-sessions";
import { saveWorldDraft } from "@/server/db/game-world-draft";
import { findAssetLibrary } from "@/server/db/world-assets";
import { saveModel } from "@/server/media/world3d/save-model";
import { draftBox, packGlb } from "../rules/world3d/assets/build-glb";
import { createMill, createUser, edit, look, resetWorlds, send } from "./game-world-setup";
import { signedIn } from "./signed-in";
import { addModel, buildBox, changeGrant, DETAILS, getFile, NOT_FOUND, openAssetFolder, placed, publish, readFileReply, readLibrary, saveNodes, upload, type FileReply } from "./world-asset-setup";

vi.setConfig({ testTimeout: 60_000 });
const folder = openAssetFolder("world-assets-test");

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  vi.stubEnv("WORLD_ASSET_DIR", folder.path);
  await resetWorlds();
  folder.clear();
});
afterAll(async () => {
  folder.close();
  await disconnectDatabase();
});

async function getOwnFile(userId: number | null, { assetId, version }: AssetVersion, file = "0.glb"): Promise<FileReply> {
  signedIn.userId = userId;
  return readFileReply(await ownFileRoute.GET(new NextRequest("http://localhost/file"), { params: Promise.resolve({ assetId: String(assetId), version: String(version), file }) }));
}
async function removeModel(userId: number, assetId: number): Promise<number> {
  signedIn.userId = userId;
  return (await assetRoute.DELETE(new NextRequest("http://localhost/asset", { method: "DELETE" }), { params: Promise.resolve({ assetId: String(assetId) }) })).status;
}

/// Записи, старші за сталу обробки, поля processing не мають.
const markProcessedBefore = (version = 1) => prisma.$executeRaw`UPDATE world_asset_version SET report = report - 'processing' WHERE version = ${version}`;

describe("хто отримує файл моделі", () => {
  it("гравець — лише поставлене й опубліковане; чернетка, таємне, чуже й неіснуюче не відрізняються", async () => {
    const mill = await createMill();
    const [shown, secret, draft, unused] = [await addModel(mill.gm.id, { shade: 0.1 }), await addModel(mill.gm.id, { shade: 0.2 }), await addModel(mill.gm.id, { shade: 0.3 }), await addModel(mill.gm.id, { shade: 0.4 })];
    expect(await saveNodes(mill, [placed(shown), placed(secret, "secret-statue", { isSecret: true })])).toMatchObject({ ok: true });
    await publish(mill);
    expect(await saveNodes(mill, [placed(draft, "draft-statue")])).toMatchObject({ ok: true });

    const file = await getFile(mill, mill.player.id, shown);
    expect(file).toMatchObject({ status: 200, cache: "private, no-cache" });
    expect(file.text.startsWith("glTF")).toBe(true);
    for (const level of ["1.glb", "2.glb"]) expect((await getFile(mill, mill.player.id, shown, level)).status).toBe(200);
    const missing = { assetId: 999_999, version: 1 };
    for (const asset of [secret, draft, unused, missing, { ...shown, version: 2 }]) expect(await getFile(mill, mill.player.id, asset)).toEqual(NOT_FOUND);
    for (const name of ["source.glb", "3.glb", "..", "0.glb/..", "thumb.webp"]) expect(await getFile(mill, mill.player.id, shown, name)).toEqual(NOT_FOUND);
    for (const asset of [shown, secret, draft]) expect((await getFile(mill, mill.gm.id, asset)).status).toBe(200);
    expect(await getFile(mill, mill.gm.id, missing)).toEqual(NOT_FOUND);

    const seen = JSON.stringify(await look(mill, mill.player.id));
    expect(seen).toContain(`"assetId":${shown.assetId}`);
    expect(seen).not.toContain(`"assetId":${secret.assetId}`);
    expect(seen).not.toContain(`"assetId":${draft.assetId}`);
  });

  it("майстер бачить свою модель ще до збереження чернетки; чужа й видалена, а гравцеві його власна — як неіснуючі", async () => {
    const mill = await createMill();
    const [mine, removed, foreign] = [await addModel(mill.gm.id, { shade: 0.1 }), await addModel(mill.gm.id, { shade: 0.2 }), await addModel(mill.player.id, { shade: 0.3 })];
    expect(await removeModel(mill.gm.id, removed.assetId)).toBe(200);
    for (const file of ["0.glb", "1.glb", "2.glb"]) expect((await getFile(mill, mill.gm.id, mine, file)).status).toBe(200);
    for (const asset of [removed, foreign, { ...mine, version: 2 }]) expect(await getFile(mill, mill.gm.id, asset)).toEqual(NOT_FOUND);
    for (const asset of [mine, foreign]) expect(await getFile(mill, mill.player.id, asset)).toEqual(NOT_FOUND);
  });

  it("після вигнання новий запит відхилено, хоч раніше файл віддавали", async () => {
    const mill = await createMill();
    const model = await addModel(mill.gm.id);
    await saveNodes(mill, [placed(model)]);
    await publish(mill);
    expect((await getFile(mill, mill.player.id, model)).status).toBe(200);
    expect(await removeGameSessionMember(mill.sessionId, mill.gm.id, mill.player.id)).toMatchObject({ ok: true });
    expect((await getFile(mill, mill.player.id, model)).status).toBe(403);
    expect((await getFile(mill, null, model)).status).toBe(401);
    expect((await getFile(mill, (await createUser("stranger")).id, model)).status).toBe(403);
  });

  it("власна модель героя видна разом із героєм, а нова версія приходить усім", async () => {
    const mill = await createMill();
    const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
    const model = await addModel(mill.player.id, { purpose: "creature" });
    await prisma.persAppearance.create({ data: { persId: persId!, assetId: model.assetId } });
    expect(await getFile(mill, mill.gm.id, model)).toEqual(NOT_FOUND);
    await send(mill, mill.player.id, { kind: "enter" });
    expect((await look(mill, mill.gm.id)).actors[0].model).toEqual(model);
    expect((await getFile(mill, mill.gm.id, model)).status).toBe(200);
    const next = await addModel(mill.player.id, { shade: 0.9, assetId: model.assetId });
    expect(next).toEqual({ assetId: model.assetId, version: 2 });
    expect((await look(mill, mill.gm.id)).actors[0].model).toEqual(next);

    await prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions: ["invisible"] } });
    const watcher = await createUser("watcher");
    await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: watcher.id, role: "PLAYER" } });
    expect((await look(mill, watcher.id)).actors).toEqual([]);
    expect(await getFile(mill, watcher.id, next)).toEqual(NOT_FOUND);
    expect((await getFile(mill, mill.player.id, next)).status).toBe(200);
  });

  it("бібліотека закрита від інших", async () => {
    const mill = await createMill();
    const model = await addModel(mill.gm.id);
    expect((await getOwnFile(mill.gm.id, model)).status).toBe(200);
    expect(await getOwnFile(mill.player.id, model)).toEqual(NOT_FOUND);
    expect((await getOwnFile(null, model)).status).toBe(401);
    expect(await removeModel(mill.player.id, model.assetId)).toBe(404);
    expect((await upload(mill.player.id, buildBox(0.7), {}, model.assetId)).status).toBe(404);
    expect((await readLibrary(mill.player.id)).assets).toEqual([]);
    expect((await readLibrary(mill.gm.id)).assets).toMatchObject([{ ...model, name: "Ящик", campaigns: [] }]);
    vi.stubEnv("WORLD_3D_ACCESS", "");
    expect((await getOwnFile(mill.gm.id, model)).status).toBe(404);
  });

  it("вимкнене завантаження не чіпає вже збережених моделей", async () => {
    const mill = await createMill();
    const model = await addModel(mill.gm.id);
    vi.stubEnv("WORLD_3D_OFF", "import");
    expect((await upload(mill.gm.id, buildBox(0.7), {})).status).toBe(503);
    expect((await getOwnFile(mill.gm.id, model)).status).toBe(200);
    vi.stubEnv("WORLD_3D_OFF", "");
  });
});

describe("дозвіл кампанії", () => {
  it("свою модель майстер ставить одразу, чужу — лише поділену; після відкликання стоїть, але нової не поставити", async () => {
    const mill = await createMill();
    const model = await addModel(mill.player.id);
    const refused = await saveNodes(mill, [placed(model)]);
    expect(refused).toMatchObject({ ok: false, reason: "invalid" });
    expect(await saveNodes(mill, [placed({ assetId: 999_999, version: 1 })])).toEqual(refused);
    expect(await changeGrant("PUT", mill.sessionId, mill.gm.id, model.assetId)).toBe(404);
    expect(await changeGrant("PUT", mill.sessionId, mill.player.id, model.assetId)).toBe(200);
    expect(await saveNodes(mill, [placed(model)])).toMatchObject({ ok: true });
    await publish(mill);
    expect(await changeGrant("DELETE", mill.sessionId, mill.gm.id, model.assetId)).toBe(200);
    expect((await getFile(mill, mill.gm.id, model)).status).toBe(200);
    const { revision } = await prisma.gameWorldNode.findFirstOrThrow({ where: { nodeId: "statue" } });
    expect(await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit("statue", revision, placed(model, "statue", { yaw: 45 }))], null)).toMatchObject({ ok: true });

    const other = await addModel(mill.player.id, { shade: 0.8 });
    expect(await saveNodes(mill, [placed(other, "other-statue")])).toMatchObject({ ok: false, reason: "invalid" });
    const own = await addModel(mill.gm.id, { shade: 0.6 });
    expect(await saveNodes(mill, [placed(own, "own-statue")])).toMatchObject({ ok: true });
    expect(await prisma.gameSessionAsset.findMany({ select: { assetId: true, grantedByUserId: true } })).toEqual([{ assetId: own.assetId, grantedByUserId: mill.gm.id }]);
    expect(await saveNodes(mill, [placed({ ...own, version: 7 }, "future-statue")])).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("гравець бачить у списку кампанії лише свої, майстер — усі; архів закритий для змін", async () => {
    const mill = await createMill();
    const [one, two] = [await addModel(mill.gm.id), await addModel(mill.player.id)];
    expect(await changeGrant("PUT", mill.sessionId, mill.gm.id, one.assetId)).toBe(200);
    expect(await changeGrant("PUT", mill.sessionId, mill.player.id, two.assetId)).toBe(200);
    const list = async (userId: number) => {
      signedIn.userId = userId;
      const response = await campaignRoute.GET(new NextRequest("http://localhost/list"), { params: Promise.resolve({ id: String(mill.sessionId) }) });
      return ((await response.json()) as { assets: { assetId: number }[] }).assets.map(({ assetId }) => assetId);
    };
    expect(await list(mill.gm.id)).toEqual([two.assetId, one.assetId]);
    expect(await list(mill.player.id)).toEqual([two.assetId]);
    await setGameSessionArchived(mill.sessionId, mill.gm.id, true);
    expect(await changeGrant("PUT", mill.sessionId, mill.gm.id, one.assetId)).toBe(409);
    expect(await changeGrant("DELETE", mill.sessionId, mill.gm.id, two.assetId)).toBe(409);
  });
});

describe("версії, копії й видалення", () => {
  it("нова версія не чіпає сцену, а стара лишається доступною", async () => {
    const mill = await createMill();
    const first = await addModel(mill.gm.id);
    await saveNodes(mill, [placed(first)]);
    await publish(mill);
    const second = await addModel(mill.gm.id, { shade: 0.9, assetId: first.assetId });
    expect((await look(mill, mill.player.id)).document?.nodes.find(({ id }) => id === "statue")).toMatchObject(first);
    expect((await getFile(mill, mill.player.id, first)).status).toBe(200);
    expect(await getFile(mill, mill.player.id, second)).toEqual(NOT_FOUND);
  });

  it("копія кампанії бере моделі тих самих версій і живе без оригіналу", async () => {
    const mill = await createMill();
    const model = await addModel(mill.gm.id);
    await saveNodes(mill, [placed(model)]);
    await publish(mill);
    await addModel(mill.gm.id, { shade: 0.9, assetId: model.assetId });
    const campaign = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!campaign.ok) throw new Error(campaign.error);
    const target = { sessionId: campaign.value.id, sceneId: (await prisma.gameScene.findFirstOrThrow({ where: { sessionId: campaign.value.id }, orderBy: { id: "asc" } })).id };
    expect(await prisma.gameSessionAsset.count({ where: { sessionId: target.sessionId, assetId: model.assetId } })).toBe(1);
    expect(await getFile(target, mill.player.id, model)).toMatchObject({ status: 403 });
    expect((await getFile(target, mill.gm.id, model)).status).toBe(200);
    expect((await prisma.gameWorldNode.findMany({ where: { nodeId: "statue", world: { scene: { sessionId: target.sessionId } } } })).map(({ doc }) => doc)).toEqual(expect.arrayContaining([expect.objectContaining(model)]));

    await prisma.gameSession.delete({ where: { id: mill.sessionId } });
    expect(await removeModel(mill.gm.id, model.assetId)).toBe(200);
    expect((await getFile(target, mill.gm.id, model)).status).toBe(200);
    const recopied = await copyGameSession(target.sessionId, mill.gm.id);
    if (!recopied.ok) throw new Error(recopied.error);
    expect(await prisma.gameSessionAsset.count({ where: { sessionId: recopied.value.id } })).toBe(0);
  });

  it("перенесена в іншу кампанію сцена зберігає модель гравця й після її видалення", async () => {
    const [mill, other] = [await createMill(), await createMill()];
    await prisma.gameSessionMember.updateMany({ where: { gameSessionId: other.sessionId, role: "GM" }, data: { userId: mill.gm.id } });
    const model = await addModel(mill.player.id);
    await changeGrant("PUT", mill.sessionId, mill.player.id, model.assetId);
    await saveNodes(mill, [placed(model)]);
    await publish(mill);
    const copy = await copySceneToCampaign(other.sessionId, mill.gm.id, mill.sceneId);
    if (!copy.ok) throw new Error(copy.error);
    const target = { ...other, gm: mill.gm, sceneId: copy.value.id };
    expect((await getFile(target, mill.gm.id, model)).status).toBe(200);
    expect(await removeModel(mill.player.id, model.assetId)).toBe(200);
    expect((await getFile(target, mill.gm.id, model)).status).toBe(200);
  });

  it("видалена модель зникає з бібліотеки, файли прибираються, коли її ніде немає", async () => {
    const mill = await createMill();
    const [used, unused] = [await addModel(mill.gm.id, { shade: 0.1 }), await addModel(mill.gm.id, { shade: 0.2 })];
    await saveNodes(mill, [placed(used)]);
    await publish(mill);
    await changeGrant("PUT", mill.sessionId, mill.gm.id, unused.assetId);
    expect(folder.listModels()).toHaveLength(2);
    expect(await removeModel(mill.gm.id, unused.assetId)).toBe(200);
    expect(await removeModel(mill.gm.id, used.assetId)).toBe(200);
    expect(folder.listModels()).toHaveLength(1);
    expect((await readLibrary(mill.gm.id)).assets).toEqual([]);
    expect((await getFile(mill, mill.player.id, used)).status).toBe(200);
    expect(await getOwnFile(mill.gm.id, used)).toEqual(NOT_FOUND);
    expect(await saveNodes(mill, [placed(unused, "again")])).toMatchObject({ ok: false, reason: "invalid" });

    await prisma.gameSession.delete({ where: { id: mill.sessionId } });
    await addModel(mill.gm.id, { shade: 0.3 });
    expect(folder.listModels()).toHaveLength(1);
    expect(await prisma.worldAsset.count()).toBe(1);
  });

  it("модель із самої чернетки теж не зникає з диска", async () => {
    const mill = await createMill();
    const model = await addModel(mill.gm.id);
    await saveNodes(mill, [placed(model)]);
    expect(await removeModel(mill.gm.id, model.assetId)).toBe(200);
    expect(folder.listModels()).toHaveLength(1);
    expect((await getFile(mill, mill.gm.id, model)).status).toBe(200);
  });
});

describe("завантаження", () => {
  it("придатна модель потрапляє в бібліотеку, повтор повертає ту саму, імʼя файлу не стає шляхом", async () => {
    const { gm } = await createMill();
    const first = await upload(gm.id, buildBox());
    expect(first).toEqual({ status: 200, body: { assetId: expect.any(Number), version: 1 } });
    expect(await upload(gm.id, buildBox())).toEqual({ status: 200, body: { ...first.body, knownAs: "Ящик", isRepeat: true } });
    expect(await upload(gm.id, null, { fit: JSON.stringify({ ...DEFAULT_FITS.prop, heightMm: 3000 }) }, first.body.assetId)).toMatchObject({ status: 200, body: { version: 2 } });
    expect(folder.listModels()).toHaveLength(2);
    expect(readdirSync(join(folder.path, "models")).every((name) => /^[0-9a-f-]{36}$/.test(name))).toBe(true);
    const [asset] = (await readLibrary(gm.id)).assets;
    expect(asset).toMatchObject({ version: 2, report: { fit: { heightMm: 3000 } } });
  });

  it("зламане, завелике й неоформлене відхиляється українською, без рядків і файлів", async () => {
    const { gm } = await createMill();
    const refusals = [
      await upload(null, buildBox()),
      await upload(gm.id, buildBox(), { rightsConfirmed: "" }),
      await upload(gm.id, buildBox(), { license: "cc-by" }),
      await upload(gm.id, null),
      await upload(gm.id, new TextEncoder().encode("<html>")),
      await upload(gm.id, draftBox().build((gltf) => { gltf.images = [{ uri: "https://evil.test/x.png" }]; })),
      await upload(gm.id, packGlb("{".repeat(1000))),
      await upload(gm.id, new Uint8Array(ASSET_LIMITS.sourceBytes + 2 * 1024 * 1024)),
    ];
    expect(refusals.map(({ status }) => status)).toEqual([401, 400, 400, 400, 422, 422, 422, 413]);
    for (const { body } of refusals.slice(1)) expect(body.message).toMatch(/[а-яіїєґ]{4}/i);
    expect(await prisma.worldAsset.count()).toBe(0);
    expect(folder.listModels()).toEqual([]);
  });

  it("межі бібліотеки не обходяться одночасними завантаженнями", async () => {
    const { gm } = await createMill();
    const full = Array.from({ length: ASSET_QUOTA.assets - 1 }, (_, at) => ({ ownerUserId: gm.id, purpose: "prop", name: `№${at}`, author: "—", license: "own", rightsConfirmedAt: new Date() }));
    await prisma.worldAsset.createMany({ data: full });
    const replies = await Promise.all([0.1, 0.2, 0.3].map((shade) => saveModel({ userId: gm.id, assetId: null, purpose: "prop", details: { ...DETAILS }, fit: DEFAULT_FITS.prop, thumbnail: null, bytes: buildBox(shade) })));
    expect(replies.filter(({ ok }) => ok)).toHaveLength(1);
    expect(replies.filter((reply) => !reply.ok && reply.error === "quota")).toHaveLength(2);
    expect((await findAssetLibrary(gm.id)).used.assets).toBe(ASSET_QUOTA.assets);
    expect(folder.listModels()).toHaveLength(1);
  });

  it("після кращої обробки повтор дає нову версію тієї самої моделі, а поставлене лишається на своїй", async () => {
    const mill = await createMill();
    const { gm } = mill;
    const first = await addModel(gm.id);
    await saveNodes(mill, [placed(first)]);
    await publish(mill);
    await markProcessedBefore();
    const second = { status: 200, body: { assetId: first.assetId, version: 2 } };
    expect(await upload(gm.id, buildBox())).toEqual({ ...second, body: { ...second.body, knownAs: "Ящик" } });
    expect(await upload(gm.id, buildBox())).toEqual({ ...second, body: { ...second.body, knownAs: "Ящик", isRepeat: true } });
    expect(await upload(gm.id, null, {}, first.assetId)).toEqual({ ...second, body: { ...second.body, isRepeat: true } });
    expect((await readLibrary(gm.id)).assets).toMatchObject([second.body]);
    expect(folder.listModels()).toHaveLength(2);
    expect((await look(mill, mill.player.id)).document?.nodes.find(({ id }) => id === "statue")).toMatchObject(first);

    await markProcessedBefore(2);
    expect(await upload(gm.id, null, {}, first.assetId)).toMatchObject({ status: 200, body: { assetId: first.assetId, version: 3 } });
    expect(await prisma.worldAsset.count()).toBe(1);
  });

  it("два одночасні повтори після кращої обробки — одна нова версія", async () => {
    const { gm } = await createMill();
    const { assetId } = await addModel(gm.id);
    await markProcessedBefore();
    const [one, two] = await Promise.all([addModel(gm.id), addModel(gm.id, { assetId })]);
    expect([one, two]).toEqual([{ assetId, version: 2 }, { assetId, version: 2 }]);
    expect(await prisma.worldAsset.count()).toBe(1);
    expect(folder.listModels()).toHaveLength(2);
  });

  it("коли версії скінчилися, повтор після кращої обробки стає новою моделлю", async () => {
    const { gm } = await createMill();
    const { assetId } = await addModel(gm.id);
    await markProcessedBefore();
    await prisma.worldAssetVersion.updateMany({ data: { version: ASSET_QUOTA.versions } });
    await prisma.worldAsset.updateMany({ data: { currentVersion: ASSET_QUOTA.versions } });
    expect(await upload(gm.id, null, {}, assetId)).toMatchObject({ status: 409, body: { error: "quota" } });
    const fresh = await addModel(gm.id);
    expect(fresh).toEqual({ assetId: expect.any(Number), version: 1 });
    expect(fresh.assetId).not.toBe(assetId);
  });

  it("той самий файл двічі одночасно — одна модель і один набір файлів", async () => {
    const { gm } = await createMill();
    const [one, two] = await Promise.all([addModel(gm.id), addModel(gm.id)]);
    expect(one).toEqual(two);
    expect(await prisma.worldAsset.count()).toBe(1);
    expect(folder.listModels()).toHaveLength(1);
  });
});
