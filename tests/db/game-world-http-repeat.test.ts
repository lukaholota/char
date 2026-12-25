import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));
/// Гонки тут — як між двома процесами сервера: черга лише в памʼяті одного, тож захищати мусить база.
vi.mock("@/server/db/game-world-queue", () => ({ createQueue: () => (_sceneId: number, run: () => unknown) => run() }));
/// Межа 30 команд за 10 с спільна для всіх кроків; її саму перевіряє інший тест.
vi.mock("@/server/game-sessions/game-session-limits", async (load) => ({ ...(await load<object>()), tryTakeWorldCommandSlot: () => true }));

import type { WorldCue } from "@/rules/world3d/cue";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { buildWallVolume, findWall } from "@/rules/world3d/spells/wall-forms";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { buildMove, look, resetWorlds, type Draftless, type Mill } from "./game-world-setup";
import { createTable, findWeapon, HERE, placeLoot, type Hero } from "./game-world-table";
import { buildRoll, openTab, post, postRoll, readJournal, readReply, type HttpReply } from "./world-http-setup";

vi.setConfig({ testTimeout: 120_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

type Command = Draftless<WorldCommand>;
const WALL_OF_FIRE: SpellVolume = { ...buildWallVolume(findWall("RULES_2014", "wall-of-fire")!.forms[0], [[-18_000, 0, 8000], [-12_000, 0, 8000]]), side: 1 };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/// Усе, що команда могла б подвоїти.
const readState = () => Promise.all([
  prisma.gameWorld.findMany({ orderBy: { id: "asc" } }), prisma.gameWorldActor.findMany({ orderBy: { id: "asc" } }),
  prisma.gameWorldLoot.findMany({ orderBy: { id: "asc" } }), prisma.gameWorldLootRequest.findMany({ orderBy: { id: "asc" } }),
  prisma.gameWorldZone.findMany({ orderBy: { id: "asc" } }), prisma.gameWorldReceipt.findMany({ orderBy: { commandId: "asc" } }),
  prisma.persWeapon.findMany({ orderBy: { persWeaponId: "asc" } }), prisma.gameRollEvent.findMany({ orderBy: { seq: "asc" } }),
]);
const countSwords = ({ persId }: Hero) => prisma.persWeapon.count({ where: { persId } });
const findNewest = async (kind: "gameWorldLoot" | "gameWorldLootRequest" | "gameWorldZone") => (await (prisma[kind] as typeof prisma.gameWorldZone).findFirstOrThrow({ orderBy: { id: "desc" }, select: { id: true } })).id;
const take = (hero: Hero, lootId: number): Command => ({ kind: "loot-take", actor: hero.actor, lootId, quantity: 1 });
const listSeqs = async (mill: Mill, userId: number) => (JSON.parse((await readJournal(mill, userId)).text) as { events: { seq: number }[] }).events.map(({ seq }) => seq);

async function buildSteps(mill: Mill, arwen: Hero, borin: Hero): Promise<[number, () => Promise<Command> | Command][]> {
  const gm = mill.gm.id;
  const sword = await findWeapon("LONGSWORD");
  const fire = await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName: "Wall of Fire", ruleset: "RULES_2014" } } });
  const moonbeam = await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName: "Moonbeam", ruleset: "RULES_2014" } } });
  await prisma.persSpell.createMany({ data: [fire, moonbeam].map(({ spellId }) => ({ persId: arwen.persId, learnedAtLevel: 3, spellId })) });
  const worldCue: WorldCue = { sceneId: mill.sceneId, from: `hero:${arwen.memberId}`, spell: "Wall of Fire", volume: WALL_OF_FIRE, ruleset: "RULES_2014" };
  const draft = buildRoll("Стіна вогню — шкода", "PUBLIC");
  const roll = { ...draft, source: "CHARACTER", persId: arwen.persId, roll: { ...draft.roll, worldCue } };
  expect((await postRoll(mill, arwen.userId, roll)).status).toBe(200);
  const held = async (hero: Hero) => ({ kind: "weapon" as const, id: (await prisma.persWeapon.findFirstOrThrow({ where: { persId: hero.persId } })).persWeaponId });
  return [
    [gm, () => ({ kind: "loot-place", at: [...HERE], nodeId: null, item: sword, look: "weapon", chargesLeft: null, quantity: 1, disguise: "", isHidden: false, isUnidentified: false, needsApproval: false, allowed: [] })],
    [gm, async () => ({ kind: "loot-change", lootId: await findNewest("gameWorldLoot"), change: { needsApproval: true } })],
    [arwen.userId, async () => take(arwen, await findNewest("gameWorldLoot"))],
    [gm, async () => ({ kind: "loot-answer", requestId: await findNewest("gameWorldLootRequest"), isAccepted: true })],
    [arwen.userId, async () => ({ kind: "loot-drop", actor: arwen.actor, item: await held(arwen), quantity: 1, nodeId: null })],
    [arwen.userId, async () => take(arwen, await findNewest("gameWorldLoot"))],
    [arwen.userId, async () => ({ kind: "loot-give", actor: arwen.actor, item: await held(arwen), quantity: 1, toMemberId: borin.memberId })],
    [borin.userId, async () => ({ kind: "loot-answer", requestId: await findNewest("gameWorldLootRequest"), isAccepted: true })],
    [borin.userId, async () => ({ kind: "loot-drop", actor: borin.actor, item: await held(borin), quantity: 1, nodeId: null })],
    [gm, async () => ({ kind: "loot-remove", lootId: await findNewest("gameWorldLoot") })],
    [arwen.userId, () => ({ kind: "zone-cast", actor: arwen.actor, spell: "wall-of-fire", volume: WALL_OF_FIRE, rollKey: roll.idempotencyKey })],
    [gm, async () => ({ kind: "zone-show", zoneId: await findNewest("gameWorldZone"), isShown: false })],
    [gm, async () => ({ kind: "zone-remove", zoneId: await findNewest("gameWorldZone") })],
    [arwen.userId, () => ({ kind: "zone-cast", actor: arwen.actor, spell: "moonbeam", volume: { shape: "cylinder", origin: [-15_000, 0, 8000], sizeFeet: 5, heightFeet: 40 }, rollKey: null })],
    [arwen.userId, async () => ({ kind: "zone-move", zoneId: await findNewest("gameWorldZone"), goal: [-15_000, 0, 10_000] })],
    [gm, async () => ({ kind: "zone-remove", zoneId: await findNewest("gameWorldZone") })],
    [arwen.userId, () => buildMove(mill, arwen.userId, [HERE[0] - 1500, 0, HERE[2]])],
  ];
}

