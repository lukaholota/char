import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
/// Гонки тут — як між двома процесами сервера: черга лише в памʼяті одного, тож захищати мусить база.
vi.mock("@/server/db/game-world-queue", () => ({ createQueue: () => (_sceneId: number, run: () => unknown) => run() }));

import { buildStairs } from "@/rules/world3d/edit/stairs";
import type { WorldNode, WorldRuntime } from "@/rules/world3d/nodes";
import type { WorldActorRef, WorldCommand, WorldReply } from "@/rules/world3d/protocol";
import { buildSpiral } from "@/rules/world3d/spiral";
import { findDragMm, findMoveDurationMs } from "@/rules/world3d/turn";
import { findDistanceMm, placeLocal, toFeet, type Vec3Mm } from "@/rules/world3d/units";
import { startCombat } from "@/server/db/game-combat";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { addGoblin, buildMove, createMill, edit, hearRoom, look, planOnClient, resetWorlds, send, type Draftless, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterEach(() => void vi.restoreAllMocks());
afterAll(disconnectDatabase);

const YARD: Vec3Mm = [-17_000, 0, 5400];
const SLAB = "secret-lift-over-cellar";
const LAMP = "secret-lamp";
const CUT_SHORT = "Далі не пройти";
type Goal = [number, number, number];

const heroKey = (mill: Mill) => `hero:${mill.actor.memberId}`;
const findHero = async (mill: Mill, userId = mill.player.id) => (await look(mill, userId)).actors.find(({ key }) => key === heroKey(mill))!;
const hide = ({ creatureId }: { creatureId: number }) => prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
const walk = async (mill: Mill, goal: Vec3Mm) => send(mill, mill.player.id, await buildMove(mill, mill.player.id, goal));

async function openMill() {
  const mill = await createMill();
  expect(await send(mill, mill.player.id, { kind: "enter" })).toMatchObject({ ok: true });
  return mill;
}

async function addHiddenGoblin(mill: Mill, at: Vec3Mm) {
  const goblin = await addGoblin(mill, at);
  await hide(goblin);
  return goblin;
}

async function publish(mill: Mill, nodes: WorldNode[]) {
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, nodes.map((node) => edit(node.id, null, node)), null);
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

const buildSecretSlab = (at: Vec3Mm): WorldNode => ({ id: SLAB, kind: "slab", at: [at[0], at[1] + 300, at[2]], yaw: 0, size: [2000, 300, 2000], material: "planks", holes: [], isSecret: true });

async function openFight(mill: Mill, isHeroTurn: boolean) {
  expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
  await setTurn(mill, isHeroTurn);
}

async function setTurn(mill: Mill, isHeroTurn: boolean) {
  const current = (await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } })).find((row) => (row.persId !== null) === isHeroTurn)!;
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: current.id } });
}

const readWorld = (mill: Mill) => prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId } });

function expectMoved(reply: WorldReply) {
  if (!reply.ok || !reply.move) throw new Error(JSON.stringify(reply));
  return { ...reply.move, end: reply.move.points.at(-1)!, message: reply.message };
}

const measure = (points: readonly Vec3Mm[]) => points.slice(1).reduce((sum, point, index) => sum + findDistanceMm(points[index], point), 0);

