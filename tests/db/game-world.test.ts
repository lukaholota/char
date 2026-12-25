import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
/// Гонки тут — як між двома процесами сервера: черга лише в памʼяті одного, тож захищати мусить база.
vi.mock("@/server/db/game-world-queue", () => ({ createQueue: () => (_sceneId: number, run: () => unknown) => run() }));

import type { WorldMoveMode } from "@/rules/world3d/path";
import type { WorldActorRef, WorldCommand } from "@/rules/world3d/protocol";
import { MILL_GALLERY_MM } from "@/rules/world3d/templates/mill";
import type { Vec3Mm } from "@/rules/world3d/units";
import { startCombat } from "@/server/db/game-combat";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { createGameScene, replaceGameSceneMap } from "@/server/db/game-scenes";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { findWorldDraft, publishWorldDraft, restoreWorldVersion, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, buildMove, CHEST, createMill, createPers, createUser, edit, GALLERY, look, resetWorlds, send, type Draftless } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

describe("вхід і рух", () => {
  it("гравець заводить героя, піднімається на галерею, і це бачить майстер та токен сцени", async () => {
    const mill = await createMill();
    expect(await send(mill, mill.player.id, { kind: "enter" })).toMatchObject({ ok: true });
    const moved = await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY));
    expect(moved).toMatchObject({ ok: true, move: { supportId: "mill-gallery", actorRev: 2 } });
    const seen = (await look(mill, mill.gm.id)).actors[0];
    expect(seen).toMatchObject({ supportId: "mill-gallery", canMove: true, isFoe: false });
    expect(seen.move!.points.at(-1)).toEqual(seen.at);
    expect(await prisma.gameSceneHeroToken.findFirstOrThrow({ where: { sceneId: mill.sceneId } })).toMatchObject({ elevationFeet: 15 });
  });

  it("повтор тієї самої команди не рухає вдруге, а той самий id з іншою метою — помилка", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const [move, commandId] = [await buildMove(mill, mill.player.id, GALLERY), randomUUID()];
    const first = await send(mill, mill.player.id, move, commandId);
    expect(await send(mill, mill.player.id, move, commandId)).toEqual(first);
    expect((await look(mill, mill.player.id)).actors[0].revision).toBe(2);
    expect(await send(mill, mill.player.id, { ...move, goal: [0, 0, 0] } as Draftless<WorldCommand>, commandId)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await send(mill, mill.player.id, move)).toMatchObject({ ok: false, reason: "stale" });
  });

  it("дві одночасні команди з однієї версії: проходить одна", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const move = await buildMove(mill, mill.player.id, GALLERY);
    const replies = await Promise.all([send(mill, mill.player.id, move), send(mill, mill.player.id, move)]);
    expect(replies.map((reply) => reply.ok).sort()).toEqual([false, true]);
  });

  it("чужим учасником гравець не керує й не ставить нікого на мапу", async () => {
    const mill = await createMill();
    const goblin = await addGoblin(mill, GALLERY);
    const { geometryKey } = await look(mill, mill.player.id);
    expect(await send(mill, mill.player.id, { kind: "move", actor: goblin, expect: { actorRev: 1, geometryKey }, goal: [...GALLERY], mode: "walk" })).toMatchObject({ reason: "forbidden" });
    expect(await send(mill, mill.player.id, { kind: "place", actor: goblin, goal: [...GALLERY] })).toMatchObject({ reason: "forbidden" });
    expect(await send(mill, mill.player.id, { kind: "reveal", key: "mill-hall", isRevealed: true })).toMatchObject({ reason: "forbidden" });
    const stranger = await createUser("stranger");
    expect(await send(mill, stranger.id, { kind: "enter" })).toMatchObject({ reason: "forbidden" });
  });

  it("у бою ходить лише поточний учасник і не далі своєї швидкості", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    await addGoblin(mill, [-7500, MILL_GALLERY_MM, -500]);
    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    const combatants = await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } });
    const giveTurn = (isHero: boolean) => prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: combatants.find((row) => (row.persId !== null) === isHero)!.id } });
    await giveTurn(false);
    const start = (await look(mill, mill.player.id)).actors.find((actor) => actor.key.startsWith("hero"))!.at;
    const near: Vec3Mm = [start[0] + 1500, start[1], start[2]];
    expect(await send(mill, mill.player.id, await buildMove(mill, mill.player.id, near))).toMatchObject({ reason: "out_of_turn" });
    await giveTurn(true);
    expect(await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY))).toMatchObject({ reason: "out_of_range" });
    expect(await send(mill, mill.player.id, await buildMove(mill, mill.player.id, near))).toMatchObject({ ok: true });
    const { turn } = await look(mill, mill.player.id);
    expect(turn).toMatchObject({ key: `hero:${mill.actor.memberId}`, spentMm: 1500 });
    const readWalk = async () => {
      const { actors, turn: now } = await look(mill, mill.player.id);
      return [actors.find((actor) => actor.key === now!.key)!.ability!.budgetsMm.walk, now!.spentMm];
    };
    expect(await readWalk()).toEqual([9144, 1500]);
    expect(await send(mill, mill.player.id, { kind: "budget", actor: mill.actor, change: "dash" })).toMatchObject({ ok: true });
    expect(await readWalk()).toEqual([2 * 9144, 1500]);
  });

  it("«Ривок» і підведення рахує сервер: лише свій хід, лише свій герой, повтор нічого не подвоює", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const goblin = await addGoblin(mill, [-7500, MILL_GALLERY_MM, -500]);
    const budget = (change: "dash" | "stand", actor: WorldActorRef = mill.actor) => ({ kind: "budget" as const, actor, change });
    const setProne = (conditions: string[]) => prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions } });
    const readConditions = async () => (await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } })).conditions;
    const readTurn = async () => {
      const { turn, actors } = await look(mill, mill.player.id);
      return { spentMm: turn!.spentMm, walkMm: actors.find(({ key }) => key === turn!.key)!.ability!.budgetsMm.walk };
    };

    expect(await send(mill, mill.player.id, budget("dash"))).toMatchObject({ reason: "out_of_turn" });
    await setProne(["prone", "poisoned"]);
    expect(await send(mill, mill.player.id, budget("stand"))).toMatchObject({ ok: true });
    expect(await readConditions()).toEqual(["poisoned"]);
    expect(await send(mill, mill.player.id, budget("stand"))).toMatchObject({ reason: "stale" });

    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    const combatants = await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } });
    const giveTurn = (isHero: boolean) => prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: combatants.find((row) => (row.persId !== null) === isHero)!.id } });
    await giveTurn(false);
    await setProne(["prone"]);
    expect(await send(mill, mill.player.id, budget("stand"))).toMatchObject({ reason: "out_of_turn" });
    expect(await send(mill, mill.player.id, budget("dash", goblin))).toMatchObject({ reason: "forbidden" });
    expect(await readConditions()).toEqual(["prone"]);

    await giveTurn(true);
    expect(await send(mill, mill.player.id, budget("stand"))).toMatchObject({ ok: true });
    expect(await readTurn()).toEqual({ spentMm: 4572, walkMm: 9144 });
    const commandId = randomUUID();
    expect(await send(mill, mill.player.id, budget("dash"), commandId)).toMatchObject({ ok: true });
    expect(await send(mill, mill.player.id, budget("dash"), commandId)).toMatchObject({ ok: true });
    expect(await readTurn()).toEqual({ spentMm: 4572, walkMm: 2 * 9144 });
    expect(await send(mill, mill.player.id, budget("dash"))).toMatchObject({ ok: true });
    expect(await readTurn()).toEqual({ spentMm: 4572, walkMm: 3 * 9144 });

    await setProne(["prone", "grappled"]);
    expect(await send(mill, mill.player.id, budget("stand"))).toMatchObject({ reason: "out_of_range" });
    expect(await send(mill, mill.player.id, budget("dash"))).toMatchObject({ reason: "out_of_range" });

    await setProne([]);
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatRound: 2 } });
    expect(await readTurn()).toEqual({ spentMm: 0, walkMm: 9144 });
  });

  it("«Ривок» подвоює саме той рух, яким рухаються: велетенський орел пролітає 160 футів, а йде 20", async () => {
    const mill = await createMill();
    const eagle = await addGoblin(mill, [-7600, 0, 5000]);
    await prisma.gameMapCreature.update({ where: { id: eagle.creatureId }, data: { creatureKey: "giant-eagle" } });
    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    const { id } = await prisma.gameCombatant.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, gameMapCreatureId: eagle.creatureId } });
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: id } });
    const go = async (goal: Vec3Mm, mode: WorldMoveMode) => {
      const { geometryKey, actors } = await look(mill, mill.gm.id);
      return send(mill, mill.gm.id, { kind: "move", actor: eagle, expect: { actorRev: actors[0].revision, geometryKey }, goal, mode });
    };
    const far: Vec3Mm = [-7600, 27_000, 5000];
    expect(await go(far, "fly")).toMatchObject({ reason: "out_of_range" });
    expect(await send(mill, mill.gm.id, { kind: "budget", actor: eagle, change: "dash" })).toMatchObject({ ok: true });
    expect((await look(mill, mill.gm.id)).actors[0].ability?.budgetsMm).toMatchObject({ walk: 6096, fly: 48768 });
    expect(await go([-7600, 0, 12_000], "walk")).toMatchObject({ reason: "out_of_range" });
    expect(await go(far, "fly")).toMatchObject({ ok: true });
  });

  it("стрибок міряє Сила з листа, а лежачи не стрибають і без крил не літають", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [-7600, 0, 5000] })).toMatchObject({ ok: true });
    const setStrength = (str: number) => prisma.pers.updateMany({ where: { userId: mill.player.id }, data: { str } });
    const setConditions = (conditions: string[]) => prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions } });
    const go = async (mode: WorldMoveMode) => send(mill, mill.player.id, { ...(await buildMove(mill, mill.player.id, [4000, -2300, 3000])), mode } as Draftless<WorldCommand>);

    await setStrength(8);
    expect((await look(mill, mill.player.id)).actors[0].ability).toMatchObject({ strength: 8, ownSpeeds: [], budgetsMm: { walk: 9144, climb: 9144, swim: 9144, jump: 9144, fly: 0 } });
    expect(await go("jump")).toMatchObject({ reason: "blocked" });
    await setStrength(18);
    await setConditions(["prone"]);
    expect(await go("jump")).toMatchObject({ reason: "blocked" });
    await setConditions([]);
    expect(await go("fly")).toMatchObject({ reason: "blocked" });
    expect(await go("jump")).toMatchObject({ ok: true });
  });

  it("літає той, хто має політ, і лише не лежачи", async () => {
    const mill = await createMill();
    const eagle = await addGoblin(mill, [-7600, 0, 5000]);
    const setEagle = (conditions: string[]) => prisma.gameMapCreature.update({ where: { id: eagle.creatureId }, data: { creatureKey: "eagle", conditions } });
    const fly = async () => {
      const { geometryKey, actors } = await look(mill, mill.gm.id);
      return send(mill, mill.gm.id, { kind: "move", actor: eagle, expect: { actorRev: actors[0].revision, geometryKey }, goal: [-9000, 3000, 7000], mode: "fly" });
    };
    await setEagle(["prone"]);
    expect(await fly()).toMatchObject({ reason: "blocked" });
    await setEagle([]);
    expect(await fly()).toMatchObject({ ok: true });
  });

  it("Силу й швидкості видно лише тому, хто фігуркою керує", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    await addGoblin(mill, GALLERY);
    const other = await createUser("other");
    await joinGameSessionByToken((await findGameSessionView(mill.sessionId, mill.gm.id))!.inviteToken!, other.id);
    await bindMemberPers(mill.sessionId, other.id, await createPers(other.id, "Борін"));
    expect(await send(mill, other.id, { kind: "enter" })).toMatchObject({ ok: true });
    const listKnown = async (userId: number) => (await look(mill, userId)).actors.filter((actor) => actor.ability).map((actor) => actor.key);
    expect(await listKnown(mill.gm.id)).toHaveLength(3);
    expect(await listKnown(mill.player.id)).toEqual([`hero:${mill.actor.memberId}`]);
    expect(await listKnown(other.id)).not.toContain(`hero:${mill.actor.memberId}`);
    expect(await listKnown(other.id)).toHaveLength(1);
  });
});

