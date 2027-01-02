import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { findCreatureFolk } from "@/rules/world3d/creatures/creature-folk";
import { setMapCreatureCutout, setMapCreatureSize } from "@/server/db/game-map-creatures";
import { deleteTokenImage, setMapCreatureImage } from "@/server/db/token-images";
import { addGoblin, createMill, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const findShown = async (mill: Mill, userId: number, creatureId: number) => (await look(mill, userId)).actors.find(({ key }) => key === `creature:${creatureId}`)!;
async function openYard() {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const [hero] = (await look(mill, mill.player.id)).actors;
  const { creatureId } = await addGoblin(mill, [hero.at[0] + 3000, hero.at[1], hero.at[2]]);
  return { mill, creatureId, folk: findCreatureFolk("goblin", creatureId)! };
}
const wake = ({ sceneId }: Mill) => ({ worldSceneId: sceneId, isGmOnly: false, ownerUserIds: [] });

describe("людиноподібна істота стоїть тілом героя", () => {
  it("майстер і гравець бачать той самий вигляд, і після повторного читання також", async () => {
    const { mill, creatureId, folk } = await openYard();
    for (const { id } of [mill.gm, mill.player, mill.player]) {
      const shown = await findShown(mill, id, creatureId);
      expect(shown.look).toEqual(folk);
      expect(shown).not.toHaveProperty("creature");
    }
  });

  it("силует майстра вертає фігурку всім, і поле чує обидві зміни", async () => {
    const { mill, creatureId, folk } = await openYard();
    const room = await hearRoom(mill.sessionId);
    expect(await setMapCreatureCutout(mill.sessionId, mill.gm.id, creatureId, true)).toMatchObject({ ok: true });
    for (const { id } of [mill.gm, mill.player]) expect((await findShown(mill, id, creatureId)).look).toBeNull();
    expect(await setMapCreatureCutout(mill.sessionId, mill.gm.id, creatureId, false)).toMatchObject({ ok: true });
    for (const { id } of [mill.gm, mill.player]) expect((await findShown(mill, id, creatureId)).look).toEqual(folk);
    await room.expectHeard([1, 2].flatMap(() => [expect.objectContaining(wake(mill)), expect.not.objectContaining(wake(mill))]));
  });

  it("картинка майстра сильніша, а видалена з бібліотеки вертає тіло без оновлення сторінки", async () => {
    const { mill, creatureId, folk } = await openYard();
    const imageKey = "tokens/disguise.webp";
    await prisma.userTokenImage.create({ data: { userId: mill.gm.id, imageKey } });
    const room = await hearRoom(mill.sessionId);
    expect(await setMapCreatureImage(mill.sessionId, mill.gm.id, creatureId, imageKey)).toMatchObject({ ok: true });
    expect((await findShown(mill, mill.player.id, creatureId)).look).toBeNull();
    expect(await deleteTokenImage(mill.gm.id, imageKey)).toMatchObject({ ok: true });
    expect((await findShown(mill, mill.player.id, creatureId)).look).toEqual(folk);
    await room.expectHeard([1, 2].flatMap(() => [expect.objectContaining(wake(mill)), expect.not.objectContaining(wake(mill))]));
  });

  it("вигляд, складений майстром, сильніший за типове тіло", async () => {
    const { mill, creatureId } = await openYard();
    const creatureLook = { body: "wolf", dyes: "frost", scale: 1.2 };
    await prisma.gameWorldActor.updateMany({ where: { creatureId }, data: { creatureLook } });
    expect(await findShown(mill, mill.player.id, creatureId)).toMatchObject({ look: null, creature: creatureLook });
  });

  it("вигляд героя, даний істоті, сильніший за типове тіло й модель виду; картинка майстра ховає і його", async () => {
    const { mill, creatureId, folk } = await openYard();
    const own = { ...folk, body: { ...folk.body, heightCm: folk.body.heightCm + 30 } };
    await prisma.gameWorldActor.updateMany({ where: { creatureId }, data: { creatureLook: own } });
    for (const key of ["goblin", "wolf"]) {
      await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { creatureKey: key } });
      const shown = await findShown(mill, mill.player.id, creatureId);
      expect(shown.look).toEqual(own);
      expect(shown).not.toHaveProperty("creature");
    }
    await prisma.userTokenImage.create({ data: { userId: mill.gm.id, imageKey: "tokens/mask.webp" } });
    await setMapCreatureImage(mill.sessionId, mill.gm.id, creatureId, "tokens/mask.webp");
    expect((await findShown(mill, mill.player.id, creatureId)).look).toBeNull();
  });

  it("завантажена модель сильніша за типове тіло", async () => {
    const { mill, creatureId } = await openYard();
    const { id: assetId } = await prisma.worldAsset.create({ data: { ownerUserId: mill.gm.id, purpose: "creature", name: "Модель", author: "Автор", license: "own", rightsConfirmedAt: new Date(), currentVersion: 1 } });
    await prisma.worldAssetVersion.create({ data: { assetId, version: 1, sourceDigest: "1".padStart(64, "0"), sourceBytes: 1, storedBytes: 1, storageKey: "folk-model", files: [], report: { rig: "file", acts: { idle: "Idle" } } } });
    await prisma.gameWorldActor.updateMany({ where: { creatureId }, data: { assetId, assetVersion: 1 } });
    const shown = await findShown(mill, mill.player.id, creatureId);
    expect(shown.model).toBeDefined();
    expect(shown.look).toBeNull();
  });

  it("більша істота стає вищою, істота без тіла лишається портретом, а подоба героя — звіром", async () => {
    const { mill, creatureId, folk } = await openYard();
    expect(await setMapCreatureSize(mill.sessionId, mill.gm.id, creatureId, "large")).toMatchObject({ ok: true });
    expect((await findShown(mill, mill.player.id, creatureId)).look!.body.heightCm).toBeGreaterThan(folk.body.heightCm);
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { creatureKey: "mage" } });
    expect(await findShown(mill, mill.player.id, creatureId)).toMatchObject({ look: null });
    const { persId } = await prisma.gameSessionMember.findFirstOrThrow({ where: { id: mill.actor.memberId } });
    await prisma.persWildshape.create({ data: { persId: persId!, creatureKey: "goblin", isActive: true } });
    expect((await look(mill, mill.player.id)).actors.find(({ key }) => key === `hero:${mill.actor.memberId}`)!.look).toBeNull();
  });
});
