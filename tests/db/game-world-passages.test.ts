import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { buildTrapRollKey } from "@/rules/world3d/mechanisms";
import type { WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import type { WorldActorRef } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { startCombat } from "@/server/db/game-combat";
import { insertGameRollEvent } from "@/server/db/game-roll-events";
import { createGameScene } from "@/server/db/game-scenes";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { disconnectDatabase } from "../user-data";
import { addGoblin, buildMove, edit, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, HERE, putNodes, type Hero } from "./game-world-table";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.setConfig({ testTimeout: 90_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const NOWHERE = "Зараз тут не пройти: по той бік нема куди стати";
const AWAY: Vec3Mm = [-17_000, 0, 15_000];
const buildZone = (id: string, rest: Partial<ZoneNode>): ZoneNode => ({ id, kind: "zone", at: HERE, yaw: 0, size: [1200, 2500, 1200], use: "portal", ...rest });
const findAt = async (mill: Mill, userId: number, { memberId }: Pick<Hero, "memberId">) => (await look(mill, userId)).actors.find(({ key }) => key === `hero:${memberId}`)!.at;
const isNear = (at: Vec3Mm, goal: Vec3Mm, reach = 700) => Math.hypot(at[0] - goal[0], at[2] - goal[2]) <= reach;
const pass = (mill: Mill, { userId, actor }: Hero, zoneId: string, commandId: string = randomUUID()) => send(mill, userId, { kind: "pass", actor, zoneId }, commandId);

describe("портал і спуск", () => {
  it("портал веде туди й назад, хоч ціль указано лише в одного", async () => {
    const { mill, arwen } = await createTable();
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "gate-b" } }), buildZone("gate-b", { at: AWAY })]);
    const commandId = randomUUID();
    expect(await pass(mill, arwen, "gate-a", commandId)).toMatchObject({ ok: true });
    expect(isNear(await findAt(mill, arwen.userId, arwen), AWAY)).toBe(true);
    expect(await pass(mill, arwen, "gate-a", commandId)).toMatchObject({ ok: true });
    expect(isNear(await findAt(mill, arwen.userId, arwen), AWAY)).toBe(true);
    expect(await pass(mill, arwen, "gate-b")).toMatchObject({ ok: true });
    expect(isNear(await findAt(mill, arwen.userId, arwen), HERE)).toBe(true);
  });

  it("спуск назад не веде", async () => {
    const { mill, arwen } = await createTable();
    await putNodes(mill, [buildZone("slide", { use: "descent", target: { zone: "pit" } }), buildZone("pit", { at: AWAY, use: "entrance" })]);
    expect(await pass(mill, arwen, "slide")).toMatchObject({ ok: true });
    expect(isNear(await findAt(mill, arwen.userId, arwen), AWAY)).toBe(true);
    expect(await pass(mill, arwen, "pit")).toMatchObject({ ok: false });
    expect(await pass(mill, arwen, "slide")).toMatchObject({ ok: false, reason: "too_far" });
  });

  it("зайнятий чи тісний вихід не пускає, і герой лишається на місці", async () => {
    const { mill, arwen, borin } = await createTable();
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "gate-b" } }), buildZone("gate-b", { at: AWAY, size: [900, 2500, 900] })]);
    expect(await send(mill, mill.gm.id, { kind: "place", actor: borin.actor, goal: [...AWAY] })).toMatchObject({ ok: true });
    expect(await pass(mill, arwen, "gate-a")).toEqual({ ok: false, reason: "blocked", message: NOWHERE });
    expect(await send(mill, mill.gm.id, { kind: "pass", actor: arwen.actor, zoneId: "gate-a" })).toMatchObject({ ok: false, reason: "occupied", message: expect.stringContaining("немає вільного місця") });
    expect(isNear(await findAt(mill, arwen.userId, arwen), HERE, 100)).toBe(true);
  });

  it("портал у таємну кімнату: гравцеві відмова без причини, майстрові — ні; що там сховано, місця не займає", async () => {
    const { mill, arwen } = await createTable();
    const chest: WorldNode = { id: "vault-block", kind: "slab", at: [AWAY[0], 800, AWAY[2]], yaw: 0, size: [1000, 800, 1000], material: "ashlar", holes: [], isSecret: true };
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "vault" } }), buildZone("vault", { at: AWAY, size: [5000, 2500, 5000], isSecret: true }), chest]);
    expect(await pass(mill, arwen, "gate-a")).toEqual({ ok: false, reason: "blocked", message: NOWHERE });
    expect(isNear(await findAt(mill, arwen.userId, arwen), HERE, 100)).toBe(true);
    expect(await send(mill, mill.gm.id, { kind: "reveal", key: "vault", isRevealed: true })).toMatchObject({ ok: true });
    expect(await pass(mill, arwen, "gate-a")).toMatchObject({ ok: true });
    const at = await findAt(mill, arwen.userId, arwen);
    expect([Math.abs(at[0] - AWAY[0]) >= 500 || Math.abs(at[2] - AWAY[2]) >= 500, isNear(at, AWAY, 2600)]).toEqual([true, true]);
    expect(JSON.stringify(await look(mill, arwen.userId))).not.toContain("vault-block");
  });

  it("вихід із середини високого каменя ставить поруч, у межах зони", async () => {
    const { mill, arwen } = await createTable();
    const pillar: WorldNode = { id: "pillar", kind: "slab", at: [AWAY[0], 2500, AWAY[2]], yaw: 0, size: [1000, 2500, 1000], material: "ashlar", holes: [] };
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "gate-b" } }), buildZone("gate-b", { at: AWAY, size: [3000, 2500, 3000] }), pillar]);
    expect(await pass(mill, arwen, "gate-a")).toMatchObject({ ok: true });
    const [x, , z] = await findAt(mill, arwen.userId, arwen);
    const reach = Math.max(Math.abs(x - AWAY[0]), Math.abs(z - AWAY[2]));
    expect([reach > 500, reach <= 1500]).toEqual([true, true]);
  });

  it("підлога там таємна — гравцеві та сама відмова, майстер переносить", async () => {
    const { mill, arwen } = await createTable();
    const floor: WorldNode = { id: "vault-floor", kind: "slab", at: [AWAY[0], 300, AWAY[2]], yaw: 0, size: [6000, 300, 6000], material: "ashlar", holes: [], isSecret: true };
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "gate-b" } }), buildZone("gate-b", { at: [AWAY[0], 300, AWAY[2]] }), floor]);
    expect(await pass(mill, arwen, "gate-a")).toMatchObject({ ok: false, reason: "blocked", message: NOWHERE });
    expect(JSON.stringify(await look(mill, arwen.userId))).not.toContain("vault-floor");
    expect(await send(mill, mill.gm.id, { kind: "pass", actor: arwen.actor, zoneId: "gate-a" })).toMatchObject({ ok: true });
  });

  it("чужим героєм не пройти, здалеку й не у свій хід — теж", async () => {
    const { mill, arwen, borin } = await createTable();
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "gate-b" } }), buildZone("gate-b", { at: AWAY })]);
    expect(await send(mill, borin.userId, { kind: "pass", actor: arwen.actor, zoneId: "gate-a" })).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await pass(mill, borin, "gate-a")).toMatchObject({ ok: false, reason: "too_far" });
    await addGoblin(mill, [-17_000, 0, 8000]);
    await startCombat(mill.sessionId, mill.gm.id);
    const replies = [await pass(mill, arwen, "gate-a")];
    const { turn } = await look(mill, mill.gm.id);
    expect(replies[0]).toMatchObject(turn?.key === `hero:${arwen.memberId}` ? { ok: true } : { ok: false, reason: "out_of_turn" });
  });
});

