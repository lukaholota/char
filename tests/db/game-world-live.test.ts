import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { prisma } from "@/lib/prisma";
import { findLiveId, listLiveThings, readLiveId } from "@/rules/world3d/combat/live-builds";
import type { WorldNode } from "@/rules/world3d/nodes";
import { findExploredSize, listExploredCells, packExplored, type ExploredBox } from "@/rules/world3d/sight/exploration";
import type { Vec3Mm } from "@/rules/world3d/units";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { createGameScene } from "@/server/db/game-scenes";
import { advanceCombatTurn, setCombatantInitiative, startCombat } from "@/server/db/game-combat";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { findWorldExploration, saveWorldExploration } from "@/server/db/game-world-exploration";
import { disconnectDatabase } from "../user-data";
import { addGoblin, buildMove, createMill, edit, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, FAR, findWeapon, HERE, placeLoot, putNodes } from "./game-world-table";

vi.setConfig({ testTimeout: 90_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const SPOT: Vec3Mm = [-12_000, 0, 4500];
const block = (id: string, at: Vec3Mm, size: Vec3Mm, group?: string): WorldNode => ({ id, at, yaw: 0, kind: "block", size, material: "planks", shape: "box", ...(group && { group }) });
const barricade = { kind: "live-place" as const, build: "barricade" as const, at: [...SPOT] as Vec3Mm, yaw: 0 };
const hide = (group: string | null, isHidden: boolean) => ({ kind: "group-hide" as const, group, isHidden });

const readWorld = (mill: Mill) => prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId } });
const listLiveRows = async (mill: Mill) => (await prisma.gameWorldNode.findMany({ where: { world: { sceneId: mill.sceneId } }, select: { nodeId: true } })).filter(({ nodeId }) => readLiveId(nodeId)).map(({ nodeId }) => nodeId).sort();
const listSeenIds = async (mill: Mill, userId: number) => (await look(mill, userId)).document!.nodes.map(({ id }) => id);
const listLiveNames = async (mill: Mill) => listLiveThings((await look(mill, mill.gm.id)).document!.nodes).map(({ name }) => name).sort();
const listRevisions = async (mill: Mill) => (await prisma.gameWorldVersion.findMany({ where: { world: { sceneId: mill.sceneId } }, orderBy: { publishedRevision: "asc" } })).map(({ publishedRevision }) => publishedRevision);

const explore = async (mill: Mill, cells: number[], size: [number, number, number] = [10, 4, 10], box?: ExploredBox) =>
  saveWorldExploration(mill.sessionId, mill.sceneId, mill.player.id, { geometry: (await look(mill, mill.player.id)).geometryKey, seen: packExplored(size, Uint8Array.from({ length: size[0] * size[1] * size[2] }, (_, at) => (cells.includes(at) ? 1 : 0)), box) });
async function listExplored(mill: Mill) {
  const view = await findWorldExploration(mill.sessionId, mill.sceneId, { userId: mill.player.id, isGm: false }, null);
  return view?.seen ? listExploredCells(view.seen) : null;
}

async function place(mill: Mill, command: Parameters<typeof send>[2] = barricade) {
  const commandId = randomUUID();
  expect(await send(mill, mill.gm.id, command, commandId)).toMatchObject({ ok: true });
  return findLiveId(commandId);
}