describe("двері й видимість", () => {
  it("гравець відчиняє двері лише поруч, замкнених не відчиняє, а стан бачать усі", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const door = { kind: "opening" as const, key: "mill-upper-south:bridge", state: "open" as const };
    expect(await send(mill, mill.player.id, door)).toMatchObject({ reason: "too_far" });
    expect(await send(mill, mill.gm.id, { ...door, state: "barred" })).toMatchObject({ ok: true });
    const { geometryKey } = await look(mill, mill.player.id);
    expect(await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY))).toMatchObject({ ok: true });
    expect(await send(mill, mill.player.id, door)).toMatchObject({ reason: "locked" });
    expect(await send(mill, mill.gm.id, { ...door, state: "closed" })).toMatchObject({ ok: true });
    expect(await send(mill, mill.player.id, door)).toMatchObject({ ok: true });
    expect((await look(mill, mill.gm.id)).runtime.openings).toEqual({ [door.key]: "open" });
    expect((await look(mill, mill.player.id, geometryKey)).document).toBeNull();
  });

  it("прихованої істоти, її руху й сигналу про чернетку гравцеві немає", async () => {
    const mill = await createMill();
    const goblin = await addGoblin(mill, GALLERY);
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: ["invisible"] } });
    expect((await look(mill, mill.gm.id)).actors).toHaveLength(1);
    expect((await look(mill, mill.player.id)).actors).toEqual([]);
    expect(await findWorldDraft(mill.sessionId, mill.player.id, mill.sceneId)).toBeNull();
  });
});

