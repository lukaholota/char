import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

const store = vi.hoisted(() => ({ isRemovalBroken: false, brokenFile: null as string | null, beforePut: null as ((key: string) => Promise<void>) | null }));
vi.mock("@/server/media/world3d/asset-store", async (load) => {
  const { findAssetStore, ...rest } = await load<typeof import("@/server/media/world3d/asset-store")>();
  const wrap = (real: AssetStore): AssetStore => ({
    ...real,
    put: async (key, file, bytes) => {
      if (file === store.brokenFile) throw new Error("PUT 503");
      await store.beforePut?.(key);
      await real.put(key, file, bytes);
    },
    remove: async (key, files) => {
      if (store.isRemovalBroken) throw new Error("DELETE 503");
      await real.remove(key, files);
    },
  });
  return { ...rest, findAssetStore: () => { const real = findAssetStore(); return real && wrap(real); } };
});

vi.mock("@/server/media/world3d/open-model-worker", async (load) => {
  const { openModelWorker } = await load<typeof import("@/server/media/world3d/open-model-worker")>();
  return { openModelWorker: vi.fn(openModelWorker) };
});

import { Worker } from "node:worker_threads";
import * as sourceRoute from "@/app/api/world-assets/[assetId]/source/route";
import * as libraryRoute from "@/app/api/world-assets/route";
import type { AssetFile } from "@/rules/world3d/assets/asset-address";
import type { AssetDetails } from "@/rules/world3d/assets/asset-details";
import { DEFAULT_FITS, type AssetFit } from "@/rules/world3d/assets/fit-model";
import { hideAsset, reserveFiles } from "@/server/db/world-assets";
import { findAssetStore, type AssetStore } from "@/server/media/world3d/asset-store";
import { openModelWorker } from "@/server/media/world3d/open-model-worker";
import { CANCELLED, saveModel } from "@/server/media/world3d/save-model";
import { ASSET_LIMITS } from "@/rules/world3d/assets/limits";
import { buildPngHeader, draftBox } from "../rules/world3d/assets/build-glb";
import { createMill, createUser, resetWorlds } from "./game-world-setup";
import { signedIn } from "./signed-in";
import { addModel, buildBox, changeGrant, DETAILS, getFile, NOT_FOUND, openAssetFolder, placed, publish, readFileReply, readLibrary, saveNodes, upload } from "./world-asset-setup";