describe("збірка посеред гри", () => {
  it("стає всім одразу, лягає і в чернетку й не публікує чужої незбереженої роботи", async () => {
    const mill = await createMill();
    const draft = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit("secret-plan", null, block("secret-plan", FAR, [1000, 1000, 1000]))], null);
    expect(draft).toMatchObject({ ok: true });
    const liveId = await place(mill);
    const seen = await listSeenIds(mill, mill.player.id);
    expect(seen.filter((id) => id.startsWith(liveId))).toHaveLength(6);
    expect(seen).not.toContain("secret-plan");
    expect(await listLiveRows(mill)).toHaveLength(6);
    const { draftRevision } = await readWorld(mill);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, draftRevision)).toMatchObject({ ok: true });
    const after = await listSeenIds(mill, mill.player.id);
    expect(after).toContain("secret-plan");
    expect(after.filter((id) => id.startsWith(liveId))).toHaveLength(6);
  });

  it("повтор після загубленої відповіді й дві команди водночас другої збірки не дають", async () => {
    const mill = await createMill();
    const commandId = randomUUID();
    const replies = await Promise.all([send(mill, mill.gm.id, barricade, commandId), send(mill, mill.gm.id, barricade, commandId)]);
    replies.push(await send(mill, mill.gm.id, barricade, commandId));
    for (const reply of replies) expect(reply).toMatchObject({ ok: true, commandId });
    expect(await listLiveRows(mill)).toHaveLength(6);
    expect((await readWorld(mill)).publishedRevision).toBe(2);
  });

  it("гравець не може нічого з цього", async () => {
    const { mill } = await createTable();
    const liveId = await place(mill);
    const before = await readWorld(mill);
    for (const command of [barricade, { kind: "live-passage" as const, at: [...FAR] as Vec3Mm, to: { at: [...SPOT] as Vec3Mm } }, { kind: "live-remove" as const, liveId }, hide("tower", true), hide(null, false)])
      expect(await send(mill, mill.player.id, command)).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await readWorld(mill)).toEqual(before);
  });

  it("на істоту не стає й каже на яку; навіть на приховану від гравців", async () => {
    const mill = await createMill();
    await addGoblin(mill, SPOT);
    const reply = await send(mill, mill.gm.id, barricade);
    expect(reply).toMatchObject({ ok: false, reason: "occupied", message: expect.stringContaining("Крук") });
    expect(await listLiveRows(mill)).toEqual([]);
    expect((await readWorld(mill)).publishedRevision).toBe(1);
  });

  it("героя не замикає", async () => {
    const { mill, arwen } = await createTable();
    const [x, y, z] = FAR;
    await putNodes(mill, [
      { ...block("cell-n", [x, y, z - 1500], [3600, 2600, 300]) }, { ...block("cell-w", [x - 1650, y, z], [300, 2600, 3300]) }, { ...block("cell-e", [x + 1650, y, z], [300, 2600, 3300]) },
      { ...block("cell-roof", [x, y + 2100, z + 600], [3600, 300, 5000]) }, { ...block("cell-w2", [x - 1650, y, z + 2300], [300, 2600, 1400]) }, { ...block("cell-e2", [x + 1650, y, z + 2300], [300, 2600, 1400]) },
    ]);
    expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [x, y, z] })).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, { ...barricade, at: [x, y, z + 2000] })).toMatchObject({ ok: false, reason: "blocked", message: expect.stringContaining("Арвен") });
    expect(await send(mill, mill.gm.id, { ...barricade, at: [x, y, z + 6000] })).toMatchObject({ ok: true });
  });

  it("перегороджує дорогу тим, хто йде, одразу після появи", async () => {
    const { mill, arwen } = await createTable();
    const goal: Vec3Mm = [HERE[0], 0, HERE[2] + 5000];
    const [walk, sideways] = [await buildMove(mill, mill.player.id, goal), { ...barricade, at: [HERE[0], 0, HERE[2] + 2500] as Vec3Mm }];
    const direct = await look(mill, mill.player.id);
    await place(mill, sideways);
    expect((await look(mill, mill.player.id)).geometryKey).not.toBe(direct.geometryKey);
    expect(await send(mill, mill.player.id, walk)).toMatchObject({ ok: false, reason: "stale" });
    const reply = await send(mill, mill.player.id, await buildMove(mill, mill.player.id, goal));
    expect(reply).toMatchObject({ ok: true });
    expect(reply.ok && reply.move!.points.length).toBeGreaterThan(2);
    expect(arwen.memberId).toBe(mill.actor.memberId);
  });

  it("прибирається одним запитом, а перероблену в чернетці частину лишає майстрові", async () => {
    const mill = await createMill();
    const liveId = await place(mill);
    const row = await prisma.gameWorldNode.findFirstOrThrow({ where: { nodeId: `${liveId}-barricade-1` } });
    expect(await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(row.nodeId, row.revision, { ...(row.doc as unknown as WorldNode), yaw: 45 })], null)).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, { kind: "live-remove", liveId })).toMatchObject({ ok: true });
    expect((await listSeenIds(mill, mill.gm.id)).filter(readLiveId)).toEqual([]);
    expect(await listLiveRows(mill)).toEqual([row.nodeId]);
    expect(await send(mill, mill.gm.id, { kind: "live-remove", liveId })).toMatchObject({ ok: false, reason: "gone" });
  });

  it("друга збірка й другий перехід мають номер, а повернута — свій колишній", async () => {
    const mill = await createMill();
    const first = await place(mill);
    const aside: Vec3Mm = [SPOT[0], SPOT[1], SPOT[2] + 2500];
    expect(await send(mill, mill.gm.id, { ...barricade, at: aside })).toMatchObject({ ok: true });
    expect(await listLiveNames(mill)).toEqual(["Барикада", "Барикада 2"]);
    await send(mill, mill.gm.id, { kind: "live-remove", liveId: first });
    expect(await listLiveNames(mill)).toEqual(["Барикада 2"]);
    await place(mill);
    expect(await listLiveNames(mill)).toEqual(["Барикада", "Барикада 2"]);
  });

  it("з-під ніг не прибирається", async () => {
    const mill = await createMill();
    const liveId = await place(mill);
    await addGoblin(mill, [SPOT[0], 950, SPOT[2]]);
    expect(await send(mill, mill.gm.id, { kind: "live-remove", liveId })).toMatchObject({ ok: false, reason: "occupied", message: expect.stringContaining("Крук") });
  });

  it("десять правок поспіль не витісняють останньої публікації й не множать версій", async () => {
    const mill = await createMill();
    for (let index = 0; index < 5; index += 1) await send(mill, mill.gm.id, { kind: "live-remove", liveId: await place(mill) });
    expect(await listRevisions(mill)).toEqual([1, 10, 11]);
    await putNodes(mill, [block("real", FAR, [1000, 1000, 1000])]);
    await place(mill);
    expect(await listRevisions(mill)).toEqual([1, 10, 11, 12, 13]);
  });

  it("розвідане гравцем лишається, навіть коли перед тим опублікували невидиму йому зміну", async () => {
    const mill = await createMill();
    expect(await explore(mill, [7])).toMatchObject({ ok: true });
    await putNodes(mill, [{ ...block("secret", FAR, [1000, 1000, 1000]), isSecret: true }]);
    const liveId = await place(mill);
    expect(await listExplored(mill)).toEqual([7]);
    await send(mill, mill.gm.id, { kind: "live-remove", liveId });
    expect(await listExplored(mill)).toEqual([7]);
  });

  it("забутого після справжньої публікації барикада не повертає", async () => {
    const mill = await createMill();
    await explore(mill, [7]);
    await putNodes(mill, [block("real", FAR, [1000, 1000, 1000])]);
    await place(mill);
    expect(await listExplored(mill)).toBeNull();
  });

  it("посеред чужого ходу працює, і хід лишається тим самим", async () => {
    const { mill } = await createTable();
    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    const before = await prisma.gameSession.findUniqueOrThrow({ where: { id: mill.sessionId }, select: { combatRound: true, combatCurrentCombatantId: true } });
    await place(mill);
    expect(await prisma.gameSession.findUniqueOrThrow({ where: { id: mill.sessionId }, select: { combatRound: true, combatCurrentCombatantId: true } })).toEqual(before);
  });
});