describe("T10: повтор, обрив і друга вкладка через справжні маршрути", () => {
  it("кожна команда здобичі, зон і руху виконується один раз: і після відповіді, і коли повтор випередив квитанцію", async () => {
    const { mill, arwen, borin } = await createTable();
    for (const [userId, build] of await buildSteps(mill, arwen, borin)) {
      const [command, commandId] = [await build(), randomUUID()];
      const sendIt = () => post(mill, userId, command, commandId);
      const done: { reply?: HttpReply; state?: unknown } = {};
      /// Повтор уже спитав про квитанцію й не знайшов її; саме тоді перший запит записується.
      const race = vi.spyOn(prisma.gameWorldReceipt, "findUnique").mockImplementationOnce((async () => {
        done.reply = await sendIt();
        done.state = await readState();
        return null;
      }) as never);
      const ahead = await sendIt();
      race.mockRestore();
      const reply = readReply(done.reply!);
      expect(reply, command.kind).toMatchObject({ ok: true, commandId });
      for (const repeat of [ahead, ...(await Promise.all([sendIt(), sendIt()]))]) expect(readReply(repeat), command.kind).toEqual(reply);
      expect(await readState(), command.kind).toEqual(done.state);
    }
    expect([await countSwords(arwen), await countSwords(borin), await prisma.gameWorldLoot.count(), await prisma.gameWorldZone.count()]).toEqual([0, 0, 0, 0]);
  });

  it("той самий ключ з іншим наміром нічого не виконує", async () => {
    const { mill, arwen } = await createTable();
    const sword = await findWeapon("LONGSWORD");
    const [one, two] = [await placeLoot(mill, sword), await placeLoot(mill, sword)];
    const commandId = randomUUID();
    expect(readReply(await post(mill, arwen.userId, take(arwen, one), commandId))).toMatchObject({ ok: true });
    expect(readReply(await post(mill, arwen.userId, take(arwen, two), commandId))).toMatchObject({ ok: false, reason: "invalid" });
    expect(await countSwords(arwen)).toBe(1);
  });

  it("обрив після прийняття: повторне підключення приносить лише пропущене, а повтор команди — ту саму відповідь", async () => {
    const { mill, arwen, borin } = await createTable();
    const lootId = await placeLoot(mill, await findWeapon("LONGSWORD"));
    const tab = await openTab(mill, arwen.userId);
    await postRoll(mill, borin.userId, buildRoll("до обриву", "PUBLIC"));
    await vi.waitFor(() => expect(tab.listRolls()).toHaveLength(1), 10_000);
    const cursor = tab.listRolls().at(-1)!.seq;

    const commandId = randomUUID();
    tab.close();
    const accepted = readReply(await post(mill, arwen.userId, take(arwen, lootId), commandId));
    expect(accepted).toMatchObject({ ok: true });
    const missed = [buildRoll("під час обриву 1", "PUBLIC"), buildRoll("чуже", "SELF"), buildRoll("під час обриву 2", "PUBLIC")];
    for (const roll of missed) await postRoll(mill, borin.userId, roll);

    const back = await openTab(mill, arwen.userId, cursor);
    expect(back.listRolls().map(({ label }) => label)).toEqual(["під час обриву 1", "під час обриву 2"]);
    expect(JSON.parse(back.heard.find(({ event }) => event === "ready")!.data)).toEqual({ hasOlder: null, isFresh: false });
    expect(readReply(await post(mill, arwen.userId, take(arwen, lootId), commandId))).toEqual(accepted);
    expect([await countSwords(arwen), (await look(mill, arwen.userId)).loot.items]).toEqual([1, []]);
    expect([...tab.listRolls(), ...back.listRolls()].map(({ seq }) => seq)).toEqual(await listSeqs(mill, arwen.userId));

    const before = back.count("world");
    await placeLoot(mill, await findWeapon("LONGSWORD"));
    await vi.waitFor(() => expect(back.count("world")).toBeGreaterThan(before), 10_000);
    back.close();
  });

  it("дві вкладки й зайнятий на 500 мс стіл: меч один, кидок один, обидві вкладки чують усе", async () => {
    const { mill, arwen } = await createTable();
    const lootId = await placeLoot(mill, await findWeapon("LONGSWORD"));
    const tabs = await Promise.all([openTab(mill, arwen.userId), openTab(mill, arwen.userId)]);
    const heardBefore = tabs.map((tab) => tab.count("world"));
    let isHeld = false;
    const slow = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT world_id FROM game_world FOR UPDATE`;
      isHeld = true;
      await wait(500);
    });
    await vi.waitFor(() => expect(isHeld).toBe(true));
    const [first, second] = [randomUUID(), randomUUID()];
    const replies = await Promise.all([first, first, second, second].map((commandId) => post(mill, arwen.userId, take(arwen, lootId), commandId)));
    await slow;
    const verdicts = replies.map((reply) => readReply(reply).ok);
    expect([verdicts[0], verdicts[2]].filter(Boolean)).toHaveLength(1);
    expect([replies[1], replies[3]].map(readReply)).toEqual([replies[0], replies[2]].map(readReply));
    expect([await countSwords(arwen), await prisma.gameWorldLoot.count()]).toEqual([1, 0]);

    const roll = buildRoll("удар", "PUBLIC");
    const rolls = await Promise.all([roll, roll, roll].map((draft) => postRoll(mill, arwen.userId, draft)));
    expect(new Set(rolls.map(({ status, text }) => `${status} ${text}`)).size).toBe(1);
    await postRoll(mill, arwen.userId, buildRoll("кінець", "PUBLIC"));
    for (const [index, tab] of tabs.entries()) {
      await vi.waitFor(() => expect(tab.listRolls().map(({ label }) => label)).toEqual(["удар", "кінець"]), 10_000);
      await vi.waitFor(() => expect(tab.count("world")).toBeGreaterThan(heardBefore[index]), 10_000);
      tab.close();
    }
    expect(await listSeqs(mill, arwen.userId)).toHaveLength(2);
  });
});