describe("прихований учасник для гравця не існує", () => {
  it("кожна команда відповідає про нього так само, як про вигаданого", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const goblin = await addHiddenGoblin(mill, [at[0] + 3000, at[1], at[2]]);
    const { geometryKey } = await look(mill, mill.player.id);
    const goal: Goal = [at[0], at[1], at[2]];
    const commands: Record<string, (actor: WorldActorRef) => Draftless<WorldCommand>> = {
      move: (actor) => ({ kind: "move", actor, expect: { actorRev: 0, geometryKey }, goal, mode: "walk" }),
      teleport: (actor) => ({ kind: "teleport", actor, goal, spell: "misty-step" }),
      stand: (actor) => ({ kind: "budget", actor, change: "stand" }),
      dash: (actor) => ({ kind: "budget", actor, change: "dash" }),
      gather: (actor) => ({ kind: "gather", actors: [mill.actor, actor], goal }),
      place: (actor) => ({ kind: "place", actor, goal }),
      remove: (actor) => ({ kind: "remove", actor }),
      push: (actor) => ({ kind: "push", actor, from: goal, feet: 5 }),
    };
    for (const [name, build] of Object.entries(commands)) {
      const [hidden, missing] = [await send(mill, mill.player.id, build(goblin)), await send(mill, mill.player.id, build({ kind: "creature", creatureId: goblin.creatureId + 999 }))];
      expect(hidden, name).toEqual(missing);
      expect(hidden.ok, name).toBe(false);
    }
    expect(await send(mill, mill.player.id, commands.move(goblin))).toMatchObject({ reason: "gone" });
  });

  it("хід на його місце спиняється перед ним, і заплачено лише за пройдене", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const spot: Vec3Mm = [at[0] + 3000, at[1], at[2]];
    await addHiddenGoblin(mill, spot);
    await openFight(mill, true);
    const reply = await walk(mill, spot);
    const { end, points, costMm, message } = expectMoved(reply);
    expect(message).toBe(CUT_SHORT);
    expect(findDistanceMm(end, spot)).toBeGreaterThan(700);
    expect(findDistanceMm(end, spot)).toBeLessThan(2000);
    expect(costMm).toBeLessThan(2500);
    expect(Math.abs(costMm - measure(points))).toBeLessThan(60);
    const { turn } = await look(mill, mill.player.id);
    expect((await findHero(mill)).at).toEqual(end);
    expect(turn!.spentMm).toBe(costMm);
    expect(Object.keys(reply).sort()).toEqual(["commandId", "message", "move", "ok"]);
  });

  it("на шляху він не міняє нічого, а впритул до героя — та сама фраза без подробиць", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    await addHiddenGoblin(mill, [at[0] + 2000, at[1], at[2]]);
    const { costMm, end, message } = expectMoved(await walk(mill, [at[0] + 4000, at[1], at[2]]));
    expect([Math.round(costMm / 10), end[0], message]).toEqual([400, at[0] + 4000, undefined]);

    const { creatureId } = await addHiddenGoblin(mill, [end[0] + 1000, end[1], end[2]]);
    await prisma.gameWorldActor.updateMany({ where: { creatureId }, data: { xMm: end[0] + 650 } });
    const findPlace = async () => {
      const { at, revision, turnSpentMm } = await prisma.gameWorldActor.findFirstOrThrow({ where: { memberId: mill.actor.memberId } }).then(({ xMm, yMm, zMm, ...row }) => ({ at: [xMm, yMm, zMm], ...row }));
      return { at, revision, turnSpentMm };
    };
    const before = await findPlace();
    expect(await walk(mill, [end[0] + 200, end[1], end[2]])).toMatchObject({ ok: false, reason: "blocked", message: CUT_SHORT });
    expect(await findPlace()).toEqual(before);
  });
});

describe("прихована річ для гравця не існує", () => {
  it("таємна плита не міняє шляху, а ні відповідь, ні її повтор, ні база її не називають", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const spot: Vec3Mm = [at[0] + 3000, at[1], at[2]];
    await publish(mill, [buildSecretSlab(spot)]);
    const [move, commandId] = [await buildMove(mill, mill.player.id, spot), randomUUID()];
    const reply = await send(mill, mill.player.id, move, commandId);
    const { points, costMm, supportId } = expectMoved(reply);
    expect(points).toHaveLength(2);
    expect(costMm).toBeLessThan(3010);
    expect(supportId).toMatch(/^ground/u);
    const repeated = await send(mill, mill.player.id, move, commandId);
    expect(repeated).toEqual(reply);
    const receipts = await prisma.gameWorldReceipt.findMany({ where: { commandId } });
    for (const seen of [reply, repeated, receipts, await look(mill, mill.player.id)]) expect(JSON.stringify(seen)).not.toContain(SLAB);
  });

  it("таємний гвинт не видає себе часом ходи: гравець іде крізь нього, як рівним", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const stairs = buildStairs({ at: [0, 0, 0], yaw: 0, width: 1200, rise: 3000, turn: "spiralLeft", material: "timber", hasRail: false }, "secret-spiral");
    const { steps, lane } = buildSpiral(stairs);
    const [dx, , dz] = placeLocal([0, 0, 0], steps[0].yaw, [0, 0, lane]);
    const goal: Vec3Mm = [at[0] + 3000, at[1], at[2]];
    const { path: { points: [from, to] }, mode } = await planOnClient(mill, mill.player.id, goal);
    stairs.at = [Math.round((from[0] + to[0]) / 2 - dx), at[1], Math.round((from[2] + to[2]) / 2 - dz)];
    await publish(mill, [{ ...stairs, isSecret: true }]);
    const { points, durationMs } = expectMoved(await walk(mill, goal));
    expect(findDragMm({ points, mode }, [stairs])).toBeGreaterThan(0);
    expect(durationMs).toBe(findMoveDurationMs(measure(points), mode));
    expect((await findHero(mill)).move).toMatchObject({ durationMs });
  });

  it("світло й двері від гравця не стирають прихованого стану майстра", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const shown: WorldNode = { id: "yard-lamp", kind: "light", at: [at[0] + 800, 1500, at[2]], yaw: 0, style: "lantern", color: 0xffffff, power: 40, reach: 8000 };
    await publish(mill, [{ ...shown, id: LAMP, isSecret: true } as WorldNode, shown]);
    for (const command of [{ kind: "light", nodeId: LAMP, state: "off" }, { kind: "opening", key: "mill-upper-south:bridge", state: "barred" }] as const) expect(await send(mill, mill.gm.id, command)).toMatchObject({ ok: true });
    expect(await send(mill, mill.player.id, { kind: "light", nodeId: LAMP, state: "on" })).toMatchObject({ reason: "gone" });
    expect(await send(mill, mill.player.id, { kind: "light", nodeId: "yard-lamp", state: "off" })).toMatchObject({ ok: true });
    const runtime = (await readWorld(mill)).runtime as WorldRuntime;
    expect(runtime.lights).toMatchObject({ [LAMP]: "off", "yard-lamp": "off" });
    expect(runtime.openings).toMatchObject({ "mill-upper-south:bridge": "barred" });
    const view = await look(mill, mill.player.id);
    expect(JSON.stringify(view)).not.toContain(LAMP);
    expect(view.runtime.openings["mill-upper-south:bridge"]).toBe("closed");
  });
});

