import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const sights = vi.hoisted(() => ({ built: 0 }));
vi.mock("@/rules/world3d/sight/sight", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/rules/world3d/sight/sight")>();
  return { ...original, buildWorldSight: (...args: Parameters<typeof original.buildWorldSight>) => { sights.built += 1; return original.buildWorldSight(...args); } };
});

import { prisma } from "@/lib/prisma";
import type { WorldSettings } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { listWorldActors } from "@/server/db/game-world-actors";
import { loadPublishedWorld, loadShownSpace } from "@/server/db/game-world-documents";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { startCombat } from "@/server/db/game-combat";
import { addMapCreatures } from "@/server/db/game-map-creatures";
import { bindMemberPers, findGameSessionView } from "@/server/db/game-sessions";
import { findSceneWorld, showScene } from "@/server/db/game-worlds";
import { disconnectDatabase } from "../user-data";
import { addGoblin, createMill, createPers, createUser, edit, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
vi.setConfig({ testTimeout: 60_000 });

const CELLAR: Vec3Mm = [-4000, -3000, -8000];
const ROAD: Vec3Mm = [-16_000, -62, 5400];
const DARK_FIELD: Vec3Mm = [-18_500, -116, 11_000];
const DOORSTEP: Vec3Mm = [-8000, -70, 4000];
const [BEFORE_DOOR, BEHIND_DOOR]: Vec3Mm[] = [[-5600, -70, 4000], [-5600, 0, -2000]];
/// Місця в темряві за стільки футів від входу партії.
const DARK_PLACES: Record<number, Vec3Mm> = { 18: DARK_FIELD, 52: [-27_500, 1583, -7500], 75: [-17_500, -39, -17_500], 102: [-27_500, 1544, 35_000], 126: [-25_000, 2898, -32_500] };

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function changeSettings(mill: Mill, change: Partial<WorldSettings>) {
  const { document } = await look(mill, mill.gm.id);
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, ...change });
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

const listKeys = async (mill: Mill, userId: number) => (await look(mill, userId)).actors.map(({ key }) => key);
const place = (mill: Mill, creatureId: number, goal: Vec3Mm) => send(mill, mill.gm.id, { kind: "place", actor: { kind: "creature", creatureId }, goal });

it("простір сцени гравця зібрано без таємного, навіть коли майстрів уже в памʼяті", async () => {
  const mill = await createMill();
  const { settings } = (await look(mill, mill.gm.id)).document!;
  const crate = { id: "secret-crate", kind: "block" as const, shape: "box" as const, at: ROAD, yaw: 0, size: [2000, 3000, 2000] as Vec3Mm, material: "stone" as const, isSecret: true };
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(crate.id, null, crate)], settings);
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
  const world = (await findSceneWorld(mill.sessionId, mill.sceneId))!;
  const document = await loadPublishedWorld(world);
  const isRoadClear = async (userId: number, isGm: boolean) => {
    const view = await showScene({ userId, isGm, isArchived: false }, world, document, await listWorldActors(world.id));
    return loadShownSpace(view).isBodyClear([ROAD[0], ROAD[1] + 100, ROAD[2]], { radius: 400, height: 1700 });
  };
  expect([await isRoadClear(mill.gm.id, true), await isRoadClear(mill.player.id, false), await isRoadClear(mill.gm.id, true)]).toEqual([false, true, false]);
});