describe("чернетка й публікація", () => {
  it("гравці бачать зміну лише після публікації, а стару версію можна повернути", async () => {
    const mill = await createMill();
    const { gm, player, sessionId, sceneId } = mill;
    const before = await look(mill, player.id);
    const saved = await saveWorldDraft(sessionId, gm.id, sceneId, [edit(CHEST.id, null, CHEST)], null);
    expect(saved).toEqual({ ok: true, draftRevision: 2, settingsRevision: 1 });
    expect((await look(mill, player.id)).geometryKey).toBe(before.geometryKey);
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 1)).toMatchObject({ ok: false, reason: "stale" });
    expect(await publishWorldDraft(sessionId, player.id, sceneId, 2)).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 2)).toMatchObject({ ok: true, publishedRevision: 2 });
    const after = await look(mill, player.id);
    expect(after.geometryKey).not.toBe(before.geometryKey);
    expect(after.document!.nodes.some((node) => node.id === CHEST.id)).toBe(true);
    expect(await restoreWorldVersion(sessionId, gm.id, sceneId, 1, 2)).toEqual({ ok: true, draftRevision: 3, settingsRevision: 2 });
    expect((await findWorldDraft(sessionId, gm.id, sceneId))!.nodes.some((node) => node.doc.id === CHEST.id)).toBe(false);
  });

  it("різні вузли з двох вкладок зливаються, той самий — повертає конфлікт і нічого не пише", async () => {
    const { gm, sessionId, sceneId } = await createMill();
    const save = (...edits: ReturnType<typeof edit>[]) => saveWorldDraft(sessionId, gm.id, sceneId, edits, null);
    const lamp = { ...CHEST, id: "chest-two" };
    expect(await save(edit(CHEST.id, null, CHEST))).toMatchObject({ ok: true });
    expect(await save(edit(lamp.id, null, lamp))).toMatchObject({ ok: true });
    expect(await save(edit(CHEST.id, 2, { ...CHEST, yaw: 90 }))).toMatchObject({ ok: true, draftRevision: 4 });
    const conflict = await save(edit(CHEST.id, 2, { ...CHEST, yaw: 45 }), edit(lamp.id, 3, null));
    expect(conflict).toEqual({ ok: false, reason: "conflict", conflicts: [{ nodeId: CHEST.id, revision: 4, doc: { ...CHEST, yaw: 90 } }] });
    const draft = (await findWorldDraft(sessionId, gm.id, sceneId))!;
    expect(draft.draftRevision).toBe(4);
    expect(draft.nodes.some((node) => node.doc.id === lamp.id)).toBe(true);
  });

  it("герой без підлоги чи в новій стіні: публікація чекає дозволу, а з ним ставить його на вільне місце в тій самій транзакції", async () => {
    const mill = await createMill();
    const { gm, sessionId, sceneId } = mill;
    await send(mill, mill.player.id, { kind: "enter" });
    await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY));
    expect(await saveWorldDraft(sessionId, gm.id, sceneId, [edit("mill-gallery", 1, null)], null)).toMatchObject({ ok: true });
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 2)).toMatchObject({ ok: false, reason: "problems", problems: expect.arrayContaining([{ level: "error", text: "Фігури на заваді: Арвен" }]) });
    const stuck = await look(mill, gm.id);
    expect(stuck.document!.nodes.some((node) => node.id === "mill-gallery")).toBe(true);
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 2, true)).toMatchObject({ ok: true, publishedRevision: 2 });
    const settled = await look(mill, gm.id);
    expect(settled.actors[0].at).not.toEqual(stuck.actors[0].at);
    expect(settled.actors[0].revision).toBe(stuck.actors[0].revision + 1);
    const wall = { id: "trap", kind: "wall" as const, at: settled.actors[0].at, yaw: 0, size: [1200, 3000, 400] as [number, number, number], material: "fieldstone" as const, openings: [] };
    expect(await saveWorldDraft(sessionId, gm.id, sceneId, [edit(wall.id, null, wall)], null)).toMatchObject({ ok: true });
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 3)).toMatchObject({ ok: false, reason: "problems" });
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 3, true)).toMatchObject({ ok: true, publishedRevision: 3 });
    /// Повтор після загубленої відповіді дозволу вдруге не просить.
    expect(await publishWorldDraft(sessionId, gm.id, sceneId, 3)).toMatchObject({ ok: true, publishedRevision: 3 });
    expect(await restoreWorldVersion(sessionId, gm.id, sceneId, 1, 1)).toEqual({ ok: false, reason: "conflict", conflicts: [] });
  });
});

