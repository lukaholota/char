import sharp from "sharp";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as creatureModelRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/model/route";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { removeGameSessionMember } from "@/server/db/game-sessions";
import { restoreWorldVersion, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, createMill, createPers, createUser, edit, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { signedIn } from "./signed-in";
import { addModel, buildBox, changeGrant, getFile, NOT_FOUND, openAssetFolder, placed, publish, readLibrary, saveNodes, upload } from "./world-asset-setup";

vi.setConfig({ testTimeout: 90_000 });
const folder = openAssetFolder("asset-rights-test");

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

const FAR = [-4000, -3000, -8000] as const;

async function putModel(mill: Mill, creatureId: number, assetId: number | null): Promise<number> {
  signedIn.userId = mill.gm.id;
  const params = { id: String(mill.sessionId), sceneId: String(mill.sceneId), creatureId: String(creatureId) };
  return (await creatureModelRoute.PUT(new NextRequest("http://localhost/model", { method: "PUT", body: JSON.stringify({ assetId }) }), { params: Promise.resolve(params) })).status;
}

/// Герой гравця на подвірʼї, гобліни поруч і за рогом; гравці бачать лише те, що бачать їхні герої.
async function openDarkYard() {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const { document, actors: [hero] } = await look(mill, mill.gm.id);
  const [near, far] = [await addGoblin(mill, [hero.at[0], hero.at[1], hero.at[2] - 3000]), await addGoblin(mill, [...FAR])];
  expect(await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, sight: "heroes" })).toMatchObject({ ok: true });
  await publish(mill);
  return { mill, near: near.creatureId, far: far.creatureId };
}

describe("файл моделі віддається рівно тоді, коли її носія видно у знімку", () => {
  it("істоти, герої й предмети — для кожного глядача, рівня деталей і мініатюри", async () => {
    const { mill, near, far } = await openDarkYard();
    const other = await createUser("other");
    await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: other.id, role: "PLAYER" } });
    const hidden = await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: (await createUser("hidden")).id, role: "PLAYER", persId: await createPers(mill.gm.id, "Тінь"), heroSlot: 1, conditions: ["invisible"] } });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: { kind: "hero", memberId: hidden.id }, goal: [-6000, -3000, -8000] })).toMatchObject({ ok: true });

    const thumbnail = new Uint8Array(await sharp({ create: { width: 64, height: 64, channels: 4, background: "#886644" } }).png().toBuffer());
    const add = (shade: number) => addModel(mill.gm.id, { shade, purpose: "creature", thumbnail });
    const [nearModel, farModel, heroModel, hiddenModel, shown, secret] = [await add(0.1), await add(0.2), await add(0.3), await add(0.4), await add(0.5), await add(0.6)];
    expect([await putModel(mill, near, nearModel.assetId), await putModel(mill, far, farModel.assetId)]).toEqual([200, 200]);
    const hero = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
    await prisma.persAppearance.createMany({ data: [{ persId: hero.persId!, assetId: heroModel.assetId }, { persId: hidden.persId!, assetId: hiddenModel.assetId }] });
    expect(await saveNodes(mill, [placed(shown), placed(secret, "secret-statue", { isSecret: true })])).toMatchObject({ ok: true });
    await publish(mill);

    const models = { nearModel, farModel, heroModel, hiddenModel, shown, secret };
    const opened = async (userId: number) => {
      const seen = JSON.stringify(await look(mill, userId));
      const names: string[] = [];
      for (const [name, model] of Object.entries(models)) {
        const statuses = new Set<number>();
        for (const file of ["0.glb", "1.glb", "2.glb", "thumb.webp"]) statuses.add((await getFile(mill, userId, model, file)).status);
        const isSeen = seen.includes(`"assetId":${model.assetId},`);
        if (userId !== mill.gm.id) expect([name, ...statuses]).toEqual([name, isSeen ? 200 : 404]);
        if (statuses.has(200)) names.push(name);
      }
      return names;
    };
    expect(await opened(mill.player.id)).toEqual(["nearModel", "heroModel", "shown"]);
    await opened(other.id);
    expect(await opened(mill.gm.id)).toEqual(Object.keys(models));
  });

  it("304 — лише тому, хто й далі має право, і без читання сховища", async () => {
    const mill = await createMill();
    const [model, secret] = [await addModel(mill.gm.id), await addModel(mill.gm.id, { shade: 0.9 })];
    await saveNodes(mill, [placed(model), placed(secret, "secret-statue", { isSecret: true })]);
    await publish(mill);
    const { tag, status } = await getFile(mill, mill.player.id, model);
    expect([status, tag]).toEqual([200, expect.stringMatching(/^"[\w-]{43}"$/)]);
    const secretTag = (await getFile(mill, mill.gm.id, secret)).tag;
    folder.clear();
    for (const known of [tag, `W/${tag}`, `"other", ${tag}`]) expect(await getFile(mill, mill.player.id, model, "0.glb", known)).toEqual({ status: 304, cache: "private, no-cache", tag, text: "" });
    expect(await getFile(mill, mill.player.id, model, "1.glb", tag)).toEqual(NOT_FOUND);
    expect(await getFile(mill, mill.player.id, secret, "0.glb", secretTag)).toEqual(NOT_FOUND);
    await removeGameSessionMember(mill.sessionId, mill.gm.id, mill.player.id);
    expect((await getFile(mill, mill.player.id, model, "0.glb", tag)).status).toBe(403);
  });
});