const lamp: WorldNode = { id: "lamp", kind: "light", at: [-14_000, 0, 5400], yaw: 0, style: "torch", color: 0xffaa55, power: 2, reach: 6000 };
const buildLever = (rest: object = {}): WorldNode => ({ id: "lever", kind: "prop", at: [-15_800, 0, 5400], yaw: 0, model: "barrel", scale: 1, pulls: ["lamp", "gate:leaf"], ...rest });
const wall: WorldNode = { id: "gate", kind: "wall", at: [-17_000, 0, 9500], yaw: 0, size: [3000, 3000, 300], material: "brick", openings: [{ id: "leaf", kind: "door", at: 0, width: 1000, height: 2100, sill: 0 }] };
const readPulled = async (mill: Mill) => {
  const { runtime } = await look(mill, mill.gm.id);
  return [runtime.openings["gate:leaf"], runtime.lights.lamp];
};

describe("важіль", () => {
  it("перемикає всі цілі одним станом; повтор команди нічого не додає", async () => {
    const { mill, arwen } = await createTable();
    await putNodes(mill, [lamp, wall, buildLever()]);
    const commandId = randomUUID();
    expect(await send(mill, arwen.userId, { kind: "pull", nodeId: "lever" }, commandId)).toMatchObject({ ok: true });
    expect(await readPulled(mill)).toEqual(["open", "on"]);
    expect(await send(mill, arwen.userId, { kind: "pull", nodeId: "lever" }, commandId)).toMatchObject({ ok: true });
    expect(await readPulled(mill)).toEqual(["open", "on"]);
    expect(await send(mill, arwen.userId, { kind: "pull", nodeId: "lever" })).toMatchObject({ ok: true });
    expect(await readPulled(mill)).toEqual(["closed", "off"]);
  });

  it("хтось на заваді: гравець чує лише, що важіль не піддається; засув, накладений у грі, вертається", async () => {
    const { mill, arwen } = await createTable();
    await putNodes(mill, [lamp, wall, buildLever()]);
    expect(await send(mill, mill.gm.id, { kind: "opening", key: "gate:leaf", state: "barred" })).toMatchObject({ ok: true });
    const pull = () => send(mill, arwen.userId, { kind: "pull", nodeId: "lever" });
    expect(await pull()).toMatchObject({ ok: true });
    const goblin = await addGoblin(mill, [-17_000, 0, 9500]);
    expect(await pull()).toMatchObject({ ok: false, reason: "blocked", message: "Важіль не піддається" });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: goblin, goal: [-17_000, 0, 13_000] })).toMatchObject({ ok: true });
    expect(await pull()).toMatchObject({ ok: true });
    expect(await readPulled(mill)).toEqual(["barred", "off"]);
  });

  it("гравцеві — лише зблизька й лише видимий, майстрові — звідусіль", async () => {
    const { mill, arwen } = await createTable();
    await putNodes(mill, [lamp, wall, buildLever({ at: [-17_000, 0, 12_000] }), { ...buildLever({ isSecret: true }), id: "hidden" } as WorldNode]);
    expect(await send(mill, arwen.userId, { kind: "pull", nodeId: "lever" })).toMatchObject({ ok: false });
    expect(await send(mill, arwen.userId, { kind: "pull", nodeId: "hidden" })).toMatchObject({ ok: false, reason: "gone" });
    expect(await send(mill, mill.gm.id, { kind: "pull", nodeId: "lever" })).toMatchObject({ ok: true });
    expect(await readPulled(mill)).toEqual(["open", "on"]);
  });
});