describe("гравець дістає лише тих, кого бачать його герої", () => {
  it("істота в погребі є тільки в майстра, поки світ не відкритий усім", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const goblin = `creature:${(await addGoblin(mill, CELLAR)).creatureId}`;
    expect(await listKeys(mill, mill.player.id)).toContain(goblin);
    await changeSettings(mill, { sight: "heroes" });
    expect(await listKeys(mill, mill.gm.id)).toContain(goblin);
    expect(JSON.stringify(await look(mill, mill.player.id))).not.toContain(goblin);
    expect(await listKeys(mill, mill.player.id)).toEqual([`hero:${mill.actor.memberId}`]);
  });

  it("щойно істота вийшла на очі — вона є, а хід невидимої нікого не називає", async () => {
    const mill = await createMill();
    await changeSettings(mill, { sight: "heroes" });
    await send(mill, mill.player.id, { kind: "enter" });
    const { creatureId } = await addGoblin(mill, CELLAR);
    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    const { id } = await prisma.gameCombatant.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, gameMapCreatureId: creatureId } });
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: id } });
    expect((await look(mill, mill.player.id)).turn).toBeNull();
    expect(await place(mill, creatureId, ROAD)).toMatchObject({ ok: true });
    const shown = await look(mill, mill.player.id);
    expect(shown.actors.map(({ key }) => key)).toContain(`creature:${creatureId}`);
    expect(shown.turn).toMatchObject({ key: `creature:${creatureId}`, spentMm: 0 });
  });

  it("істота за низьким ящиком приходить, а прихована майстром, за складеними ящиками й таємні вузол із зоною — ні", async () => {
    const mill = await createMill();
    await changeSettings(mill, { sight: "heroes" });
    await send(mill, mill.player.id, { kind: "enter" });
    const [x, y, z] = ROAD;
    expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [x - 4000, y, z] })).toMatchObject({ ok: true });
    const { creatureId } = await addGoblin(mill, [x + 1000, y, z]);
    const goblin = `creature:${creatureId}`;
    const buildCrate = (id: string, bottom: number) => ({ id, kind: "block" as const, shape: "box" as const, at: [x, y + bottom, z] as Vec3Mm, yaw: 0, size: [900, 1300, 4000] as Vec3Mm, material: "planks" as const });
    const place = { at: [x + 1000, y, z + 800] as Vec3Mm, yaw: 0, isSecret: true as const };
    const publish = async (nodes: Parameters<typeof edit>[2][]) => {
      const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, nodes.map((node) => edit(node!.id, null, node)), null);
      if (!saved.ok) throw new Error(saved.reason);
      expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
    };
    await publish([
      buildCrate("crate-low", 0),
      { ...place, id: "secret-hoard", kind: "prop", model: "chest", scale: 1 },
      { ...place, id: "secret-noise", kind: "zone", use: "sound", size: [1000, 1000, 1000], sound: { key: "cave", volume: 40, reachMm: 0 } },
    ]);
    const shown = JSON.stringify(await look(mill, mill.player.id));
    expect([shown.includes("crate-low"), shown.includes(goblin), shown.includes("secret-")]).toEqual([true, true, false]);
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
    expect(JSON.stringify(await look(mill, mill.player.id))).not.toContain(goblin);
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: [] } });
    await publish([buildCrate("crate-high", 1300)]);
    expect(JSON.stringify(await look(mill, mill.player.id))).not.toContain(goblin);
    expect(await listKeys(mill, mill.gm.id)).toContain(goblin);
  });

  it("прихований біля входу не зсуває героя: місце входу не каже, що там хтось є", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const findHero = async () => (await look(mill, mill.gm.id)).actors.find(({ key }) => key === `hero:${mill.actor.memberId}`)!.at;
    const free = await findHero();
    await send(mill, mill.gm.id, { kind: "remove", actor: mill.actor });
    const { creatureId } = await addGoblin(mill, [...free]);
    await send(mill, mill.player.id, { kind: "enter" });
    expect(await findHero()).not.toEqual(free);
    await send(mill, mill.gm.id, { kind: "remove", actor: mill.actor });
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
    await send(mill, mill.player.id, { kind: "enter" });
    expect(await findHero()).toEqual(free);
  });

  it("уночі видно лише до межі світла чи темного зору, а поправка майстра на токені її пересуває", async () => {
    const mill = await createMill();
    await changeSettings(mill, { sight: "heroes", hour: 0 });
    await send(mill, mill.player.id, { kind: "enter" });
    const { creatureId } = await addGoblin(mill, DARK_FIELD);
    const isSeen = async () => (await listKeys(mill, mill.player.id)).includes(`creature:${creatureId}`);
    expect(await isSeen()).toBe(false);
    const where = { sceneId_memberId: { sceneId: mill.sceneId, memberId: mill.actor.memberId } };
    await prisma.gameSceneHeroToken.update({ where, data: { darkvisionFeet: 60 } });
    expect(await isSeen()).toBe(true);
    await prisma.gameSceneHeroToken.update({ where, data: { darkvisionFeet: 0 } });
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { lightBrightFeet: 5, lightDimFeet: 5 } });
    expect(await isSeen()).toBe(true);
  });

  it("свого видно й крізь стіну, а гість без героя дивиться очима партії", async () => {
    const mill = await createMill();
    const [friend, guest] = [await createUser("friend"), await createUser("guest")];
    for (const user of [friend, guest]) await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: user.id, role: "PLAYER" } });
    await bindMemberPers(mill.sessionId, friend.id, await createPers(friend.id, "Борис"));
    await changeSettings(mill, { sight: "heroes" });
    expect(await listKeys(mill, guest.id)).toEqual([]);
    await send(mill, mill.gm.id, { kind: "enter" });
    const other = (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: friend.id } })).id;
    expect(await send(mill, mill.gm.id, { kind: "place", actor: { kind: "hero", memberId: other }, goal: CELLAR })).toMatchObject({ ok: true });
    expect(await listKeys(mill, friend.id)).toEqual([`hero:${other}`]);
    expect(await listKeys(mill, mill.player.id)).toEqual([`hero:${mill.actor.memberId}`]);
    expect((await listKeys(mill, guest.id)).sort()).toEqual([`hero:${mill.actor.memberId}`, `hero:${other}`].sort());
  });

  it("шлях істоти починається там, де її вперше видно", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const goblin = await addGoblin(mill, [-6000, 0, -2000]);
    await send(mill, mill.gm.id, { kind: "opening", key: "mill-south:main", state: "open" });
    const { geometryKey, actors } = await look(mill, mill.gm.id);
    const { revision } = actors.find(({ key }) => key === `creature:${goblin.creatureId}`)!;
    expect(await send(mill, mill.gm.id, { kind: "move", actor: goblin, expect: { actorRev: revision, geometryKey }, goal: [...DOORSTEP], mode: "walk" })).toMatchObject({ ok: true });
    const readMove = async (userId: number) => (await look(mill, userId)).actors.find(({ key }) => key === `creature:${goblin.creatureId}`)!.move!;
    await changeSettings(mill, { sight: "heroes" });
    const [whole, shown] = [await readMove(mill.gm.id), await readMove(mill.player.id)];
    expect(whole.points[0][2]).toBeLessThan(0);
    expect(shown.points[0][2]).toBeGreaterThan(whole.points[0][2]);
    expect(shown.points.at(-1)).toEqual(whole.points.at(-1));
    expect(shown.durationMs).toBeLessThan(whole.durationMs);
  });

  it("незмінену сцену вдруге не рахує, а двері, світло, рух і осліплення видно одразу", async () => {
    const mill = await createMill();
    const hero = { sceneId_memberId: { sceneId: mill.sceneId, memberId: mill.actor.memberId } };
    await changeSettings(mill, { sight: "heroes", hour: 12 });
    await send(mill, mill.player.id, { kind: "enter" });
    const { creatureId } = await addGoblin(mill, BEHIND_DOOR);
    const placeHero = (goal: Vec3Mm) => send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal });
    const turnDoor = (state: "open" | "closed") => send(mill, mill.gm.id, { kind: "opening", key: "mill-south:main", state });
    const setConditions = (conditions: string[]) => prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions } });
    const lightCreature = (feet: number) => prisma.gameMapCreature.update({ where: { id: creatureId }, data: { lightBrightFeet: feet, lightDimFeet: feet } });
    const readSight = async () => {
      sights.built = 0;
      return { isSeen: (await listKeys(mill, mill.player.id)).includes(`creature:${creatureId}`), built: sights.built };
    };
    const steps: Array<[string, () => Promise<unknown>, boolean]> = [
      ["зачинені двері", async () => { await placeHero(BEFORE_DOOR); await turnDoor("closed"); }, false],
      ["відчинені двері", () => turnDoor("open"), true],
      ["герой пішов за млин", () => placeHero(CELLAR), false],
      ["герой повернувся", () => placeHero(BEFORE_DOOR), true],
      ["герой осліп", () => setConditions(["blinded"]), false],
      ["герой прозрів", () => setConditions([]), true],
      ["істота вийшла з очей", () => place(mill, creatureId, CELLAR), false],
      ["настала ніч, істота в полі", async () => { await changeSettings(mill, { hour: 0 }); await placeHero([-18_500, -45, 5400]); await place(mill, creatureId, DARK_FIELD); }, false],
      ["істота засвітила смолоскип", () => lightCreature(5), true],
      ["смолоскип згас", () => lightCreature(0), false],
      ["майстер дав темний зір", () => prisma.gameSceneHeroToken.update({ where: hero, data: { darkvisionFeet: 60 } }), true],
    ];
    for (const [name, change, isSeen] of steps) {
      await change();
      expect([name, (await readSight()).isSeen]).toEqual([name, isSeen]);
      expect([name, await readSight()]).toEqual([name, { isSeen, built: 0 }]);
    }
  });

  it("памʼять зору спільна лише для тих самих очей: двоє гравців і дві кімнати одне одному не підказують", async () => {
    const [mill, other] = [await createMill(), await createMill()];
    const friend = await createUser("friend");
    await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: friend.id, role: "PLAYER" } });
    await bindMemberPers(mill.sessionId, friend.id, await createPers(friend.id, "Борис"));
    const friendHero = (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: friend.id } })).id;
    for (const room of [mill, other]) {
      await changeSettings(room, { sight: "heroes" });
      await send(room, room.gm.id, { kind: "enter" });
    }
    const [goblin, stranger] = [await addGoblin(mill, CELLAR), await addGoblin(other, ROAD)];
    await send(mill, mill.gm.id, { kind: "place", actor: { kind: "hero", memberId: friendHero }, goal: [-6000, -3000, -8000] });
    for (let round = 0; round < 2; round += 1) {
      expect(await listKeys(mill, friend.id)).toContain(`creature:${goblin.creatureId}`);
      expect(await listKeys(mill, mill.player.id)).toEqual([`hero:${mill.actor.memberId}`]);
      expect((await listKeys(other, other.player.id)).sort()).toEqual([`creature:${stranger.creatureId}`, `hero:${other.actor.memberId}`]);
    }
  });
});

