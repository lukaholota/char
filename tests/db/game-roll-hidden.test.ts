import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { EMPTY_GAME_ROLL, type GameRoll } from "@/rules/game-roll";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: async () => undefined, deleteMediaObject: async () => undefined }));

import { changeCreatureConditions } from "@/server/db/game-conditions";
import { addMapCreatures, moveMapCreature, setMapCreatureController } from "@/server/db/game-map-creatures";
import { cancelGameRoll, confirmRollDamage, insertGameRollEvent, listEventsAfter, type GameRollDraft } from "@/server/db/game-roll-events";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { createGameScene } from "@/server/db/game-scenes";
import { setActiveSceneMap } from "./game-scene-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const NAME = "Вовкулака";
const FIRE_SAVE = { ability: "DEX", damageType: "fire", isHalfOnSave: true, condition: null } as const;
const buildRoll = (total: number, sides = 6): GameRoll => ({ d20Mode: sides === 20 ? "NORMAL" : null, modeSources: [], groups: [{ sides, values: [total] }], extra: [], bonus: 0, total, check: null });

function buildDraft(overrides: Partial<GameRollDraft> = {}): GameRollDraft {
  return { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "FREE", persId: null, label: "Шкода", roll: buildRoll(3), rolledAt: new Date(), target: null, ...overrides };
}