describe("клієнт і сервер рахують той самий шлях", () => {
  it.each([["рівне подвірʼя", [3000, 0, 0], []], ["гак через точку", [3000, 0, 0], [[1500, 0, 2500]]], ["далі повз прихованих", [5000, 0, 0], []]] as const)("%s", async (_, step, turns) => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const shift = (by: readonly [number, number, number]): Vec3Mm => [at[0] + by[0], at[1] + by[1], at[2] + by[2]];
    await publish(mill, [buildSecretSlab(shift([3000, 0, 0]))]);
    await addHiddenGoblin(mill, shift([1500, 0, 900]));
    await openFight(mill, true);
    const { mode, goal: end, path, via } = await planOnClient(mill, mill.player.id, shift(step), turns.map(shift));
    const { points, costMm, message } = expectMoved(await send(mill, mill.player.id, { ...(await buildMove(mill, mill.player.id, end)), via: via.map((point) => [...point]), mode } as Draftless<WorldCommand>));
    expect(message).toBeUndefined();
    expect({ points, costMm }).toEqual({ points: path.points, costMm: path.costMm });
    expect((await findHero(mill)).at).toEqual(path.points.at(-1));
  });
});

describe("межі ходу гравця", () => {
  const dash = (mill: Mill, userId: number) => send(mill, userId, { kind: "budget", actor: mill.actor, change: "dash" });
  const setConditions = (mill: Mill, conditions: string[]) => prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions } });

  it("«Ривок» — тричі за хід і лише коли може діяти; майстрові межі немає", async () => {
    const mill = await openMill();
    await addGoblin(mill, YARD);
    await openFight(mill, true);
    await setConditions(mill, ["stunned"]);
    expect(await dash(mill, mill.player.id)).toMatchObject({ reason: "blocked", message: expect.stringContaining("не може діяти") });
    await setConditions(mill, []);
    for (let count = 0; count < 3; count += 1) expect(await dash(mill, mill.player.id)).toMatchObject({ ok: true });
    expect(await dash(mill, mill.player.id)).toMatchObject({ reason: "out_of_range", message: expect.stringContaining("лише майстер") });
    expect(toFeet((await findHero(mill)).ability!.budgetsMm.walk)).toBe(120);
    expect(await dash(mill, mill.gm.id)).toMatchObject({ ok: true });
  });

  it("двері, віконниці й світло: лише у свій хід, а майстер — будь-коли", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    await publish(mill, [{ id: "yard-lamp", kind: "light", at: [at[0] + 800, 1500, at[2]], yaw: 0, style: "lantern", color: 0xffffff, power: 40, reach: 8000 }]);
    await addGoblin(mill, YARD);
    await openFight(mill, false);
    const light = { kind: "light", nodeId: "yard-lamp", state: "off" } as const;
    const shutter = { kind: "opening", key: "mill-east:w1", state: "open" } as const;
    for (const command of [light, shutter]) {
      expect(await send(mill, mill.player.id, command)).toMatchObject({ reason: "out_of_turn" });
      expect(await send(mill, mill.gm.id, command)).toMatchObject({ ok: true });
    }
    await setTurn(mill, true);
    expect(await send(mill, mill.player.id, light)).toMatchObject({ ok: true });
  });

  it("крізь підлогу й стіну не дотягтися і поза боєм", async () => {
    const mill = await openMill();
    const standAt = async (goal: Goal) => expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal })).toMatchObject({ ok: true });
    await standAt([-5100, 4572, -1850]);
    expect(await send(mill, mill.player.id, { kind: "light", nodeId: "light-hall", state: "off" })).toMatchObject({ reason: "too_far" });
    await standAt([-10_850, 0, -10_000]);
    expect(await send(mill, mill.player.id, { kind: "opening", key: "mill-west:w2", state: "open" })).toMatchObject({ reason: "too_far" });
    await standAt([-13_600, -70, -10_000]);
    expect(await send(mill, mill.player.id, { kind: "opening", key: "mill-west:w2", state: "open" })).toMatchObject({ ok: true });
  });
});