it("BUG-117: істоту зняли зі світу в її хід — герой, якому перейшов хід, справді ходить", async () => {
  const { mill, arwen, borin } = await createTable();
  const goblin = await addGoblin(mill, [-13_500, 0, 8200]);
  expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
  const rows = await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } });
  const acting = rows.find((row) => row.gameMapCreatureId === goblin.creatureId)!;
  const next = rows.find((row) => row.persId === arwen.persId)!;
  for (const { id } of rows) await setCombatantInitiative(mill.sessionId, mill.gm.id, id, id === acting.id ? 30 : id === next.id ? 20 : 10);
  while ((await prisma.gameSession.findUniqueOrThrow({ where: { id: mill.sessionId } })).combatCurrentCombatantId !== acting.id) await advanceCombatTurn(mill.sessionId, mill.gm.id, 1);

  expect(await send(mill, mill.gm.id, { kind: "remove", actor: goblin })).toMatchObject({ ok: true });
  expect((await look(mill, arwen.userId)).turn).toMatchObject({ key: `hero:${arwen.memberId}` });
  expect((await look(mill, borin.userId)).turn).toMatchObject({ key: `hero:${arwen.memberId}` });
});

describe("перехід посеред гри", () => {
  it("пара місць веде в обидва боки, вихід — в іншу сцену", async () => {
    const mill = await createMill();
    const other = await createGameScene(mill.sessionId, mill.gm.id, "Печера", { kind: "world", template: "mill" });
    if (!other.ok) throw new Error(other.error);
    const pair = await place(mill, { kind: "live-passage", at: [...SPOT], to: { at: [...FAR] } });
    expect((await listSeenIds(mill, mill.player.id)).filter((id) => id.startsWith(pair))).toHaveLength(2);
    const taken = { kind: "live-passage" as const, at: [SPOT[0] + 800, 0, SPOT[2]] as Vec3Mm, to: { scene: other.value.id } };
    expect(await send(mill, mill.gm.id, taken)).toMatchObject({ ok: false, reason: "occupied" });
    await place(mill, { ...taken, at: [SPOT[0], 0, SPOT[2] + 2500] });
    expect(await listLiveNames(mill)).toEqual(["Перехід", "Перехід 2"]);
    expect(await send(mill, mill.gm.id, { ...taken, at: [...HERE], to: { scene: mill.sceneId } })).toMatchObject({ ok: false, reason: "invalid" });
    expect(await send(mill, mill.gm.id, { ...taken, at: [...HERE], to: { scene: 987_654 } })).toMatchObject({ ok: false, reason: "invalid" });
    expect(await send(mill, mill.gm.id, { kind: "live-remove", liveId: pair })).toMatchObject({ ok: true });
  });
});

