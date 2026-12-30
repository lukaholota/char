import { randomUUID } from "node:crypto";
import { expect, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { ActorCrew, CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { planMove } from "@/components/games/world3d/session/world-planner";
import { listClosedDoors, openDoors } from "@/rules/world3d/movement/doors";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { MILL_GALLERY_MM } from "@/rules/world3d/templates/mill";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { addMapCreatures } from "@/server/db/game-map-creatures";
import { createGameScene } from "@/server/db/game-scenes";
import { isListening, subscribeToGameSession, type GameSessionWake } from "@/server/db/game-session-signals";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { runWorldCommand } from "@/server/db/game-world-commands";
import { findWorldSnapshot } from "@/server/db/game-world-snapshot";
import { findWorldViewer, signalGameWorld } from "@/server/db/game-worlds";
import { resetUserData } from "../user-data";

export const GALLERY: Vec3Mm = [-5900, MILL_GALLERY_MM, -500];
export const CHEST: WorldNode = { id: "chest-new", kind: "prop", at: [-17_000, 0, 5400], yaw: 0, model: "chest", scale: 1 };
export const edit = (nodeId: string, baseRevision: number | null, doc: WorldNode | null) => ({ nodeId, baseRevision, doc });

/// Сервер памʼятає світи за id і версією, а очищення бази роздає ті самі id знову.
let firstWorldId = 1;
export async function resetWorlds() {
  await resetUserData();
  firstWorldId += 1000;
  await prisma.$executeRaw`SELECT setval(pg_get_serial_sequence('game_world', 'world_id'), ${firstWorldId})`;
}

export const createUser = (label: string) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@world.test`, name: `${label} Тестовий` } });

export async function createPers(userId: number, name: string) {
  const [cls, race, background] = await Promise.all([
    prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } }),
    prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } }),
    prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } }),
  ]);
  const pers = await prisma.pers.create({
    data: { userId, name, ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 10, maxHp: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  });
  return pers.persId;
}

export async function createMill() {
  const [gm, player] = await Promise.all([createUser("gm"), createUser("player")]);
  const created = await createGameSession(gm.id, "Урвище");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  await bindMemberPers(sessionId, player.id, await createPers(player.id, "Арвен"));
  const scene = await createGameScene(sessionId, gm.id, "Млин", { kind: "world", template: "mill" });
  if (!scene.ok) throw new Error(scene.error);
  const sceneId = scene.value.id;
  const hero = (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId: player.id } })).id;
  return { gm, player, sessionId, sceneId, actor: { kind: "hero" as const, memberId: hero } };
}
export type Mill = Awaited<ReturnType<typeof createMill>>;

/// Власний герой майстра поруч із героями гравців.
export async function addMasterHero({ sessionId, gm }: Mill, name: string) {
  const hero = await prisma.gameSessionMember.create({ data: { gameSessionId: sessionId, userId: gm.id, role: "GM", heroSlot: 1, persId: await createPers(gm.id, name) } });
  return { memberId: hero.id, persId: hero.persId!, key: `hero:${hero.id}`, actor: { kind: "hero" as const, memberId: hero.id } };
}
export type Draftless<T> = T extends unknown ? Omit<T, "v" | "commandId"> : never;

export const send = (mill: Mill, userId: number, command: Draftless<WorldCommand>, commandId: string = randomUUID()) =>
  runWorldCommand(mill.sessionId, userId, mill.sceneId, { v: 1, commandId, ...command } as WorldCommand);

/// Справжній LISTEN: чує лише те, що база справді розіслала після запису.
export async function hearRoom(sessionId: number) {
  const heard: GameSessionWake[] = [];
  const stop = subscribeToGameSession(sessionId, (wake) => heard.push(wake));
  await vi.waitFor(() => expect(isListening()).toBe(true), 10_000);
  /// Черга в бази одна: коли дійшов свій сигнал, усе надіслане раніше вже тут.
  await signalGameWorld(sessionId, 0);
  await vi.waitFor(() => expect(heard).toContainEqual({ worldSceneId: 0, isGmOnly: false, ownerUserIds: [] }), 5000);
  heard.length = 0;
  const expectHeard = async (wakes: readonly object[]) => {
    await vi.waitFor(() => expect(heard).toEqual(wakes), 5000);
    /// Зайвий сигнал прийшов би слідом.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(heard).toEqual(wakes);
    stop();
  };
  return { expectHeard };
}

export async function look(mill: Mill, userId: number, knownKey: string | null = null) {
  const viewer = await findWorldViewer(mill.sessionId, userId, mill.sceneId);
  return (await findWorldSnapshot(mill.sessionId, mill.sceneId, viewer!, knownKey))!;
}

export async function buildMove(mill: Mill, userId: number, goal: Vec3Mm): Promise<Draftless<WorldCommand>> {
  const { geometryKey, actors } = await look(mill, userId);
  return { kind: "move", actor: mill.actor, expect: { actorRev: actors.find((actor) => actor.key === `hero:${mill.actor.memberId}`)!.revision, geometryKey }, goal: [...goal], mode: "walk" };
}

export async function addGoblin(mill: Mill, at: Vec3Mm) {
  expect(await addMapCreatures(mill.sessionId, mill.gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName: "Крук" })).toMatchObject({ ok: true });
  const { id } = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSceneId: mill.sceneId }, orderBy: { id: "desc" } });
  const actor = { kind: "creature" as const, creatureId: id };
  expect(await send(mill, mill.gm.id, { kind: "place", actor, goal: [...at] })).toMatchObject({ ok: true });
  return actor;
}

/// Те, що порахував би екран цього глядача: його знімок і клієнтський планувальник.
export async function planOnClient(mill: Mill, userId: number, goal: Vec3Mm, via: readonly Vec3Mm[] = [], actorKey = `hero:${mill.actor.memberId}`) {
  const { document, runtime, actors, turn, zones } = await look(mill, userId);
  const list = actors.map((view) => ({ key: view.key, view, person: { conditions: [] as string[] } }) as unknown as CrewActor);
  /// Як `walkSpace` на екрані: незамкнені двері відчиняються дорогою.
  const space = buildWorldSpace(document!.nodes, openDoors(runtime, listClosedDoors(document!.nodes, runtime)));
  const shown = planMove(space, { list: () => list } as unknown as ActorCrew, list.find(({ key }) => key === actorKey)!, goal, turn, { via, zones });
  if (!shown.ok) throw new Error(shown.message);
  return shown.move;
}