describe("темний зір у 3D той самий, що на пласкій мапі", () => {
  it.each([
    { name: "раса", feet: 60, hasGoggles: false, houseRules: {} },
    { name: "раса й окуляри", feet: 120, hasGoggles: true, houseRules: {} },
    { name: "домашнє правило", feet: 30, hasGoggles: false, houseRules: { darkvisionRange: 30 } },
    { name: "домашнє правило й окуляри", feet: 90, hasGoggles: true, houseRules: { darkvisionRange: 30 } },
  ])("$name: $feet футів", async ({ feet, hasGoggles, houseRules }) => {
    const mill = await createMill();
    const { raceId } = await prisma.race.findFirstOrThrow({ where: { traits: { some: { feature: { darkvisionRange: 60, ruleset: "RULES_2014" } } } } });
    const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
    const goggles = await prisma.magicItem.findFirstOrThrow({ where: { engName: "Goggles of Night", ruleset: "RULES_2014" } });
    await prisma.pers.update({ where: { persId: persId! }, data: { raceId, houseRules, ...(hasGoggles ? { magicItems: { create: { magicItemId: goggles.magicItemId, isEquipped: true } } } : {}) } });
    await changeSettings(mill, { sight: "heroes", hour: 0 });
    await send(mill, mill.player.id, { kind: "enter" });
    const placed = new Map<string, number>();
    for (const [distance, at] of Object.entries(DARK_PLACES)) placed.set(`creature:${(await addGoblin(mill, at)).creatureId}`, Number(distance));

    const flat = (await findGameSessionView(mill.sessionId, mill.player.id))!.members.find(({ heroId }) => heroId === mill.actor.memberId)!;
    expect(flat.darkvisionFeet).toBe(feet);
    const listSeen = async () => (await listKeys(mill, mill.player.id)).flatMap((key) => placed.get(key) ?? []);
    const fromSheet = await listSeen();
    expect(fromSheet).toEqual([...placed.values()].filter((distance) => distance < feet));
    await prisma.gameSceneHeroToken.updateMany({ where: { memberId: mill.actor.memberId }, data: { darkvisionFeet: flat.darkvisionFeet } });
    expect(await listSeen()).toEqual(fromSheet);
  });
});