async function createTable({ isDamageConfirmedByGm = false } = {}) {
  const [cls, race, background] = await Promise.all([
    prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } }),
    prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } }),
    prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } }),
  ]);
  const createUser = (label: string) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@hidden.test`, name: label } });
  const [gm, player, other] = [await createUser("gm"), await createUser("player"), await createUser("other")];
  const created = await createGameSession(gm.id, "Ліс");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  const inviteToken = (await findGameSessionView(sessionId, gm.id))!.inviteToken!;
  const persIds: number[] = [];
  for (const user of [player, other]) {
    const pers = await prisma.pers.create({ data: { userId: user.id, name: `Герой ${user.name}`, ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 40, maxHp: 40, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
    await joinGameSessionByToken(inviteToken, user.id);
    await bindMemberPers(sessionId, user.id, pers.persId);
    persIds.push(pers.persId);
  }
  const map = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  await setActiveSceneMap(sessionId, gm.id, new Blob([new Uint8Array(map)], { type: "image/png" }));
  await prisma.gameSession.update({ where: { id: sessionId }, data: { houseRules: { isDamageConfirmedByGm } } });
  const viewers = { gm: { userId: gm.id, isGm: true }, player: { userId: player.id, isGm: false }, other: { userId: other.id, isGm: false } };
  return { sessionId, gm, player, other, persId: persIds[0], viewers };
}

type Table = Awaited<ReturnType<typeof createTable>>;

async function placeCreature({ sessionId, gm }: Table, customName: string) {
  await addMapCreatures(sessionId, gm.id, { creatureKey: "goblin", ruleset: "RULES_2014", count: 1, customName });
  const { id } = (await findGameSessionView(sessionId, gm.id))!.creatures.slice(-1)[0];
  await moveMapCreature(sessionId, gm.id, id, { x: 0.4, y: 0.4 });
  await prisma.gameMapCreature.update({ where: { id }, data: { hpMax: 30, hpCurrent: 30 } });
  return id;
}

const toggleInvisible = ({ sessionId, gm }: Table, creatureId: number, isActive = true) => changeCreatureConditions(sessionId, gm.id, creatureId, { kind: "toggle", condition: "invisible", isActive });
const readHitPoints = async (id: number) => (await prisma.gameMapCreature.findUniqueOrThrow({ where: { id }, select: { hpCurrent: true } })).hpCurrent;

async function insertEvent(sessionId: number, userId: number, draft: GameRollDraft) {
  const inserted = await insertGameRollEvent(sessionId, userId, draft);
  if (!inserted.ok) throw new Error(inserted.error);
  return inserted.value;
}

async function readJournal({ sessionId, viewers }: Table, viewer: keyof Table["viewers"]) {
  const events = await listEventsAfter(sessionId, viewers[viewer], 0, 50);
  return events.map(({ label, target, saves, fromCreatureId }) => ({ label, target: target?.name ?? null, damage: target?.damage ?? null, saves: saves?.rows.map((row) => row.name) ?? null, from: fromCreatureId ?? null }));
}

/// Удар істоти, удар по ній, зона по ній і герою, скасування удару істоти.
async function playRound(table: Table, creatureId: number) {
  const { sessionId, gm, persId } = table;
  const strike = await insertEvent(sessionId, gm.id, buildDraft({ label: `${NAME} · Укус`, fromCreatureId: creatureId, heroTarget: { persId, kind: "damage" } }));
  await insertEvent(sessionId, gm.id, buildDraft({ label: "Меч", target: { creatureId, kind: "damage" } }));
  await insertEvent(sessionId, gm.id, buildDraft({ label: "Вибух", saves: { creatureIds: [creatureId], persIds: [persId], dc: 30, effect: FIRE_SAVE, spell: null } as never }));
  await cancelGameRoll(sessionId, gm.id, strike.seq);
}

describe("журнал про істоту, яку гравець бачить", () => {
  it("гравець і майстер читають однаково: назву, ціль, рядок ряткидка, скасування", async () => {
    const table = await createTable();
    const wolf = await placeCreature(table, NAME);
    await playRound(table, wolf);

    const journal = await readJournal(table, "player");
    expect(journal).toMatchObject([
      { label: `${NAME} · Укус`, target: null, saves: null, from: wolf },
      { label: "Меч", damage: 3, saves: null, from: null },
      { label: "Вибух", target: null, from: null },
      { label: `Скасовано: ${NAME} · Укус`, target: null, saves: null, from: null },
    ]);
    expect(journal[1].target).toContain(NAME);
    expect(journal[2].saves).toEqual([expect.stringContaining(NAME), "Герой player"]);
    expect(await readJournal(table, "gm")).toEqual(journal);
  });
});

describe("журнал про невидиму істоту", () => {
  it("гравець не дізнається ні назви, ні цілі, ні рядка ряткидка; майстер бачить усе, і поява істоти давнього не розкриває", async () => {
    const table = await createTable();
    const wolf = await placeCreature(table, NAME);
    await toggleInvisible(table, wolf);
    await playRound(table, wolf);
    await toggleInvisible(table, wolf, false);

    const hidden = [
      { label: "Укус", target: null, damage: null, saves: null, from: null },
      { label: "Меч", target: null, damage: null, saves: null, from: null },
      { label: "Вибух", target: null, damage: null, saves: ["Герой player"], from: null },
      { label: "Скасовано: Укус", target: null, damage: null, saves: null, from: null },
    ];
    expect(await readJournal(table, "player")).toEqual(hidden);
    expect(JSON.stringify(await listEventsAfter(table.sessionId, table.viewers.player, 0, 50))).not.toContain(NAME);
    expect(await readJournal(table, "gm")).toMatchObject([{ label: `${NAME} · Укус`, from: wolf }, { target: expect.stringContaining(NAME), damage: 3 }, { saves: ["Герой player", expect.stringContaining(NAME)] }, { label: `Скасовано: ${NAME} · Укус` }]);
  });

  it("назва з « · » чи «: » усередині не просочується ні в удар, ні в скасування — і з номером копії теж", async () => {
    const table = await createTable();
    const name = "Рада: Тінь · Ворон";
    await placeCreature(table, name);
    const raven = await placeCreature(table, name);
    await toggleInvisible(table, raven);
    const strike = await insertEvent(table.sessionId, table.gm.id, buildDraft({ label: `${name} 2 · Дзьоб`, fromCreatureId: raven }));
    await cancelGameRoll(table.sessionId, table.gm.id, strike.seq);

    expect((await readJournal(table, "player")).map(({ label }) => label)).toEqual(["Дзьоб", "Скасовано: Дзьоб"]);
    expect(JSON.stringify(await listEventsAfter(table.sessionId, table.viewers.gm, 0, 50))).not.toContain("hiddenRoller");
    expect((await readJournal(table, "gm")).map(({ label }) => label)).toEqual([`${name} 2 · Дзьоб`, `Скасовано: ${name} 2 · Дзьоб`]);
  });

  it("лист упізнає свою шкоду за тим самим номером рядка, хоч істоту сховано", async () => {
    const table = await createTable();
    const wolf = await placeCreature(table, NAME);
    await toggleInvisible(table, wolf);
    await playRound(table, wolf);

    const findRow = async (viewer: "gm" | "player") => (await listEventsAfter(table.sessionId, table.viewers[viewer], 0, 50))[2].saves!.rows.findIndex((row) => row.persId === table.persId);
    expect(await findRow("player")).toBe(await findRow("gm"));
  });

  it("гравець цілить за її id — відповідь і наслідок такі самі, як для неіснуючої", async () => {
    const table = await createTable();
    const { sessionId, player, persId } = table;
    const wolf = await placeCreature(table, NAME);
    await toggleInvisible(table, wolf);
    const aim = async (creatureId: number, overrides: Partial<GameRollDraft>) => {
      const { seq: _seq, rolledAt: _rolledAt, createdAt: _createdAt, ...answer } = await insertEvent(sessionId, player.id, buildDraft({ source: "CHARACTER", persId, ...overrides, ...(overrides.saves ? { saves: { ...overrides.saves, creatureIds: [creatureId] } } : { target: { creatureId, kind: overrides.target!.kind } }) }));
      return answer;
    };
    const attempts: Partial<GameRollDraft>[] = [
      { label: "Меч", roll: buildRoll(18, 20), target: { creatureId: 0, kind: "attack" } },
      { label: "Меч", target: { creatureId: 0, kind: "damage" } },
      { label: "Вибух", saves: { creatureIds: [], persIds: [], dc: 15, effect: FIRE_SAVE, spell: null } as never },
    ];
    for (const attempt of attempts) expect(await aim(wolf, attempt)).toEqual(await aim(wolf + 100_000, attempt));
    expect(await readHitPoints(wolf)).toBe(30);
  });

  it("невидима істота іншої кімнати для гравця теж не існує", async () => {
    const [table, stranger] = [await createTable(), await createTable()];
    const wolf = await placeCreature(stranger, NAME);
    const aim = () => insertGameRollEvent(table.sessionId, table.player.id, buildDraft({ source: "CHARACTER", persId: table.persId, target: { creatureId: wolf, kind: "damage" } }));
    expect(await aim()).toEqual({ ok: false, error: "bad_target" });
    await toggleInvisible(stranger, wolf);
    expect(await aim()).toMatchObject({ ok: true, value: { target: null } });
  });

  it("свого невидимого фамільяра гравець бачить у журналі, решта столу — ні", async () => {
    const table = await createTable();
    const { sessionId, gm, player } = table;
    const familiar = await placeCreature(table, NAME);
    const member = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId: player.id } });
    await setMapCreatureController(sessionId, gm.id, familiar, member.id);
    await toggleInvisible(table, familiar);
    await insertEvent(sessionId, player.id, buildDraft({ label: `${NAME} · Укус`, fromCreatureId: familiar }));
    await insertEvent(sessionId, gm.id, buildDraft({ label: "Меч", target: { creatureId: familiar, kind: "damage" } }));

    expect(await readJournal(table, "player")).toMatchObject([{ label: `${NAME} · Укус`, from: familiar }, { target: expect.stringContaining(NAME), damage: 3 }]);
    expect(await readJournal(table, "other")).toEqual([{ label: "Укус", target: null, damage: null, saves: null, from: null }, { label: "Меч", target: null, damage: null, saves: null, from: null }]);
  });

  it("підтверджена майстром шкода невидимого фамільяра не називає його решті столу", async () => {
    const table = await createTable({ isDamageConfirmedByGm: true });
    const { sessionId, gm, player } = table;
    const [familiar, enemy] = [await placeCreature(table, NAME), await placeCreature(table, "Крук")];
    const member = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId: player.id } });
    await setMapCreatureController(sessionId, gm.id, familiar, member.id);
    await toggleInvisible(table, familiar);
    const strike = await insertEvent(sessionId, player.id, buildDraft({ label: `${NAME} · Укус`, fromCreatureId: familiar, target: { creatureId: enemy, kind: "damage" } }));
    expect(strike.damageReview?.isPending).toBe(true);
    expect(await confirmRollDamage(sessionId, gm.id, strike.seq, [{ amount: 3, defense: null }])).toMatchObject({ ok: true });

    const readLabels = async (viewer: "player" | "other") => (await readJournal(table, viewer)).map(({ label }) => label);
    expect(await readLabels("player")).toEqual([`${NAME} · Укус`, `Підтверджено: ${NAME} · Укус`]);
    expect(await readLabels("other")).toEqual(["Укус", "Підтверджено: Укус"]);
  });

  it("події, записані до позначок, читаються як раніше", async () => {
    const table = await createTable();
    const wolf = await placeCreature(table, NAME);
    await toggleInvisible(table, wolf);
    await playRound(table, wolf);
    await prisma.$executeRaw`UPDATE game_roll_event SET roll = (roll - 'hiddenTarget' - 'hiddenRoller' - 'fromCreature') #- '{saves,rows,1,hidden}'`;

    expect(await readJournal(table, "player")).toMatchObject([{ label: `${NAME} · Укус` }, { target: expect.stringContaining(NAME) }, { saves: ["Герой player", expect.stringContaining(NAME)] }, { label: `Скасовано: ${NAME} · Укус` }]);
  });
});

