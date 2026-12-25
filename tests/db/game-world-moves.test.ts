import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import type { WorldSettings } from "@/rules/world3d/nodes";
import type { WorldActorRef, WorldCommand } from "@/rules/world3d/protocol";
import { MILL_GALLERY_MM } from "@/rules/world3d/templates/mill";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import { startCombat } from "@/server/db/game-combat";
import { runWorldCommand } from "@/server/db/game-world-commands";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, buildMove, createMill, GALLERY, look, resetWorlds, send, type Draftless, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterEach(() => void vi.restoreAllMocks());
afterAll(disconnectDatabase);

const CELLAR: Vec3Mm = [-4000, -3000, -8000];
const YARD: Vec3Mm = [-17_000, 0, 5400];
const heroKey = (mill: Mill) => `hero:${mill.actor.memberId}`;

async function openMill() {
  const mill = await createMill();
  expect(await send(mill, mill.player.id, { kind: "enter" })).toMatchObject({ ok: true });
  return mill;
}

async function findActorView(mill: Mill, key = heroKey(mill)) {
  return (await look(mill, mill.gm.id)).actors.find((actor) => actor.key === key)!;
}

async function openFight(mill: Mill, isHeroTurn: boolean) {
  expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
  const combatants = await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } });
  const current = combatants.find((row) => (row.persId !== null) === isHeroTurn)!;
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: current.id } });
}

async function learnMistyStep(mill: Mill) {
  const [{ spellId }, { persId }] = await Promise.all([
    prisma.spell.findFirstOrThrow({ where: { engName: "Misty Step", ruleset: "RULES_2014" } }),
    prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } }),
  ]);
  await prisma.persSpell.create({ data: { persId: persId!, spellId, learnedAtLevel: 3 } });
}

async function changeSettings(mill: Mill, change: Partial<WorldSettings>) {
  const { document } = await look(mill, mill.gm.id);
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, ...change });
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

const listReceipts = (mill: Mill) => prisma.gameWorldReceipt.count({ where: { world: { sceneId: mill.sceneId } } });

async function expectRepeatChangesNothing(mill: Mill, userId: number, command: Draftless<WorldCommand>, key: string) {
  const commandId = randomUUID();
  const first = await send(mill, userId, command, commandId);
  expect(first).toMatchObject({ ok: true });
  const [{ at, revision }, receipts] = [await findActorView(mill, key), await listReceipts(mill)];
  expect(await send(mill, userId, command, commandId)).toEqual(first);
  expect(await findActorView(mill, key)).toMatchObject({ at, revision });
  expect(await listReceipts(mill)).toBe(receipts);
  return first;
}

describe("шлях через проміжні точки", () => {
  it("іде саме через них і платить за весь гак", async () => {
    const mill = await openMill();
    const { at } = await findActorView(mill);
    const goal: Vec3Mm = [at[0] + 3000, at[1], at[2]];
    const via: Vec3Mm = [at[0] + 1500, at[1], at[2] + 3000];
    const move = { ...(await buildMove(mill, mill.player.id, goal)), via: [via] } as Draftless<WorldCommand>;
    const reply = await expectRepeatChangesNothing(mill, mill.player.id, move, heroKey(mill));
    if (!reply.ok) throw new Error(reply.message);
    expect(Math.min(...reply.move!.points.map((point) => findDistanceMm(point, via)))).toBeLessThan(400);
    expect(reply.move!.costMm).toBeGreaterThan(5500);
  });

  it("у бою гак не дешевший за дозволений рух, а чужий хід не дає жодного кроку", async () => {
    const mill = await openMill();
    await addGoblin(mill, GALLERY);
    await openFight(mill, true);
    const { at } = await findActorView(mill);
    const near: Vec3Mm = [at[0] + 1000, at[1], at[2]];
    const zigzag = [[at[0] + 3500, at[1], at[2]], at, [at[0] + 3500, at[1], at[2]]] as Vec3Mm[];
    const long = { ...(await buildMove(mill, mill.player.id, near)), via: zigzag } as Draftless<WorldCommand>;
    expect(await send(mill, mill.player.id, long)).toMatchObject({ ok: false, reason: "out_of_range" });
    await openTurnOfGoblin(mill);
    expect(await send(mill, mill.player.id, { ...(await buildMove(mill, mill.player.id, near)), via: [near] } as Draftless<WorldCommand>)).toMatchObject({ reason: "out_of_turn" });
  });
});