describe("схована група", () => {
  const WALL = block("ambush-wall", [HERE[0], 0, HERE[2] + 2500], [6000, 3000, 300], "Засідка");
  const LAMP: WorldNode = { id: "ambush-lamp", kind: "light", at: [HERE[0], 2000, HERE[2] + 4000], yaw: 0, style: "lantern", color: 0xffcc88, power: 1, reach: 6000, group: "Засідка" };

  it("зникає для гравця з даних, дороги й дій, а майстер бачить її в переліку й повертає", async () => {
    const { mill } = await createTable();
    await putNodes(mill, [WALL, LAMP]);
    const goal: Vec3Mm = [HERE[0], 0, HERE[2] + 5000];
    expect(await send(mill, mill.gm.id, hide("Засідка", true))).toMatchObject({ ok: true });

    const shown = await look(mill, mill.player.id);
    expect(JSON.stringify(shown)).not.toContain("ambush");
    expect(JSON.stringify(shown)).not.toContain("Засідка");
    expect(shown).not.toHaveProperty("hiddenGroups");
    expect(await listSeenIds(mill, mill.gm.id)).not.toContain("ambush-wall");
    expect((await look(mill, mill.gm.id)).hiddenGroups).toEqual([{ group: "Засідка", count: 2 }]);
    for (const userId of [mill.player.id, mill.gm.id]) expect(await send(mill, userId, { kind: "light", nodeId: "ambush-lamp", state: "off" })).toMatchObject({ ok: false });

    const walked = await send(mill, mill.player.id, await buildMove(mill, mill.player.id, goal));
    expect(walked).toMatchObject({ ok: true });
    expect(walked.ok && walked.move!.points.every(([x]) => Math.abs(x - HERE[0]) < 1000)).toBe(true);

    expect(await send(mill, mill.gm.id, hide("Засідка", false))).toMatchObject({ ok: true });
    expect(await listSeenIds(mill, mill.player.id)).toContain("ambush-wall");
    expect(await look(mill, mill.gm.id)).not.toHaveProperty("hiddenGroups");
    expect(await send(mill, mill.gm.id, hide("Засідка", false))).toMatchObject({ ok: false, reason: "gone" });
  });

  it("крайня будівля зникла, решітка памʼяті поменшала — розвідане й до того, і тоді лишається на своїх місцях", async () => {
    const mill = await createMill();
    await putNodes(mill, [WALL]);
    const [whole, smaller] = [{ from: [0, 0, 0], to: [10_000, 6000, 10_000] }, { from: [2000, 0, 0], to: [10_000, 6000, 8000] }] as ExploredBox[];
    await explore(mill, [7], findExploredSize(whole), whole);
    await send(mill, mill.gm.id, hide("Засідка", true));
    expect(await listExplored(mill)).toEqual([7]);
    expect(await explore(mill, [3], findExploredSize(smaller), smaller)).toMatchObject({ ok: true, seen: { size: [10, 4, 10] } });
    await send(mill, mill.gm.id, hide("Засідка", false));
    expect(await listExplored(mill)).toEqual([5, 7]);
  });

  it("з-під ніг не ховається й на голову не повертається", async () => {
    const { mill, arwen } = await createTable();
    const floor = block("deck", [HERE[0], 0, HERE[2] + 4000], [3000, 400, 3000], "Поміст");
    await putNodes(mill, [floor, block("far-wall", FAR, [3000, 3000, 300], "Мур")]);
    expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [HERE[0], 400, HERE[2] + 4000] })).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, hide("Поміст", true))).toMatchObject({ ok: false, reason: "occupied", message: expect.stringContaining("Арвен") });
    expect(await send(mill, mill.gm.id, hide("Мур", true))).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [...FAR] })).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, hide("Мур", false))).toMatchObject({ ok: false, reason: "occupied", message: expect.stringContaining("Арвен") });
  });

  it("героя не замикає: ні схованим мостом, ні показаною стіною", async () => {
    const { mill, arwen } = await createTable();
    const slab = (id: string, z: number, size: Vec3Mm, group?: string): WorldNode => ({ id, kind: "slab", at: [FAR[0], 0, z], yaw: 0, size, material: "planks", holes: [], ...(group && { group }) });
    const [land, island]: Vec3Mm[] = [[FAR[0], 0, 80_000], [FAR[0], 0, 96_000]];
    await putNodes(mill, [
      slab("land", land[2], [8000, 200, 8000]), slab("bridge", 88_500, [2000, 200, 9000], "Міст"), slab("island", island[2], [6000, 200, 6000]),
      { id: "land-door", kind: "zone", at: [...land], yaw: 0, size: [3000, 3000, 3000], use: "entrance" },
    ]);
    const stand = async (goal: Vec3Mm) => expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [...goal] })).toMatchObject({ ok: true });
    const trapped = { ok: false, reason: "blocked", message: expect.stringContaining("Арвен не матиме, як вийти") };
    await stand(island);
    expect(await send(mill, mill.gm.id, hide("Міст", true))).toMatchObject(trapped);
    await stand(land);
    expect(await send(mill, mill.gm.id, hide("Міст", true))).toMatchObject({ ok: true });
    await stand(island);
    expect(await send(mill, mill.gm.id, hide("Міст", false))).toMatchObject({ ok: true });

    const [x, , z] = island;
    await putNodes(mill, [
      block("cell-roof", [x, 3000, z], [4600, 200, 4600]), block("cell-north", [x, 0, z - 2000], [4600, 3000, 300]),
      block("cell-west", [x - 2150, 0, z], [300, 3000, 4000]), block("cell-east", [x + 2150, 0, z], [300, 3000, 4000]), block("cell-south", [x, 0, z + 2000], [4600, 3000, 300], "Пастка"),
    ]);
    await stand(land);
    expect(await send(mill, mill.gm.id, hide("Пастка", true))).toMatchObject({ ok: true });
    await stand(island);
    expect(await send(mill, mill.gm.id, hide("Пастка", false))).toMatchObject(trapped);
  });

  it("річ на схованому помості гравець не бачить і не бере, а майстер бачить", async () => {
    const { mill, arwen } = await createTable();
    await putNodes(mill, [block("deck", [HERE[0], 0, HERE[2] + 1500], [1000, 900, 1000], "Поміст")]);
    const lootId = await placeLoot(mill, await findWeapon("LONGSWORD"), { at: [HERE[0], 900, HERE[2] + 1500] });
    const see = async (userId: number) => (await look(mill, userId)).loot.items.map(({ id, at }) => ({ id, at }));
    const lying = [{ id: lootId, at: [HERE[0], 900, HERE[2] + 1500] }];
    expect(await see(arwen.userId)).toEqual(lying);
    expect(await send(mill, mill.gm.id, hide("Поміст", true))).toMatchObject({ ok: true });
    expect(await see(arwen.userId)).toEqual([]);
    expect(await see(mill.gm.id)).toEqual(lying);
    expect(await send(mill, arwen.userId, { kind: "loot-take", actor: arwen.actor, lootId, quantity: 1 })).toMatchObject({ ok: false, reason: "gone" });
    expect(await send(mill, mill.gm.id, hide("Поміст", false))).toMatchObject({ ok: true });
    expect(await see(arwen.userId)).toEqual(lying);
  });

  it("з прибраної збірки річ падає на землю, і її можна взяти", async () => {
    const { mill, arwen } = await createTable();
    const at: Vec3Mm = [HERE[0], 0, HERE[2] + 1500];
    const liveId = await place(mill, { ...barricade, at });
    const lootId = await placeLoot(mill, await findWeapon("LONGSWORD"), { at: [at[0], 930, at[2]] });
    expect(await send(mill, mill.gm.id, { kind: "live-remove", liveId })).toMatchObject({ ok: true });
    const { items } = (await look(mill, arwen.userId)).loot;
    expect(items).toMatchObject([{ id: lootId }]);
    expect(Math.abs(items[0].at[1])).toBeLessThan(200);
    expect(await send(mill, arwen.userId, { kind: "loot-take", actor: arwen.actor, lootId, quantity: 1 })).toMatchObject({ ok: true });
  });

  it("разом із єдиним «Входом» майстер дістає попередження", async () => {
    const mill = await createMill();
    const doors = await prisma.gameWorldNode.findMany({ where: { world: { sceneId: mill.sceneId }, doc: { path: ["use"], equals: "entrance" } } });
    const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, doors.map(({ nodeId, revision, doc }) => edit(nodeId, revision, { ...(doc as unknown as WorldNode), group: "Ворота" })), null);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision);
    expect(await send(mill, mill.gm.id, hide("Ворота", true))).toMatchObject({ ok: true, message: expect.stringContaining("Вхід") });
    expect(await send(mill, mill.gm.id, hide("Ворота", false))).not.toHaveProperty("message");
  });

  it("перейменування під час публікації схованого не відкриває", async () => {
    const mill = await createMill();
    await putNodes(mill, [WALL]);
    expect(await send(mill, mill.gm.id, hide("Засідка", true))).toMatchObject({ ok: true });
    const row = await prisma.gameWorldNode.findFirstOrThrow({ where: { nodeId: WALL.id } });
    const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(WALL.id, row.revision, { ...WALL, group: "Розбійники" })], null);
    if (!saved.ok) throw new Error(JSON.stringify(saved));
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
    expect(JSON.stringify(await look(mill, mill.player.id))).not.toContain("ambush-wall");
    expect((await look(mill, mill.gm.id)).hiddenGroups).toEqual([{ group: "Розбійники", count: 1 }]);
  });

  it("жива збірка поруч зі схованою групою її не відкриває", async () => {
    const mill = await createMill();
    await putNodes(mill, [WALL]);
    await send(mill, mill.gm.id, hide("Засідка", true));
    await place(mill, { ...barricade, at: [...FAR] });
    expect(await listSeenIds(mill, mill.player.id)).not.toContain("ambush-wall");
    await send(mill, mill.gm.id, hide("Засідка", false));
    expect(await listSeenIds(mill, mill.player.id)).toContain("ambush-wall");
  });

  it("у копії кампанії лишається схованою", async () => {
    const mill = await createMill();
    await putNodes(mill, [WALL]);
    await send(mill, mill.gm.id, hide("Засідка", true));
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const scene = await prisma.gameScene.findFirstOrThrow({ where: { sessionId: copied.value.id } });
    const seen = await look({ ...mill, sessionId: copied.value.id, sceneId: scene.id }, mill.gm.id);
    expect(seen.document!.nodes.map(({ id }) => id)).not.toContain("ambush-wall");
    expect(seen.hiddenGroups).toEqual([{ group: "Засідка", count: 1 }]);
  });
});