describe("гравець називає нападника сам", () => {
  const LABEL = "Раз · Два";
  const cueFrom = (from: string) => ({ ...buildRoll(3), worldCue: { sceneId: 1, from, spell: null, volume: null } });

  async function placeOffScene(table: Table) {
    const { sessionId, gm } = table;
    const map = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
    const closed = await createGameScene(sessionId, gm.id, "Засідка", { kind: "upload", file: new Blob([new Uint8Array(map)], { type: "image/png" }) });
    if (!closed.ok) throw new Error(closed.error);
    const id = await placeCreature(table, "Засідник");
    await prisma.gameMapCreature.update({ where: { id }, data: { scene: { connect: { id: closed.value.id } } } });
    return id;
  }

  async function sendRoll({ sessionId, player }: Table, draft: GameRollDraft) {
    const { seq, createdAt, rolledAt, ...answer } = await insertEvent(sessionId, player.id, draft);
    const { label, roll } = await prisma.gameRollEvent.findFirstOrThrow({ where: { gameSessionId: sessionId, seq }, select: { label: true, roll: true } });
    return { answer, stored: { label, roll }, times: [createdAt, rolledAt] };
  }

  it("чужа видима, невидима, неіснуюча й істота закритої сцени дають ту саму відповідь і той самий запис", async () => {
    const table = await createTable();
    const seen = await placeCreature(table, NAME);
    const unseen = await placeCreature(table, "Привид");
    await toggleInvisible(table, unseen);
    const offScene = await placeOffScene(table);
    const honest = await sendRoll(table, buildDraft({ label: LABEL, roll: { ...buildRoll(3), worldCue: { sceneId: 1, from: null, spell: null, volume: null } } }));
    expect(honest).toMatchObject({ answer: { label: LABEL }, stored: { label: LABEL } });
    expect(honest.answer).not.toHaveProperty("fromCreatureId");

    for (const creatureId of [seen, unseen, 999_999, offScene]) {
      const draft = buildDraft({ label: LABEL, fromCreatureId: creatureId, roll: cueFrom(`creature:${creatureId}`) });
      const first = await sendRoll(table, draft);
      expect(first.answer).toEqual(honest.answer);
      expect(first.stored).toEqual(honest.stored);
      expect(await sendRoll(table, { ...draft, fromCreatureId: seen, roll: cueFrom(`creature:${seen}`) })).toEqual(first);
      const strike = buildDraft({ label: LABEL, fromCreatureId: creatureId, target: { creatureId: seen, kind: "damage" } });
      expect(await insertGameRollEvent(table.sessionId, table.player.id, strike)).toEqual({ ok: false, error: "forbidden" });
    }
    expect(await readHitPoints(seen)).toBe(30);
  });

  it("передана істота й свій герой лишаються нападниками, чужий герой — ні; майстер кидає за будь-кого", async () => {
    const table = await createTable();
    const { sessionId, gm, player, other } = table;
    const findHeroId = async (userId: number) => (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId }, select: { id: true } })).id;
    const [ownHero, otherHero] = [await findHeroId(player.id), await findHeroId(other.id)];
    const familiar = await placeCreature(table, "Сова");
    const wolf = await placeCreature(table, NAME);
    expect(await setMapCreatureController(sessionId, gm.id, familiar, ownHero)).toEqual({ ok: true, value: null });

    const readRoller = async (userId: number, from: string, fromCreatureId?: number) => {
      const event = await insertEvent(sessionId, userId, buildDraft({ label: LABEL, fromCreatureId, roll: cueFrom(from) }));
      return [event.fromCreatureId ?? null, event.roll?.worldCue?.from ?? null, event.label];
    };
    expect(await readRoller(player.id, `creature:${familiar}`, familiar)).toEqual([familiar, `creature:${familiar}`, LABEL]);
    expect(await readRoller(player.id, `creature:${wolf}`, familiar)).toEqual([familiar, null, LABEL]);
    expect(await readRoller(player.id, `hero:${ownHero}`)).toEqual([null, `hero:${ownHero}`, LABEL]);
    expect(await readRoller(player.id, `hero:${otherHero}`)).toEqual([null, null, LABEL]);
    expect(await readRoller(gm.id, `creature:${wolf}`, wolf)).toEqual([wolf, `creature:${wolf}`, LABEL]);
    expect(await readRoller(gm.id, `hero:${otherHero}`)).toEqual([null, `hero:${otherHero}`, LABEL]);
  });
});