async function openTurnOfGoblin(mill: Mill) {
  const { id } = await prisma.gameCombatant.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, persId: null } });
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: id } });
}

describe("перенесення заклинанням", () => {
  const jump = (actor: WorldActorRef, goal: Vec3Mm, spell = "misty-step") => ({ kind: "teleport" as const, actor, goal: [...goal] as [number, number, number], spell });

  it("переносить свого героя, не чіпаючи руху ходу, і повтор не переносить удруге", async () => {
    const mill = await openMill();
    await learnMistyStep(mill);
    await addGoblin(mill, GALLERY);
    await openFight(mill, true);
    const { at } = await findActorView(mill);
    const goal: Vec3Mm = [at[0] + 5000, at[1], at[2]];
    await expectRepeatChangesNothing(mill, mill.player.id, jump(mill.actor, goal), heroKey(mill));
    const hero = await findActorView(mill);
    expect(findDistanceMm(hero.at, goal)).toBeLessThan(700);
    expect(hero.move).toBeNull();
    expect((await look(mill, mill.player.id)).turn).toMatchObject({ key: heroKey(mill), spentMm: 0 });
  });

  it("відмовляє: немає заклинання, не те заклинання, задалеко, чужий герой, чужий хід", async () => {
    const mill = await openMill();
    const { at } = await findActorView(mill);
    const near: Vec3Mm = [at[0] + 3000, at[1], at[2]];
    expect(await send(mill, mill.player.id, jump(mill.actor, near))).toMatchObject({ reason: "forbidden", message: "У героя немає цього заклинання" });
    await learnMistyStep(mill);
    for (const spell of ["fireball", "no-such-spell"]) expect(await send(mill, mill.player.id, jump(mill.actor, near, spell))).toMatchObject({ reason: "invalid" });
    expect(await send(mill, mill.player.id, jump(mill.actor, [at[0] + 1500, at[1], at[2] + 11_000]))).toMatchObject({ reason: "out_of_range" });
    expect(await send(mill, mill.player.id, jump(mill.actor, [-8000, 0, -500]))).toMatchObject({ message: "Цього місця не видно" });
    const goblin = await addGoblin(mill, GALLERY);
    expect(await send(mill, mill.player.id, jump(goblin, GALLERY))).toMatchObject({ reason: "forbidden" });
    await openFight(mill, false);
    expect(await send(mill, mill.player.id, jump(mill.actor, near))).toMatchObject({ reason: "out_of_turn" });
    expect(await findActorView(mill)).toMatchObject({ at });
  });

  it("недієздатний не переноситься ні сам, ні рукою майстра, а схоплений — переноситься", async () => {
    const mill = await openMill();
    await learnMistyStep(mill);
    const { at } = await findActorView(mill);
    const near: Vec3Mm = [at[0] + 5000, at[1], at[2]];
    const setConditions = (conditions: string[]) => prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions } });
    for (const condition of ["incapacitated", "stunned"]) {
      await setConditions([condition]);
      for (const { id } of [mill.player, mill.gm]) expect(await send(mill, id, jump(mill.actor, near))).toMatchObject({ reason: "blocked", message: expect.stringContaining("не може діяти") });
    }
    expect(await findActorView(mill)).toMatchObject({ at });
    await setConditions(["grappled"]);
    expect(await send(mill, mill.player.id, jump(mill.actor, near))).toMatchObject({ ok: true });
  });

  it("місце, якого не видно, — відмова, що не виказує, чи там хтось є", async () => {
    const mill = await openMill();
    await learnMistyStep(mill);
    await changeSettings(mill, { sight: "heroes" });
    const above: Vec3Mm = [CELLAR[0], 0, CELLAR[2]];
    expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: above })).toMatchObject({ ok: true });
    const empty = await send(mill, mill.player.id, jump(mill.actor, CELLAR));
    expect(empty).toMatchObject({ ok: false, message: "Цього місця не видно" });
    await addGoblin(mill, CELLAR);
    expect(await send(mill, mill.player.id, jump(mill.actor, CELLAR))).toEqual(empty);
  });
});