describe("чужі дії поруч", () => {
  it("майстер блимає світлом, а гоблін ходить — рух гравця проходить щоразу", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const goblin = await addGoblin(mill, [at[0] - 2000, at[1], at[2]]);
    let isOver = false;
    let changes = 0;
    const disturb = (async () => {
      while (!isOver) {
        changes += 1;
        const command = changes % 3 ? { kind: "light" as const, nodeId: "light-yard", state: changes % 2 ? ("off" as const) : ("on" as const) } : { kind: "place" as const, actor: goblin, goal: [at[0] - 2000 - (changes % 2) * 800, at[1], at[2]] as Goal };
        await send(mill, mill.gm.id, command);
      }
    })();
    const replies: string[] = [];
    for (let step = 0; step < 12; step += 1) {
      const reply = await walk(mill, [at[0] + (step % 2 ? 0 : 2500), at[1], at[2]]);
      replies.push(reply.ok ? "ok" : reply.reason);
    }
    isOver = true;
    await disturb;
    expect(changes).toBeGreaterThan(5);
    expect(replies).toEqual(Array(12).fill("ok"));
  });

  it("та сама команда двічі водночас виконується один раз", async () => {
    const mill = await openMill();
    const { at, revision } = await findHero(mill);
    const [move, commandId] = [await buildMove(mill, mill.player.id, [at[0] + 2500, at[1], at[2]]), randomUUID()];
    const [one, other] = await Promise.all([send(mill, mill.player.id, move, commandId), send(mill, mill.player.id, move, commandId)]);
    expect(one).toMatchObject({ ok: true });
    expect(other).toEqual(one);
    expect((await findHero(mill)).revision).toBe(revision + 1);
  });
});

describe("між планом і записом", () => {
  function changeBeforeWrite(change: () => Promise<unknown>) {
    const real = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
    return vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (...args: unknown[]) => {
      await change();
      return real(...args);
    }) as never);
  }

  it("кампанію архівовано — команда не записується", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const move = await buildMove(mill, mill.player.id, [at[0] + 2500, at[1], at[2]]);
    const change = changeBeforeWrite(() => prisma.gameSession.update({ where: { id: mill.sessionId }, data: { archivedAt: new Date() } }));
    expect(await send(mill, mill.player.id, move)).toMatchObject({ ok: false, reason: "archived" });
    expect(change).toHaveBeenCalledOnce();
    expect(await prisma.gameWorldActor.findFirstOrThrow({ where: { memberId: mill.actor.memberId } })).toMatchObject({ xMm: at[0] });
  });

  it("істоту вилучено на мапі — відповідь «gone», а не збій", async () => {
    const mill = await openMill();
    const { at } = await findHero(mill);
    const goal: Goal = [at[0] + 3000, at[1], at[2]];
    const commands: ((actor: WorldActorRef) => Draftless<WorldCommand>)[] = [(actor) => ({ kind: "place", actor, goal }), (actor) => ({ kind: "remove", actor })];
    for (const build of commands) {
      const goblin = await addGoblin(mill, goal);
      const change = changeBeforeWrite(() => prisma.gameMapCreature.delete({ where: { id: goblin.creatureId } }));
      expect(await send(mill, mill.gm.id, build(goblin))).toMatchObject({ ok: false, reason: "gone" });
      expect(change).toHaveBeenCalled();
    }
  });
});

it("невидима істота, поставлена вперше, гравців не будить", async () => {
  const mill = await openMill();
  const { at } = await findHero(mill);
  const goblin = await addHiddenGoblin(mill, [at[0] + 3000, at[1], at[2]]);
  await prisma.gameWorldActor.deleteMany({ where: { creatureId: goblin.creatureId } });
  const room = await hearRoom(mill.sessionId);
  expect(await send(mill, mill.gm.id, { kind: "place", actor: goblin, goal: [at[0] + 3000, at[1], at[2]] })).toMatchObject({ ok: true });
  await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds: [] }]);
});