describe("версія моделі істоти", () => {
  it("лишається тією, яку поставив майстер, і в копії кампанії; нову він ставить сам", async () => {
    const { mill, near } = await openDarkYard();
    const first = await addModel(mill.player.id, { purpose: "creature" });
    await changeGrant("PUT", mill.sessionId, mill.player.id, first.assetId);
    expect(await putModel(mill, near, first.assetId)).toBe(200);
    const second = await addModel(mill.player.id, { purpose: "creature", shade: 0.9, assetId: first.assetId });
    const findModel = async (target: Mill, userId: number) => (await look(target, userId)).actors.flatMap(({ key, model }) => (key.startsWith("creature:") && model ? [model] : []));
    for (const { id } of [mill.gm, mill.player]) expect(await findModel(mill, id)).toEqual([first]);
    expect(await getFile(mill, mill.player.id, second)).toEqual(NOT_FOUND);

    const campaign = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!campaign.ok) throw new Error(campaign.error);
    const { sceneId } = await prisma.gameWorld.findFirstOrThrow({ where: { scene: { sessionId: campaign.value.id }, actors: { some: {} } } });
    expect(await findModel({ ...mill, sessionId: campaign.value.id, sceneId }, mill.gm.id)).toEqual([first]);

    expect(await putModel(mill, near, first.assetId)).toBe(200);
    expect(await findModel(mill, mill.player.id)).toEqual([second]);
    expect(await putModel(mill, near, null)).toBe(200);
    expect(await prisma.gameWorldActor.count({ where: { world: { sceneId: mill.sceneId }, OR: [{ assetId: { not: null } }, { assetVersion: { not: null } }] } })).toBe(0);
  });
});

describe("повернення старої версії сцени", () => {
  async function openRevoked() {
    const mill = await createMill();
    const model = await addModel(mill.player.id);
    await changeGrant("PUT", mill.sessionId, mill.player.id, model.assetId);
    expect(await saveNodes(mill, [placed(model)])).toMatchObject({ ok: true });
    await publish(mill);
    const { publishedRevision } = await prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId } });
    const { revision } = await prisma.gameWorldNode.findFirstOrThrow({ where: { nodeId: "statue" } });
    const removeStatue = () => saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit("statue", revision, null)], null);
    const restore = async () => restoreWorldVersion(mill.sessionId, mill.gm.id, mill.sceneId, publishedRevision, (await prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId } })).draftRevision);
    return { mill, model, removeStatue, restore };
  }

  it("не обходить відкликання: відмова називає модель, чернетка й файли незмінні", async () => {
    const { mill, model, removeStatue, restore } = await openRevoked();
    await removeStatue();
    await publish(mill);
    await changeGrant("DELETE", mill.sessionId, mill.player.id, model.assetId);
    const before = await prisma.gameWorldNode.count();
    expect(await restore()).toMatchObject({ ok: false, reason: "invalid", message: expect.stringContaining("«Ящик»") });
    expect(await prisma.gameWorldNode.count()).toBe(before);
    expect(await getFile(mill, mill.gm.id, model)).toEqual(NOT_FOUND);
    await changeGrant("PUT", mill.sessionId, mill.player.id, model.assetId);
    expect(await restore()).toMatchObject({ ok: true });
  });

  it("модель, яка ще стоїть у чинній публікації, повертається й після відкликання", async () => {
    const { mill, model, removeStatue, restore } = await openRevoked();
    await removeStatue();
    await changeGrant("DELETE", mill.sessionId, mill.player.id, model.assetId);
    expect(await restore()).toMatchObject({ ok: true });
  });

  it("і та, що стоїть лише в чернетці", async () => {
    const { mill, model, removeStatue, restore } = await openRevoked();
    await removeStatue();
    await publish(mill);
    expect(await restore()).toMatchObject({ ok: true });
    await changeGrant("DELETE", mill.sessionId, mill.player.id, model.assetId);
    expect(await restore()).toMatchObject({ ok: true });
  });
});

describe("хто завантажує моделі", () => {
  it("лише той, кому відкрито 3D; дозволену кампанії модель обирає й майстер без доступу", async () => {
    const { mill, near } = await openDarkYard();
    vi.stubEnv("WORLD_3D_ACCESS", String(mill.player.id));
    const refused = await upload(mill.gm.id, buildBox());
    expect(refused).toEqual({ status: 403, body: { error: "import_closed", message: expect.stringMatching(/[а-яіїєґ]{4}/i) } });
    expect(await prisma.worldAsset.count()).toBe(0);
    const made = await upload(mill.player.id, buildBox(), { purpose: "creature" });
    expect(made.status).toBe(200);
    expect([(await readLibrary(mill.gm.id)).canImport, (await readLibrary(mill.player.id)).canImport]).toEqual([false, true]);
    const { assetId } = made.body as AssetVersion;
    expect(await changeGrant("PUT", mill.sessionId, mill.player.id, assetId)).toBe(200);
    expect(await putModel(mill, near, assetId)).toBe(200);
    vi.stubEnv("WORLD_3D_OFF", "import");
    expect((await readLibrary(mill.player.id)).canImport).toBe(false);
    vi.stubEnv("WORLD_3D_OFF", "");
  });
});

/// У пулі десять зʼєднань: транзакція, що всередині просить ще одне, з дванадцятьма такими самими чекає сама на себе.
describe("одночасні запити не виснажують пул", () => {
  it("дванадцять дозволів неіснуючої моделі", async () => {
    const mill = await createMill();
    expect(await Promise.all(Array.from({ length: 12 }, () => changeGrant("PUT", mill.sessionId, mill.player.id, 777)))).toEqual(Array(12).fill(404));
  });

  it("дванадцять призначень моделі істоті", async () => {
    const { mill, near } = await openDarkYard();
    const { assetId } = await addModel(mill.gm.id, { purpose: "creature" });
    expect(await Promise.all(Array.from({ length: 12 }, () => putModel(mill, near, assetId)))).toEqual(Array(12).fill(200));
  });
});