describe("поштовх", () => {
  const push = (actor: WorldActorRef, from: Vec3Mm, feet: number) => ({ kind: "push" as const, actor, from: [...from] as [number, number, number], feet });

  it("штовхає лише майстер; повтор не штовхає вдруге", async () => {
    const mill = await openMill();
    const { at } = await findActorView(mill);
    const command = push(mill.actor, [at[0] - 1500, at[1], at[2]], 10);
    expect(await send(mill, mill.player.id, command)).toMatchObject({ reason: "forbidden" });
    const reply = await expectRepeatChangesNothing(mill, mill.gm.id, command, heroKey(mill));
    expect(reply).toMatchObject({ push: { stoppedBy: null, fallMm: 0, dice: 0 } });
    const pushed = await findActorView(mill);
    expect(pushed.at[0] - at[0]).toBeGreaterThan(2900);
    expect(pushed.facing).toBe((await findActorView(mill)).facing);
    expect(await send(mill, mill.gm.id, push(mill.actor, pushed.at as Vec3Mm, 10))).toMatchObject({ reason: "invalid" });
  });

  it("діє й у чужий хід, а рух того, кого штовхнули, не витрачає", async () => {
    const mill = await openMill();
    await addGoblin(mill, GALLERY);
    await openFight(mill, true);
    const { at } = await findActorView(mill);
    expect(await send(mill, mill.gm.id, push(mill.actor, [at[0] - 1500, at[1], at[2]], 5))).toMatchObject({ ok: true });
    expect((await look(mill, mill.gm.id)).turn).toMatchObject({ key: heroKey(mill), spentMm: 0 });
  });

  it("невидимого штовхають так, що гравець про це не дізнається", async () => {
    const mill = await openMill();
    const goblin = await addGoblin(mill, YARD);
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: ["invisible"] } });
    expect(await send(mill, mill.gm.id, push(goblin, [YARD[0] - 1500, YARD[1], YARD[2]], 5))).toMatchObject({ ok: true });
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: [] } });
    const seen = (await look(mill, mill.player.id)).actors.find(({ key }) => key === `creature:${goblin.creatureId}`)!;
    expect(seen.move).toBeNull();
  });
});

describe("рух загоном", () => {
  const gather = (actors: WorldActorRef[], goal: Vec3Mm) => ({ kind: "gather" as const, actors, goal: [...goal] as [number, number, number] });

  it("майстер збирає всіх: кожен на своєму місці, рушають по черзі, повтор нічого не міняє", async () => {
    const mill = await openMill();
    const goblin = await addGoblin(mill, [-22_000, 0, 5400]);
    const key = `creature:${goblin.creatureId}`;
    await expectRepeatChangesNothing(mill, mill.gm.id, gather([mill.actor, goblin], YARD), key);
    const { actors } = await look(mill, mill.gm.id);
    const [hero, other] = [heroKey(mill), key].map((one) => actors.find((actor) => actor.key === one)!);
    expect(findDistanceMm(hero.at, other.at)).toBeGreaterThan(700);
    for (const { at } of [hero, other]) expect(findDistanceMm(at, YARD)).toBeLessThan(4000);
    expect(Math.abs(hero.move!.ageMs - other.move!.ageMs)).toBeGreaterThan(200);
  });

  it("гравець не веде чужих, у бою загін не ходить, зниклий учасник — відмова", async () => {
    const mill = await openMill();
    const goblin = await addGoblin(mill, GALLERY);
    const { at } = await findActorView(mill);
    expect(await send(mill, mill.player.id, gather([mill.actor, goblin], YARD))).toMatchObject({ reason: "forbidden" });
    expect(await send(mill, mill.gm.id, gather([mill.actor, { kind: "creature", creatureId: goblin.creatureId + 999 }], YARD))).toMatchObject({ reason: "gone" });
    await openFight(mill, true);
    expect(await send(mill, mill.player.id, gather([mill.actor], YARD))).toMatchObject({ reason: "out_of_turn", message: "Загін ходить разом лише поза боєм" });
    expect(await findActorView(mill)).toMatchObject({ at });
  });

  it("хтось не доходить — не рушає ніхто, і відмова називає його", async () => {
    const mill = await openMill();
    await prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions: ["paralyzed"] } });
    const { at } = await findActorView(mill);
    const reply = await send(mill, mill.player.id, gather([mill.actor], YARD));
    expect(reply).toMatchObject({ ok: false, message: expect.stringContaining("Арвен") });
    expect(await findActorView(mill)).toMatchObject({ at });
  });
});