describe("перехід у сцену", () => {
  const createExit = async () => {
    const table = await createTable();
    const scene = await createGameScene(table.mill.sessionId, table.mill.gm.id, "Підземелля", { kind: "world", template: "mill" });
    if (!scene.ok) throw new Error(scene.error);
    await putNodes(table.mill, [buildZone("stairs-down", { use: "exit", target: { scene: scene.value.id } })]);
    return { ...table, goalId: scene.value.id };
  };

  it("гравець лише просить: стіл не перемикається, прохання бачить тільки майстер", async () => {
    const { mill, arwen, borin, goalId } = await createExit();
    const { activeSceneId } = await prisma.gameSession.findUniqueOrThrow({ where: { id: mill.sessionId } });
    expect(await pass(mill, arwen, "stairs-down")).toMatchObject({ ok: true, message: "Прохання перейти надіслано майстрові" });
    expect(await pass(mill, arwen, "stairs-down")).toMatchObject({ ok: true, message: "Майстер уже має ваше прохання" });
    expect((await prisma.gameSession.findUniqueOrThrow({ where: { id: mill.sessionId } })).activeSceneId).toBe(activeSceneId);
    expect((await look(mill, mill.gm.id)).runtime.requests).toEqual({ [`hero:${arwen.memberId}`]: "stairs-down" });
    const seen = [await look(mill, arwen.userId), await look(mill, borin.userId)];
    expect(seen.map(({ runtime }) => runtime.requests)).toEqual([undefined, undefined]);
    expect(JSON.stringify(seen)).not.toContain(`"scene":${goalId}`);
    expect(await send(mill, arwen.userId, { kind: "pass-close", zoneId: "stairs-down" })).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await send(mill, mill.gm.id, { kind: "pass-close", zoneId: "stairs-down" })).toMatchObject({ ok: true });
    expect((await look(mill, mill.gm.id)).runtime.requests ?? {}).toEqual({});
  });

  it("пішов від виходу — прохання згасло, і повернення його не вертає", async () => {
    const { mill, arwen } = await createExit();
    await pass(mill, arwen, "stairs-down");
    for (const goal of [AWAY, HERE]) {
      expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [...goal] })).toMatchObject({ ok: true });
      expect((await look(mill, mill.gm.id)).runtime.requests ?? {}).toEqual({});
    }
  });

  it("чужу сцену й саму себе опублікувати не можна", async () => {
    const { mill, goalId } = await createExit();
    for (const [scene, text] of [[goalId + 5000, "у кампанії немає"], [mill.sceneId, "цю саму сцену"]] as const) {
      const id = `bad-${scene}`;
      const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(id, null, buildZone(id, { use: "exit", target: { scene } }))], null);
      if (!saved.ok) throw new Error(JSON.stringify(saved));
      const published = await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision);
      expect(published).toMatchObject({ ok: false, reason: "problems" });
      expect(JSON.stringify(published.problems)).toContain(text);
      expect((await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(id, saved.draftRevision, null)], null)).ok).toBe(true);
    }
  });

  it("копія кампанії веде у свою сцену, а не в сцену оригіналу; чернетка й публікація — однаково", async () => {
    const { mill, arwen, goalId } = await createExit();
    await pass(mill, arwen, "stairs-down");
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const scenes = await prisma.gameScene.findMany({ where: { sessionId: copied.value.id }, select: { id: true, name: true, world: { select: { id: true, runtime: true } } } });
    const goal = scenes.find(({ name }) => name === "Підземелля")!;
    const from = scenes.find(({ name }) => name === "Млин")!;
    expect(goal.id).not.toBe(goalId);
    const draft = await prisma.gameWorldNode.findFirstOrThrow({ where: { worldId: from.world!.id, nodeId: "stairs-down" } });
    expect(draft.doc).toMatchObject({ target: { scene: goal.id } });
    const versions = JSON.stringify(await prisma.gameWorldVersion.findMany({ where: { worldId: from.world!.id }, select: { nodes: true } }));
    expect([versions.includes(`"scene":${goal.id}`), versions.includes(`"scene":${goalId}`)]).toEqual([true, false]);
    expect(from.world!.runtime ?? {}).not.toHaveProperty("requests");
  });
});