describe("вигляд істоти в 3D відкриває не більше, ніж портрет на пласкій мапі", () => {
  async function addCreature(mill: Mill, creatureKey: string, at: Vec3Mm) {
    expect(await addMapCreatures(mill.sessionId, mill.gm.id, { creatureKey, ruleset: "RULES_2014", count: 1, customName: "Тінь" })).toMatchObject({ ok: true });
    const { id } = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSceneId: mill.sceneId }, orderBy: { id: "desc" } });
    expect(await place(mill, id, at)).toMatchObject({ ok: true });
    return id;
  }
  const readCreature = async (mill: Mill, userId: number, id: number) => (await look(mill, userId)).actors.find(({ key }) => key === `creature:${id}`)!;

  it("вовка видно вовком, але ключа бестіарію у відповіді немає; без моделі чи з чужою картинкою рецепта немає ні в кого", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const [wolf, goblin] = [await addCreature(mill, "wolf", ROAD), await addCreature(mill, "goblin", DOORSTEP)];
    expect(await readCreature(mill, mill.player.id, wolf)).toMatchObject({ creature: { body: "wolf" } });
    expect(JSON.stringify(await readCreature(mill, mill.player.id, wolf))).not.toContain("creatureKey");
    expect(await readCreature(mill, mill.player.id, goblin)).not.toHaveProperty("creature");

    const customImageKey = "tokens/disguise.webp";
    await prisma.userTokenImage.create({ data: { userId: mill.gm.id, imageKey: customImageKey } });
    await prisma.gameMapCreature.update({ where: { id: wolf }, data: { customImageKey } });
    for (const { id } of [mill.gm, mill.player]) expect(await readCreature(mill, id, wolf)).not.toHaveProperty("creature");
  });
});