describe("чари без кидка з ціллю", () => {
  const readSceneId = async ({ sessionId, gm }: Table) => (await findGameSessionView(sessionId, gm.id))!.activeSceneId!;

  async function buildCast(table: Table, overrides: Partial<GameRollDraft> = {}) {
    const worldCue = { sceneId: await readSceneId(table), from: null, spell: "Hold Person", volume: null };
    return buildDraft({ label: `${NAME} · Hold Person`, roll: { ...EMPTY_GAME_ROLL, worldCue }, ...overrides });
  }

  async function readCasts({ sessionId, viewers }: Table, viewer: keyof Table["viewers"]) {
    const events = await listEventsAfter(sessionId, viewers[viewer], 0, 50);
    return events.map(({ label, castTargets, fromCreatureId }) => ({ label, targets: castTargets ?? [], from: fromCreatureId ?? null }));
  }

  it("видимі істота й герой доходять усім; зниклий, чужий і невидимий авторові — не записуються", async () => {
    const table = await createTable();
    const { sessionId, player, other, persId } = table;
    const wolf = await placeCreature(table, NAME);
    const ghost = await placeCreature(table, "Привид");
    await toggleInvisible(table, ghost);
    const otherPersId = (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId: other.id } })).persId!;

    const event = await insertEvent(sessionId, player.id, await buildCast(table, { source: "CHARACTER", persId, castTargets: { creatureIds: [wolf, ghost, 999_999], persIds: [otherPersId, 999_999] } }));

    expect(event.castTargets).toEqual([{ creatureId: wolf }, { persId: otherPersId }]);
    expect(await readCasts(table, "gm")).toEqual(await readCasts(table, "player"));
    const stored = await prisma.gameRollEvent.findFirstOrThrow({ where: { gameSessionId: sessionId }, select: { roll: true } });
    expect(JSON.stringify(stored.roll)).not.toContain(`"creatureId":${ghost}`);
  });

  it("невидимі ціль і нападника гравець не отримує ні номером, ні назвою — і після появи теж", async () => {
    const table = await createTable();
    const { sessionId, gm, persId } = table;
    const wolf = await placeCreature(table, NAME);
    const goblin = await placeCreature(table, "Гоблін");
    await toggleInvisible(table, wolf);

    await insertEvent(sessionId, gm.id, await buildCast(table, { label: "Чари", castTargets: { creatureIds: [wolf, goblin], persIds: [] } }));
    await insertEvent(sessionId, gm.id, await buildCast(table, { fromCreatureId: wolf, castTargets: { creatureIds: [], persIds: [persId] } }));
    await toggleInvisible(table, wolf, false);

    expect(await readCasts(table, "player")).toEqual([
      { label: "Чари", targets: [{ creatureId: goblin }], from: null },
      { label: "Hold Person", targets: [{ persId }], from: null },
    ]);
    expect(JSON.stringify(await listEventsAfter(sessionId, table.viewers.player, 0, 50))).not.toMatch(new RegExp(`${NAME}|creature:${wolf}|"creatureId":${wolf}\\b`));
    expect(await readCasts(table, "gm")).toEqual([
      { label: "Чари", targets: [{ creatureId: wolf }, { creatureId: goblin }], from: null },
      { label: `${NAME} · Hold Person`, targets: [{ persId }], from: wolf },
    ]);
  });

  it("за істоту зі статблоку чаклує майстер і той, кому її передали; за чужу й неіснуючу — відмова", async () => {
    const table = await createTable();
    const { sessionId, gm, player } = table;
    const familiar = await placeCreature(table, "Сова");
    const wolf = await placeCreature(table, NAME);
    const ownHero = (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, userId: player.id } })).id;
    expect(await setMapCreatureController(sessionId, gm.id, familiar, ownHero)).toEqual({ ok: true, value: null });

    for (const fromCreatureId of [wolf, 999_999]) {
      expect(await insertGameRollEvent(sessionId, player.id, await buildCast(table, { fromCreatureId }))).toEqual({ ok: false, error: "forbidden" });
    }
    const event = await insertEvent(sessionId, player.id, await buildCast(table, { fromCreatureId: familiar, castTargets: { creatureIds: [wolf], persIds: [] } }));
    expect(event).toMatchObject({ fromCreatureId: familiar, castTargets: [{ creatureId: wolf }] });
  });

  it("чари по істоті сцени, яку бачить лише майстер, гравцям не видно", async () => {
    const table = await createTable();
    const { sessionId, gm } = table;
    const map = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
    const closed = await createGameScene(sessionId, gm.id, "Засідка", { kind: "upload", file: new Blob([new Uint8Array(map)], { type: "image/png" }) });
    if (!closed.ok) throw new Error(closed.error);
    const lurker = await placeCreature(table, "Засідник");
    await prisma.gameMapCreature.update({ where: { id: lurker }, data: { scene: { connect: { id: closed.value.id } } } });
    await prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, userId: gm.id }, data: { openSceneId: closed.value.id } });

    const event = await insertEvent(sessionId, gm.id, await buildCast(table, { castTargets: { creatureIds: [lurker], persIds: [] } }));

    expect(event.visibility).toBe("GM");
    const onSelf = await insertEvent(sessionId, gm.id, await buildCast(table, { fromCreatureId: lurker }));
    expect(onSelf.visibility).toBe("GM");
    expect(await readCasts(table, "player")).toEqual([]);
  });
});