describe("час доби за столом", () => {
  const night = { kind: "hour" as const, hour: 23 };

  it("годину ставить лише майстер, її бачать усі, а нова година з редактора її замінює", async () => {
    const { mill } = await createTable();
    expect(await send(mill, mill.player.id, night)).toMatchObject({ ok: false });
    expect(await send(mill, mill.gm.id, night)).toMatchObject({ ok: true });
    expect((await look(mill, mill.player.id)).runtime.hour).toBe(23);
    expect(await send(mill, mill.gm.id, { kind: "hour", hour: null })).toMatchObject({ ok: true });
    expect((await look(mill, mill.player.id)).runtime).not.toHaveProperty("hour");

    await send(mill, mill.gm.id, night);
    const settings = { ...(await look(mill, mill.gm.id)).document!.settings, hour: 9 };
    const draft = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], settings, (await readWorld(mill)).settingsRevision);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, draft.ok ? draft.draftRevision : -1)).toMatchObject({ ok: true });
    expect((await readWorld(mill)).runtime).not.toHaveProperty("hour");
  });

  it("погоду ставить лише майстер, її бачать усі, а нова погода з редактора її замінює", async () => {
    const { mill } = await createTable();
    const clear = { kind: "weather" as const, weather: "clear" as const };
    expect(await send(mill, mill.player.id, clear)).toMatchObject({ ok: false });
    expect(await send(mill, mill.gm.id, clear)).toMatchObject({ ok: true });
    expect((await look(mill, mill.player.id)).runtime.weather).toBe("clear");

    const settings = { ...(await look(mill, mill.gm.id)).document!.settings, weather: "snow" as const };
    const draft = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], settings, (await readWorld(mill)).settingsRevision);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, draft.ok ? draft.draftRevision : -1)).toMatchObject({ ok: true });
    expect((await readWorld(mill)).runtime).not.toHaveProperty("weather");
  });
});