describe("черга за столом", () => {
  it("стіл зайнятий довше за терпіння транзакції — рух повторюється сам і записується один раз", async () => {
    const mill = await openMill();
    const { id } = await prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId }, select: { id: true } });
    const command = { v: 1, commandId: randomUUID(), ...(await buildMove(mill, mill.player.id, GALLERY)) } as WorldCommand;
    const run = () => runWorldCommand(mill.sessionId, mill.player.id, mill.sceneId, command);
    const real = prisma.$transaction.bind(prisma) as (work: unknown, options?: object) => Promise<unknown>;
    const release = Promise.withResolvers<void>();
    const locked = Promise.withResolvers<void>();
    const holding = real(async (tx: typeof prisma) => {
      await tx.$queryRaw`SELECT 1 FROM game_world WHERE world_id = ${id} FOR UPDATE`;
      locked.resolve();
      await release.promise;
    }, { timeout: 30_000 });
    await locked.promise;
    const spy = vi.spyOn(prisma, "$transaction").mockImplementation(((work: unknown) => real(work)) as never).mockImplementationOnce(((work: unknown) => {
      setTimeout(release.resolve, 1200);
      return real(work, { timeout: 400 });
    }) as never);
    const reply = await run();
    expect(reply).toMatchObject({ ok: true });
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
    await holding;
    expect(await run()).toEqual(reply);
    expect((await findActorView(mill)).revision).toBe(2);
  });

  it("рух тримає стіл щонайбільше шістьма запитами, останній — сигнал столу", async () => {
    const mill = await openMill();
    const move = await buildMove(mill, mill.player.id, GALLERY);
    const texts: string[] = [];
    const query = Client.prototype.query;
    const spy = vi.spyOn(Client.prototype, "query").mockImplementation(function (this: Client, ...args: unknown[]) {
      texts.push(typeof args[0] === "string" ? args[0] : (args[0] as { text: string }).text);
      return Reflect.apply(query, this, args);
    } as never);
    expect(await send(mill, mill.player.id, move)).toMatchObject({ ok: true });
    spy.mockRestore();
    const held = texts.slice(texts.indexOf("BEGIN") + 1, texts.indexOf("COMMIT"));
    expect(held.length).toBeGreaterThan(0);
    expect(held.length).toBeLessThanOrEqual(6);
    expect(held.at(-1)).toContain("pg_notify");
  });

  it("невидимий ворог на галереї не заважає гравцеві дізнатися лише «зайнято»", async () => {
    const mill = await openMill();
    const goblin = await addGoblin(mill, [GALLERY[0], MILL_GALLERY_MM, GALLERY[2]]);
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: ["invisible"] } });
    const reply = await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY));
    expect(JSON.stringify(reply)).not.toContain("Крук");
  });
});

it("герой став ведмедем у тісному кутку: сам не вийде, а майстер переставляє туди, де тіло вміщається", async () => {
  const mill = await openMill();
  const nook: Vec3Mm = [-10_638, 0, 847];
  const yard: Vec3Mm = [-8000, 0, 5000];
  const place = (goal: Vec3Mm) => send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal });
  const walk = async (goal: Vec3Mm) => send(mill, mill.player.id, await buildMove(mill, mill.player.id, goal));
  expect(await place(nook)).toMatchObject({ ok: true });
  const { at, revision } = await findActorView(mill);
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  await prisma.persWildshape.create({ data: { persId: persId!, creatureKey: "brown-bear", isActive: true } });
  expect(await findActorView(mill)).toMatchObject({ size: "LARGE", at, revision });
  expect(await walk(yard)).toMatchObject({ ok: false, reason: "blocked" });
  expect(await place([-10_480, 0, 1383])).toMatchObject({ ok: false, reason: "invalid" });
  expect(await findActorView(mill)).toMatchObject({ at, revision });
  expect(await place(yard)).toMatchObject({ ok: true });
  expect(await walk([-9500, 0, 4500])).toMatchObject({ ok: true });
});