describe("кімната", () => {
  it("світ видно в кімнаті, картинкою його не замінити, а копія має власний світ з істотами", async () => {
    const mill = await createMill();
    await addGoblin(mill, GALLERY);
    expect((await findGameSessionView(mill.sessionId, mill.player.id))!).toMatchObject({ world: { isOpen: true, hasFullEffects: true }, canBuildWorlds: false, mapImageUrl: null });
    expect(await replaceGameSceneMap(mill.sessionId, mill.gm.id, mill.sceneId, { kind: "library", slug: "немає" })).toMatchObject({ ok: false });
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const worlds = await prisma.gameWorld.findMany({ orderBy: { id: "asc" }, include: { actors: true, versions: true, nodes: { orderBy: { nodeId: "asc" } } } });
    expect(worlds).toHaveLength(2);
    const dropIds = (world: (typeof worlds)[number]) => ({ ...world, id: 0, sceneId: 0, createdAt: 0, nodes: world.nodes.map((node) => ({ ...node, worldId: 0 })), versions: world.versions.map((version) => ({ ...version, worldId: 0 })), actors: world.actors.map((actor) => ({ ...actor, id: 0, worldId: 0, creatureId: 0, updatedAt: 0 })) });
    expect(dropIds(worlds[1])).toEqual(dropIds(worlds[0]));
    expect(worlds[0].actors).toHaveLength(1);
    expect(worlds[1].actors[0].creatureId).not.toBe(worlds[0].actors[0].creatureId);
  });

  it("без доступу світ не створити", async () => {
    vi.stubEnv("WORLD_3D_ACCESS", "0");
    const gm = await createUser("gm");
    const created = await createGameSession(gm.id, "Урвище");
    if (!created.ok) throw new Error(created.error);
    expect(await createGameScene(created.value.id, gm.id, "Млин", { kind: "world", template: "mill" })).toEqual({ ok: false, error: "no_worlds" });
  });
});