vi.setConfig({ testTimeout: 60_000 });
const folder = openAssetFolder("asset-files-test");
/// Лічильник завантажень живе в процесі, а очищення бази роздає ті самі id людей знову.
let firstUserId = 1;

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  vi.stubEnv("WORLD_ASSET_DIR", folder.path);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  Object.assign(store, { isRemovalBroken: false, brokenFile: null, beforePut: null });
  await resetWorlds();
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('"user"', 'user_id'), ${firstUserId += 100})`;
  folder.clear();
});
afterAll(async () => {
  folder.close();
  await disconnectDatabase();
});

const passTwoHours = () => prisma.$executeRaw`UPDATE world_asset SET created_at = created_at - interval '2 hours'`;

describe("файли у сховищі", () => {
  it("збій прибирання не зриває ні видалення, ні нового завантаження, а файли прибере наступне", async () => {
    const { id } = await createUser("owner");
    const old = await addModel(id, { shade: 0.1 });
    await hideAsset(id, old.assetId);
    store.isRemovalBroken = true;
    await addModel(id, { shade: 0.2 });
    expect(folder.listModels()).toHaveLength(2);
    expect(await prisma.worldAsset.count({ where: { id: old.assetId } })).toBe(1);
    store.isRemovalBroken = false;
    await addModel(id, { shade: 0.3 });
    expect(folder.listModels()).toHaveLength(2);
    expect(await prisma.worldAsset.count({ where: { id: old.assetId } })).toBe(0);
  });

  it("обірваний запис нічого не лишає; якщо й прибрати не вдалося — прибере хтось інший за годину", async () => {
    const [owner, other] = [await createUser("owner"), await createUser("other")];
    store.brokenFile = "1.glb";
    await expect(addModel(owner.id)).rejects.toThrow("PUT 503");
    expect([folder.listModels(), await prisma.worldAsset.count()]).toEqual([[], 0]);

    store.isRemovalBroken = true;
    await expect(addModel(owner.id)).rejects.toThrow("PUT 503");
    Object.assign(store, { isRemovalBroken: false, brokenFile: null });
    expect(folder.listModels()).toHaveLength(1);
    expect(await readLibrary(owner.id)).toMatchObject({ assets: [], used: { assets: 0, bytes: 0 } });

    await addModel(other.id, { shade: 0.2 });
    expect(folder.listModels()).toHaveLength(2);
    await passTwoHours();
    await addModel(other.id, { shade: 0.3 });
    expect(folder.listModels()).toHaveLength(2);
    expect(await prisma.worldAsset.count({ where: { ownerUserId: owner.id } })).toBe(0);
  });

  it("процес упав між файлами й моделлю: свіже завантаження не чіпаємо, старе прибираємо", async () => {
    const [owner, other] = [await createUser("owner"), await createUser("other")];
    const storageKey = "models/00000000-0000-4000-8000-000000000000";
    await reserveFiles(owner.id, "prop", { storageKey, sourceDigest: "0".repeat(64), files: { "0.glb": 3 } });
    await findAssetStore()!.put(storageKey, "0.glb", new Uint8Array(3));
    await addModel(other.id, { shade: 0.1 });
    expect(folder.listModels()).toContain("00000000-0000-4000-8000-000000000000");
    await passTwoHours();
    await addModel(other.id, { shade: 0.2 });
    expect(folder.listModels()).not.toContain("00000000-0000-4000-8000-000000000000");
  });
});

describe("завантаження", () => {
  const CHEST = { name: "Скриня", author: "Ткач", sourceUrl: "https://example.org/chest", license: "cc-by" } as const;
  const readRights = async () => {
    const { name, author, sourceUrl, license, rightsConfirmedAt } = await prisma.worldAsset.findFirstOrThrow({ where: { deletedAt: null } });
    return { name, author, sourceUrl, license, rightsConfirmedAt };
  };
  const forgetProcessing = () => prisma.$executeRaw`UPDATE world_asset_version SET report = report - 'processing'`;
  const saveChest = (userId: number, assetId: number | null, details: AssetDetails = CHEST, signal?: AbortSignal) =>
    saveModel({ userId, assetId, purpose: "prop", details, fit: DEFAULT_FITS.prop, thumbnail: null, bytes: buildBox() }, { signal });

  it("той самий файл як нова модель не чіпає підписів і прав наявної, а відповідь її називає", async () => {
    const { id } = await createUser("owner");
    const first = await upload(id, buildBox());
    const before = await readRights();
    expect(await upload(id, buildBox(), CHEST)).toEqual({ status: 200, body: { ...first.body, knownAs: "Ящик", isRepeat: true } });
    expect(await readRights()).toEqual(before);
  });

  it("той самий файл для вибраної моделі оновлює її підписи й підтвердження прав", async () => {
    const { id } = await createUser("owner");
    const { body } = await upload(id, buildBox());
    const before = await readRights();
    expect(await upload(id, buildBox(), CHEST, body.assetId)).toEqual({ status: 200, body: { ...body, isRepeat: true } });
    const after = await readRights();
    expect(after).toMatchObject(CHEST);
    expect(after.rightsConfirmedAt.getTime()).toBeGreaterThan(before.rightsConfirmedAt.getTime());
  });

  it("той самий файл як нова модель після кращої обробки додає версію, а підписи лишає", async () => {
    const { id } = await createUser("owner");
    const { body } = await upload(id, buildBox());
    const before = await readRights();
    await forgetProcessing();
    expect(await upload(id, buildBox(), CHEST)).toEqual({ status: 200, body: { assetId: body.assetId, version: 2, knownAs: "Ящик" } });
    expect(await readRights()).toEqual(before);
  });

  it("два однакові завантаження одночасно: підписи першого лишаються, друге чує його назву", async () => {
    const { id } = await createUser("owner");
    /// Обидва мають пройти першу перевірку, доки моделі ще немає: далі їх розводить лише замок бази.
    const arrived = new Set<string>();
    const { promise: areBothHere, resolve: open } = Promise.withResolvers<void>();
    store.beforePut = (key) => {
      if (arrived.add(key).size === 2) open();
      return areBothHere;
    };
    const replies = await Promise.all([saveChest(id, null), saveChest(id, null, { ...CHEST, name: "Ящик" })]);
    const assets = replies.map((reply) => (reply.ok ? reply.asset : null));
    const [made, repeated] = assets[0]?.isRepeat ? [assets[1], assets[0]] : assets;
    const { name } = await readRights();
    expect(made).toEqual({ assetId: expect.any(Number), version: 1 });
    expect(name).toBe(made === assets[0] ? "Скриня" : "Ящик");
    expect(repeated).toEqual({ ...made, knownAs: name, isRepeat: true });
    expect([await prisma.worldAsset.count(), folder.listModels().length]).toEqual([1, 1]);
  });

  it("скасування до запису нових підписів лишає старі", async () => {
    const { id } = await createUser("owner");
    const { assetId } = await addModel(id);
    const before = await readRights();
    expect(await saveChest(id, assetId, CHEST, AbortSignal.abort())).toEqual(CANCELLED);
    expect(await readRights()).toEqual(before);
  });

  it.each([["мала додатися версія", false], ["версію щойно додало інше завантаження", true]])("скасування, доки запис чекає на замок бібліотеки (%s): ні підписів, ні версії, ні файлів", async (_name, isFreshByThen) => {
    const { id } = await createUser("owner");
    const { assetId } = await addModel(id);
    const before = await readRights();
    const [{ id: versionId, report }] = await prisma.$queryRaw<{ id: number; report: object }[]>`SELECT world_asset_id AS id, report FROM world_asset_version`;
    await forgetProcessing();
    const leave = new AbortController();
    const saving = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('world_asset'), ${id})`;
      const reply = saveChest(id, assetId, CHEST, leave.signal);
      await vi.waitFor(async () => {
        const [{ waiting }] = await tx.$queryRaw<{ waiting: number }[]>`SELECT count(*)::int AS waiting FROM pg_locks WHERE locktype = 'advisory' AND NOT granted AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;
        expect(waiting).toBe(1);
      }, { timeout: 30_000, interval: 50 });
      if (isFreshByThen) await tx.$executeRaw`UPDATE world_asset_version SET report = ${JSON.stringify(report)}::jsonb WHERE world_asset_id = ${versionId}`;
      leave.abort();
      return { reply };
    }, { timeout: 40_000 });
    expect(await saving.reply).toEqual(CANCELLED);
    expect(await readRights()).toEqual(before);
    expect([await prisma.worldAsset.count(), await prisma.worldAssetVersion.count(), folder.listModels().length]).toEqual([1, 1, 1]);
  });

  it("мініатюра SVG не доходить до бібліотеки", async () => {
    const { id } = await createUser("owner");
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/></svg>');
    expect(await upload(id, buildBox(), {}, null, svg)).toMatchObject({ status: 422, body: { error: "refused", message: expect.stringContaining("PNG") } });
    expect([folder.listModels(), await prisma.worldAsset.count()]).toEqual([[], 0]);
  });

  it("звіт браузера нічого не важить: сервер міряє файл сам, а зайве відхиляє без рядків і файлів", async () => {
    const { id } = await createUser("owner");
    const forged = { name: "Вежа", report: JSON.stringify({ triangles: 1, bones: 0, textures: 0, sizeMm: [1, 1, 1], notes: ["перевірено"] }), ok: "true" };
    const pictures = (...sides: [number, number][]) => {
      const draft = draftBox();
      sides.forEach(([width, height]) => draft.gltf.images.push({ bufferView: draft.addBytes(buildPngHeader(width, height)), mimeType: "image/png" }));
      return draft.build();
    };
    const tooMuch: [Uint8Array, RegExp][] = [
      [new Uint8Array(ASSET_LIMITS.sourceBytes + 1), /33 МБ, а можна до 32 МБ/],
      [draftBox().build((gltf) => { gltf.accessors[2].count = 9000; gltf.nodes = Array.from({ length: 84 }, () => ({ mesh: 0 })); }), /Трикутників у моделі: 252\s000, а можна до 250\s000/],
      [draftBox().build((gltf) => { gltf.skins = [{ joints: Array.from({ length: 161 }, (_, at) => at) }]; }), /Кісток: 161, а можна до 160/],
      [pictures([4097, 16]), /4\s?097, а можна до 4\s?096/],
      [pictures([4096, 4096], [4096, 4096]), /Пікселів у всіх текстурах разом: 33\s554\s432, а можна до 32\s000\s000/],
    ];
    for (const [bytes, reason] of tooMuch) expect(await upload(id, bytes, forged)).toMatchObject({ status: 422, body: { error: "refused", message: expect.stringMatching(reason) } });
    expect([folder.listModels(), await prisma.worldAsset.count()]).toEqual([[], 0]);

    expect(await upload(id, buildBox(), forged)).toMatchObject({ status: 200 });
    const [{ report }] = (await readLibrary(id)).assets;
    expect(report).toMatchObject({ triangles: 12, sizeMm: [2000, 1000, 1000] });
    expect(report.notes).not.toContain("перевірено");
  });

  it("підмінений у сховищі вихідний файл проходить перевірку знову, а чинна версія лишається", async () => {
    const { id } = await createUser("owner");
    const { assetId } = await addModel(id);
    writeFileSync(join(folder.path, "models", folder.listModels()[0], "source.glb"), draftBox().build((gltf) => { gltf.skins = [{ joints: Array.from({ length: 161 }, (_, at) => at) }]; }));
    expect(await upload(id, null, {}, assetId)).toMatchObject({ status: 422, body: { error: "refused", message: expect.stringContaining("Кісток: 161") } });
    expect((await readLibrary(id)).assets).toMatchObject([{ assetId, version: 1 }]);
    expect(folder.listModels()).toHaveLength(1);
  });

  it("файла потоку немає: 503 без поради перезберегти модель, і нічого не збережено", async () => {
    const { id } = await createUser("owner");
    vi.mocked(openModelWorker).mockImplementationOnce(() => new Worker("/nowhere/world3d-model-worker.cjs"));
    const { status, body } = await upload(id, buildBox());
    expect([status, body]).toEqual([503, { error: "broken", message: expect.not.stringContaining("Blender") }]);
    expect([folder.listModels(), await prisma.worldAsset.count()]).toEqual([[], 0]);
    expect((await upload(id, buildBox())).status).toBe(200);
  });

  it("троє з повільним звʼязком не забирають черги в четвертого", async () => {
    const [last, ...slow] = await Promise.all(["last", "a", "b", "c"].map(createUser));
    const stops: (() => void)[] = [];
    const jobs: Promise<unknown>[] = [];
    for (const { id } of slow) {
      signedIn.userId = id;
      let hear = () => undefined as void;
      const isReading = new Promise<void>((resolve) => (hear = resolve));
      const body = new ReadableStream<Uint8Array>({ start: (controller) => void stops.push(() => controller.error(new Error("обрив"))), pull: (controller) => { controller.enqueue(new Uint8Array(10)); hear(); return new Promise(() => undefined); } });
      jobs.push(libraryRoute.POST(new NextRequest("http://localhost/upload", { method: "POST", body, duplex: "half", headers: { "content-type": "multipart/form-data; boundary=x" } } as ConstructorParameters<typeof NextRequest>[1])).catch((error: unknown) => String(error)));
      await isReading;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect((await upload(last.id, buildBox())).status).toBe(200);
    for (const stop of stops) stop();
    await Promise.all(jobs);
  });
});

describe("файли зникли зі сховища", () => {
  const LARGE = { ...DEFAULT_FITS.prop, heightMm: 2500 };
  const readVersions = () => prisma.worldAssetVersion.findMany({ orderBy: [{ assetId: "asc" }, { version: "asc" }], select: { assetId: true, version: true, storageKey: true, files: true, report: true } });
  const readStored = async () => Promise.all((await readVersions()).map(async ({ storageKey, files }) => Promise.all(["source.glb" as const, ...(Object.keys(files as object) as AssetFile[])].map(async (file) => (await findAssetStore()!.get(storageKey, file))?.byteLength ?? null))));
  const rewriteFit = (assetId: number, fit: AssetFit) => upload(signedIn.userId, buildBox(), { fit: JSON.stringify(fit) }, assetId);

  it("той самий файл повертає їх у ту саму версію: запис, підписи й поставлена фігура лишаються", async () => {
    const mill = await createMill();
    const { id } = mill.gm;
    const { body } = await upload(id, buildBox());
    const model = { assetId: body.assetId!, version: 1 };
    expect(await saveNodes(mill, [placed(model)])).toMatchObject({ ok: true });
    await publish(mill);
    const [versions, stored] = [await readVersions(), await readStored()];
    folder.clear();
    expect((await getFile(mill, mill.player.id, model)).status).toBe(404);

    expect(await upload(id, buildBox(), { name: "Скриня" })).toEqual({ status: 200, body: { ...model, knownAs: "Ящик", isRepeat: true, isRestored: true } });
    expect(await readVersions()).toEqual(versions);
    expect(await readStored()).toEqual(stored);
    expect(stored.flat()).not.toContain(null);
    expect((await getFile(mill, mill.player.id, model)).status).toBe(200);
    expect(await upload(id, buildBox())).toEqual({ status: 200, body: { ...model, knownAs: "Ящик", isRepeat: true } });
  });

  it("оживають усі версії з цього файла, кожна зі своїм розміром, навіть коли зник лише один файл", async () => {
    const { id } = await createUser("owner");
    const { body } = await upload(id, buildBox());
    expect((await rewriteFit(body.assetId!, LARGE)).body).toEqual({ assetId: body.assetId, version: 2 });
    const [versions, stored] = [await readVersions(), await readStored()];
    rmSync(join(folder.path, versions[0].storageKey, "0.glb"));
    rmSync(join(folder.path, versions[1].storageKey), { recursive: true });
    expect(await upload(id, buildBox())).toMatchObject({ status: 200, body: { assetId: body.assetId, isRestored: true } });
    expect(await readVersions()).toEqual(versions);
    expect(await readStored()).toEqual(stored);
  });

  it("чужий такий самий файл нічого не повертає, а обірваний запис доводить до кінця наступна спроба", async () => {
    const [owner, other] = [await createUser("owner"), await createUser("other")];
    await upload(owner.id, buildBox());
    folder.clear();
    expect((await upload(other.id, buildBox())).body).toEqual({ assetId: expect.any(Number), version: 1 });
    expect((await readStored())[0]).toContain(null);
    store.brokenFile = "0.glb";
    await expect(saveModel({ userId: owner.id, assetId: null, purpose: "prop", details: { ...DETAILS }, fit: DEFAULT_FITS.prop, thumbnail: null, bytes: buildBox() })).rejects.toThrow("PUT 503");
    store.brokenFile = null;
    expect((await upload(owner.id, buildBox())).body.isRestored).toBe(true);
    expect((await readStored()).flat()).not.toContain(null);
  });

  it("обробити знову без вихідного файла: сказано завантажити його ще раз", async () => {
    const { id } = await createUser("owner");
    const { body } = await upload(id, buildBox());
    folder.clear();
    expect(await upload(id, null, {}, body.assetId)).toEqual({ status: 404, body: { error: "bad_asset", message: expect.stringContaining("Замінити файл") } });
    expect(await upload(id, buildBox(), { author: "Ткач" }, body.assetId)).toEqual({ status: 200, body: { assetId: body.assetId, version: 1, isRepeat: true, isRestored: true } });
    expect((await readLibrary(id)).assets).toMatchObject([{ author: "Ткач", version: 1 }]);
  });
});

describe("вихідний файл", () => {
  const getSource = async (userId: number | null, assetId: number | string) => {
    signedIn.userId = userId;
    return sourceRoute.GET(new NextRequest("http://localhost/source"), { params: Promise.resolve({ assetId: String(assetId) }) });
  };

  it("віддає лише власникові: майстер і гравці кампанії з цією моделлю отримують ту саму відповідь, що й про неіснуючу", async () => {
    const mill = await createMill();
    const author = mill.player;
    const model = await addModel(author.id, { shade: 0.1 });
    expect(await changeGrant("PUT", mill.sessionId, author.id, model.assetId)).toBe(200);
    expect(await saveNodes(mill, [placed(model)])).toMatchObject({ ok: true });
    await publish(mill);
    const { id: stranger } = await createUser("stranger");
    for (const userId of [mill.gm.id, stranger]) expect(await readFileReply(await getSource(userId, model.assetId))).toEqual(NOT_FOUND);
    expect(await readFileReply(await getSource(author.id, 999_999_999))).toEqual(NOT_FOUND);
    expect(await readFileReply(await getSource(author.id, "1 OR 1=1"))).toEqual(NOT_FOUND);
    expect((await getSource(null, model.assetId)).status).toBe(401);

    const reply = await getSource(author.id, model.assetId);
    expect(new Uint8Array(await reply.arrayBuffer())).toEqual(new Uint8Array(buildBox(0.1)));
    expect(Object.fromEntries(reply.headers)).toMatchObject({ "cache-control": "no-store, private", "x-content-type-options": "nosniff", "content-disposition": expect.stringMatching(/^attachment/), "content-type": "model/gltf-binary" });
  });

  it("гравець за столом не отримує вихідного файла моделі майстра, а після видалення не отримує й власник", async () => {
    const mill = await createMill();
    const model = await addModel(mill.gm.id);
    expect(await saveNodes(mill, [placed(model)])).toMatchObject({ ok: true });
    await publish(mill);
    expect(await readFileReply(await getSource(mill.player.id, model.assetId))).toEqual(NOT_FOUND);
    expect((await getSource(mill.gm.id, model.assetId)).status).toBe(200);
    await hideAsset(mill.gm.id, model.assetId);
    expect(await readFileReply(await getSource(mill.gm.id, model.assetId))).toEqual(NOT_FOUND);
  });
});