describe("пастка", () => {
  const trap = buildZone("trap", { use: "trap", name: "Отруйні шипи", at: [-15_000, 0, 8200], size: [6000, 2500, 1000], trap: { save: "DEX", dc: 13, damage: { count: 7, sides: 6, type: "POISON" } } });
  const BEYOND: Vec3Mm = [-15_000, 0, 10_500];
  const createTrap = async () => {
    const table = await createTable();
    await putNodes(table.mill, [trap]);
    const walk = async (goal = BEYOND) => send(table.mill, table.arwen.userId, { ...(await buildMove(table.mill, table.arwen.userId, goal)), actor: table.arwen.actor } as never);
    return { ...table, walk };
  };
  const answer = (mill: Mill, choice: "sprung" | "missed" | "rearm" | "show", userId = mill.gm.id) => send(mill, userId, { kind: "trap", zoneId: "trap", answer: choice });

  it("спиняє на межі й чекає майстра; після «не спрацювала» дорога вільна", async () => {
    const { mill, arwen, walk } = await createTrap();
    expect(await walk()).toMatchObject({ ok: true, message: expect.stringContaining("майстер вирішує") });
    const stopped = await findAt(mill, arwen.userId, arwen);
    expect(stopped[2]).toBeGreaterThan(HERE[2] + 500);
    expect(stopped[2]).toBeLessThanOrEqual(7700);
    expect((await look(mill, mill.gm.id)).runtime.traps).toEqual({ trap: { state: "waiting", actors: [`hero:${arwen.memberId}`], callId: expect.any(String) } });
    await walk();
    expect((await findAt(mill, arwen.userId, arwen))[2]).toBeLessThanOrEqual(7700);
    expect(await answer(mill, "missed", arwen.userId)).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await answer(mill, "missed")).toMatchObject({ ok: true });
    expect(await walk()).toMatchObject({ ok: true });
    expect(isNear(await findAt(mill, arwen.userId, arwen), BEYOND, 300)).toBe(true);
  });

  it("гравець не знає про неї, доки не спрацює, а чисел не бачить і тоді; заряджена знову — зникає", async () => {
    const { mill, arwen, walk } = await createTrap();
    const see = async () => JSON.stringify(await look(mill, arwen.userId));
    const secrets = ["Отруйні шипи", '"trap"', "POISON", '"dc"', "traps"];
    const findLeaks = async () => { const seen = await see(); return secrets.filter((secret) => seen.includes(secret)); };
    expect(await findLeaks()).toEqual([]);
    await walk();
    expect(await findLeaks()).toEqual([]);
    await answer(mill, "sprung");
    expect((await look(mill, arwen.userId)).document!.nodes.find(({ id }) => id === "trap")).toEqual({ id: "trap", kind: "zone", at: trap.at, yaw: 0, size: trap.size, use: "trap" });
    expect((await see()).includes("POISON")).toBe(false);
    expect((await see()).includes("Отруйні шипи")).toBe(false);
    await answer(mill, "rearm");
    expect(await findLeaks()).toEqual([]);
    expect(await walk()).toMatchObject({ message: expect.stringContaining("майстер вирішує") });
  });

  const readTrap = async (mill: Mill) => (await look(mill, mill.gm.id)).runtime.traps?.trap;

  it("рішення приймається раз і лише коли пастка чекає; показати гравцям — окрема дія", async () => {
    const { mill, walk } = await createTrap();
    for (const early of ["sprung", "missed", "rearm"] as const) expect(await answer(mill, early)).toMatchObject({ ok: false, reason: "stale" });
    await walk();
    expect(await answer(mill, "show")).toMatchObject({ ok: false, reason: "stale" });
    const [first, second] = await Promise.all([answer(mill, "sprung"), answer(mill, "sprung")]);
    expect([first.ok, second.ok].filter(Boolean)).toHaveLength(1);
    expect(await answer(mill, "missed")).toMatchObject({ ok: false, reason: "stale" });
    expect(await answer(mill, "rearm")).toMatchObject({ ok: true });
    expect(await answer(mill, "show")).toMatchObject({ ok: true });
    expect(await readTrap(mill)).toEqual({ state: "sprung" });
  });

  it("кидок із цієї картки вже записано — «не спрацювала» пізно, застосувати чи зарядити знову можна", async () => {
    const { mill, arwen, walk } = await createTrap();
    await walk();
    const { callId } = (await readTrap(mill))!;
    const draft = {
      idempotencyKey: buildTrapRollKey(callId!, `hero:${arwen.memberId}`), visibility: "GM" as const, source: "FREE" as const, persId: null, label: "Отруйні шипи", rolledAt: new Date(), target: null,
      roll: { d20Mode: "NORMAL" as const, modeSources: [], groups: [{ sides: 6, values: [4] }], extra: [], bonus: 0, total: 4, check: null },
    };
    expect(await insertGameRollEvent(mill.sessionId, mill.gm.id, draft)).toMatchObject({ ok: true });
    expect(await answer(mill, "missed")).toMatchObject({ ok: false, reason: "blocked", message: expect.stringContaining("вже записано") });
    expect(await readTrap(mill)).toMatchObject({ state: "waiting" });
    expect(await answer(mill, "sprung")).toMatchObject({ ok: true });
  });

  it("другий, хто ступив, поки майстер вирішує, потрапляє в ту саму картку", async () => {
    const { mill, arwen, borin, walk } = await createTrap();
    await walk();
    const before = await readTrap(mill);
    expect(await send(mill, mill.gm.id, { kind: "place", actor: borin.actor, goal: [-17_000, 0, 6500] })).toMatchObject({ ok: true });
    const { actors, geometryKey } = await look(mill, borin.userId);
    const { revision } = actors.find(({ key }) => key === `hero:${borin.memberId}`)!;
    expect(await send(mill, borin.userId, { kind: "move", actor: borin.actor, expect: { actorRev: revision, geometryKey }, goal: [-17_000, 0, 10_500], mode: "walk" })).toMatchObject({ ok: true });
    expect(await readTrap(mill)).toEqual({ ...before, actors: [`hero:${arwen.memberId}`, `hero:${borin.memberId}`] });
  });

  it("поштовх теж спиняється на межі", async () => {
    const { mill, arwen } = await createTrap();
    expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [-15_000, 0, 7000] })).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, { kind: "push", actor: arwen.actor, from: [-15_000, 0, 5500], feet: 15 })).toMatchObject({ ok: true });
    const [, , z] = await findAt(mill, arwen.userId, arwen);
    expect([z > 7000, z <= 7700]).toEqual([true, true]);
    expect(await readTrap(mill)).toMatchObject({ state: "waiting", actors: [`hero:${arwen.memberId}`] });
  });

  it("телепорт усередину вмикає її, а вийти до рішення не можна ні кроком, ні телепортом, ні порталом", async () => {
    const { mill, arwen, walk } = await createTrap();
    await putNodes(mill, [buildZone("gate-in", { at: trap.at, target: { zone: "gate-out" } }), buildZone("gate-out", { at: AWAY })]);
    const jump = (goal: Vec3Mm) => send(mill, mill.gm.id, { kind: "teleport", actor: arwen.actor, goal: [...goal], spell: "misty-step" });
    expect(await jump(trap.at)).toMatchObject({ ok: true, message: expect.stringContaining("майстер вирішує") });
    expect(await readTrap(mill)).toMatchObject({ state: "waiting", actors: [`hero:${arwen.memberId}`] });
    for (const leave of [walk, () => jump(HERE), () => pass(mill, arwen, "gate-in")]) expect(await leave()).toMatchObject({ ok: false, reason: "blocked", message: expect.stringContaining("майстер вирішує") });
    await answer(mill, "sprung");
    expect(await walk()).toMatchObject({ ok: true });
  });

  it("що герой чекає, знають його власник і майстер; рішення знімає це, а інший гравець не бачить нічого", async () => {
    const { mill, arwen, borin, walk } = await createTrap();
    const viewers = [arwen.userId, mill.gm.id, borin.userId];
    const listHeld = () => Promise.all(viewers.map(async (userId) => (await look(mill, userId)).actors.filter((actor) => "isHeld" in actor).map(({ key, isHeld }) => [key, isHeld])));
    const held = [[`hero:${arwen.memberId}`, true]];
    expect(await listHeld()).toEqual([[], [], []]);
    await walk();
    expect((await look(mill, borin.userId)).actors.map(({ key }) => key)).toContain(`hero:${arwen.memberId}`);
    expect(await listHeld()).toEqual([held, held, []]);
    const { document, runtime, actors } = await look(mill, arwen.userId);
    expect(document!.nodes.some(({ id }) => id === "trap")).toBe(false);
    expect(JSON.stringify([runtime, actors])).not.toMatch(/trap|шипи|callId/i);
    await answer(mill, "missed");
    expect(await listHeld()).toEqual([[], [], []]);
  });

  it("заряджена знову до рішення пастка теж відпускає героя, і власник це чує", async () => {
    const { mill, arwen, walk } = await createTrap();
    await walk();
    const room = await hearRoom(mill.sessionId);
    await answer(mill, "rearm");
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds: [arwen.userId] }]);
    expect((await look(mill, arwen.userId)).actors.some(({ isHeld }) => isHeld)).toBe(false);
  });

  it("«не спрацювала» чує лише власник того, хто чекав, повторне зарядження — ніхто з гравців, а появу пастки — усі", async () => {
    const { mill, arwen, walk } = await createTrap();
    await walk();
    const room = await hearRoom(mill.sessionId);
    await answer(mill, "missed");
    await answer(mill, "rearm");
    await answer(mill, "show");
    await answer(mill, "rearm");
    await room.expectHeard([true, true, false, false].map((isGmOnly, index) => ({ worldSceneId: mill.sceneId, isGmOnly, ownerUserIds: index === 0 ? [arwen.userId] : [] })));
  });

  it("рятунок без СК не публікується", async () => {
    const { mill } = await createTrap();
    const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit("half", null, buildZone("half", { use: "trap", trap: { save: "DEX" } }))], null);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    const published = await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision);
    expect(published).toMatchObject({ ok: false, reason: "problems" });
    expect(JSON.stringify(published.problems)).toContain("рятунок і СК");
  });

  it("ворог знає, де вона, і йде вільно", async () => {
    const { mill } = await createTrap();
    const goblin = await addGoblin(mill, [-17_000, 0, 6500]);
    const { geometryKey, actors } = await look(mill, mill.gm.id);
    const { revision } = actors.find(({ key }) => key === `creature:${goblin.creatureId}`)!;
    expect(await send(mill, mill.gm.id, { kind: "move", actor: goblin, expect: { actorRev: revision, geometryKey }, goal: [-17_000, 0, 10_000], mode: "walk" })).toMatchObject({ ok: true });
    expect((await look(mill, mill.gm.id)).runtime.traps ?? {}).toEqual({});
  });

  const listTrapped = async (mill: Mill) => (await look(mill, mill.gm.id)).runtime.traps?.trap;
  const placeInTrap = (mill: Mill, actor: WorldActorRef, x = -15_000) => send(mill, mill.gm.id, { kind: "place", actor, goal: [x, 0, 8200] });

  it("майстер поставив у неї героя — картка одразу, а не з першим кроком; другого — у ту саму", async () => {
    const { mill, arwen, borin, walk } = await createTrap();
    expect(await placeInTrap(mill, arwen.actor)).toMatchObject({ ok: true });
    expect(await listTrapped(mill)).toMatchObject({ state: "waiting", actors: [`hero:${arwen.memberId}`] });
    expect(await placeInTrap(mill, borin.actor, -16_500)).toMatchObject({ ok: true });
    expect(await listTrapped(mill)).toMatchObject({ state: "waiting", actors: [`hero:${arwen.memberId}`, `hero:${borin.memberId}`] });
    expect(await walk()).toMatchObject({ ok: false, reason: "blocked" });
    expect(JSON.stringify(await look(mill, arwen.userId))).not.toMatch(/"trap"|шипи/i);
    await answer(mill, "rearm");
    expect(await placeInTrap(mill, arwen.actor, -14_000)).toMatchObject({ ok: true });
    expect(await listTrapped(mill)).toBeUndefined();
  });

  it("герой, якого у світі ще не було, теж не чекає першого кроку", async () => {
    const { mill, arwen } = await createTrap();
    expect(await send(mill, mill.gm.id, { kind: "remove", actor: arwen.actor })).toMatchObject({ ok: true });
    expect(await placeInTrap(mill, arwen.actor)).toMatchObject({ ok: true });
    expect(await listTrapped(mill)).toMatchObject({ state: "waiting", actors: [`hero:${arwen.memberId}`] });
  });

  it("із ворожих істот майстра не кличе ніхто, із союзних — кожна: і поставлена, і прикликана", async () => {
    const { mill, arwen } = await createTrap();
    const goblin = await addGoblin(mill, [-17_000, 0, 6000]);
    expect(await placeInTrap(mill, goblin)).toMatchObject({ ok: true });
    expect(await listTrapped(mill)).toBeUndefined();
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { isAlly: true } });
    expect(await send(mill, mill.gm.id, { kind: "remove", actor: goblin })).toMatchObject({ ok: true });
    expect(await placeInTrap(mill, goblin)).toMatchObject({ ok: true });
    expect(await listTrapped(mill)).toMatchObject({ state: "waiting", actors: [`creature:${goblin.creatureId}`] });
    const called = await send(mill, arwen.userId, { kind: "summon", actor: arwen.actor, spellEngName: "Find Familiar", creatureKey: "owl", goal: [-14_000, 0, 8000] });
    expect(called).toMatchObject({ ok: true, message: "Сова" });
    const owl = await prisma.gameMapCreature.findFirstOrThrow({ where: { gameSceneId: mill.sceneId, creatureKey: "owl" } });
    expect(await listTrapped(mill)).toMatchObject({ actors: [`creature:${goblin.creatureId}`, `creature:${owl.id}`] });
  });

  it("вхід, що стоїть у пастці, кличе майстра до всіх, хто зайшов", async () => {
    const { mill, arwen, borin } = await createTrap();
    for (const { actor } of [arwen, borin]) await send(mill, mill.gm.id, { kind: "remove", actor });
    const entrance = (await look(mill, mill.gm.id)).document!.nodes.find((node): node is ZoneNode => node.kind === "zone" && node.use === "entrance")!;
    await putNodes(mill, [{ ...trap, id: "door-trap", at: entrance.at, yaw: entrance.yaw, size: [entrance.size[0] + 2000, 3000, entrance.size[2] + 2000] }]);
    expect(await send(mill, mill.gm.id, { kind: "enter" })).toMatchObject({ ok: true });
    const { actors } = (await look(mill, mill.gm.id)).runtime.traps!["door-trap"];
    expect(new Set(actors)).toEqual(new Set([`hero:${arwen.memberId}`, `hero:${borin.memberId}`]));
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("опублікована під фігурами пастка кличе майстра до героя й союзника, а ворог і той, хто вже стояв у ній, її не вмикають (%s)", async (ruleset) => {
    const { mill, arwen, borin } = await createTable();
    await prisma.pers.updateMany({ where: { persId: { in: [arwen.persId, borin.persId] } }, data: { ruleset } });
    const [ally, enemy] = [await addGoblin(mill, [-13_500, 0, 8200]), await addGoblin(mill, [-16_500, 0, 8200])];
    await prisma.gameMapCreature.updateMany({ where: { id: { in: [ally.creatureId, enemy.creatureId] } }, data: { ruleset } });
    await prisma.gameMapCreature.update({ where: { id: ally.creatureId }, data: { isAlly: true } });
    expect(await placeInTrap(mill, arwen.actor)).toMatchObject({ ok: true });
    await putNodes(mill, [trap]);
    const { state, actors } = (await listTrapped(mill))!;
    expect([state, new Set(actors)]).toEqual(["waiting", new Set([`hero:${arwen.memberId}`, `creature:${ally.creatureId}`])]);
    expect(JSON.stringify(await look(mill, arwen.userId))).not.toMatch(/"trap"|шипи/i);
    expect(await send(mill, arwen.userId, { ...(await buildMove(mill, arwen.userId, BEYOND)), actor: arwen.actor } as never)).toMatchObject({ ok: false, reason: "blocked" });
    await answer(mill, "rearm");
    await putNodes(mill, [lamp]);
    expect(await listTrapped(mill)).toBeUndefined();
  });

  it("портал, що веде просто в пастку, теж кличе майстра", async () => {
    const { mill, arwen } = await createTrap();
    await putNodes(mill, [buildZone("gate-a", { target: { zone: "gate-b" } }), buildZone("gate-b", { at: trap.at, size: [900, 2500, 900] })]);
    expect(await pass(mill, arwen, "gate-a")).toMatchObject({ ok: true, message: expect.stringContaining("майстер вирішує") });
    expect((await look(mill, mill.gm.id)).runtime.traps).toMatchObject({ trap: { state: "waiting" } });
  });
});

