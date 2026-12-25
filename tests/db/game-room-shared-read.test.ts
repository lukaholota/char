import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { GameRollVisibility } from "@/rules/game-roll";
import { disconnectDatabase, resetUserData } from "../user-data";
import { listQueries } from "./query-log";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { insertGameRollEvent, listEventsAfter } from "@/server/db/game-roll-events";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken, removeGameSessionMember, renameGameSession } from "@/server/db/game-sessions";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(resetUserData);
afterAll(disconnectDatabase);

const PLACE = { tokenX: 0.4, tokenY: 0.4 };

const createUser = (label: string) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@room.test`, name: `${label} Тестовий` } });

async function createPers(userId: number, name: string) {
  const [cls, race, background] = await Promise.all([
    prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } }),
    prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } }),
    prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } }),
  ]);
  const { persId } = await prisma.pers.create({ data: { userId, name, ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 10, maxHp: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } });
  return persId;
}

async function furnishScene(sessionId: number, gmId: number, name: string) {
  const { id: sceneId } = await prisma.gameScene.create({ data: { sessionId, name, mapImageKey: "library/maps/cavern.webp", gridColumns: 30 } });
  await prisma.gameMapCreature.createMany({
    data: [
      { gameSessionId: sessionId, gameSceneId: sceneId, creatureKey: "goblin", ruleset: "RULES_2014", number: 1, customName: `${name}: вартовий`, ...PLACE },
      { gameSessionId: sessionId, gameSceneId: sceneId, creatureKey: "wolf", ruleset: "RULES_2014", number: 1, customName: `${name}: засідка`, conditions: ["invisible"], ...PLACE },
    ],
  });
  await prisma.gameSceneDrawing.createMany({ data: [false, true].map((isHidden, sortOrder) => ({ sceneId, userId: gmId, color: "red", width: "medium", shape: "text", text: `${name}: ${isHidden ? "нотатка майстра" : "напис"}`, font: "plain", textEffect: "none", points: [[0.1, 0.1], [0.2, 0.2]], isHidden, sortOrder })) });
  return sceneId;
}

/// Гравець стоїть на спільній сцені, розвідник — на окремій; стороннього за столом немає.
async function createTable() {
  const [gm, player, scout, stranger] = await Promise.all(["gm", "player", "scout", "stranger"].map(createUser));
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  const { inviteToken } = (await findGameSessionView(sessionId, gm.id))!;
  for (const user of [player, scout]) {
    await joinGameSessionByToken(inviteToken!, user.id);
    await bindMemberPers(sessionId, user.id, await createPers(user.id, `Герой ${user.name}`));
  }
  const [hall, cellar] = [await furnishScene(sessionId, gm.id, "Зала"), await furnishScene(sessionId, gm.id, "Підвал")];
  await prisma.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: hall } });
  await prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, userId: scout.id }, data: { openSceneId: cellar } });
  return { sessionId, gm, player, scout, stranger, hall, cellar, inviteToken: inviteToken! };
}

async function say(sessionId: number, userId: number, label: string, visibility: GameRollVisibility) {
  const roll = { d20Mode: null, modeSources: [], groups: [{ sides: 6, values: [3] }], extra: [], bonus: 0, total: 3, check: null };
  const added = await insertGameRollEvent(sessionId, userId, { idempotencyKey: randomUUID(), visibility, source: "FREE", persId: null, label, roll, rolledAt: new Date(), target: null });
  if (!added.ok) throw new Error(added.error);
  return added.value.seq;
}

describe("Кімнату читають усі разом, а бачить кожен своє", () => {
  it("майстер, гравець, розвідник на іншій сцені й сторонній одночасно дістають лише те, на що мають право", async () => {
    const { sessionId, gm, player, scout, stranger, hall, cellar, inviteToken } = await createTable();
    const viewers = [gm, player, scout, stranger];
    const together = await Promise.all(viewers.map(({ id }) => findGameSessionView(sessionId, id)));
    const alone = [];
    for (const { id } of viewers) alone.push(await findGameSessionView(sessionId, id));
    expect(together).toEqual(alone);

    const [forGm, forPlayer, forScout, forStranger] = together;
    expect(forStranger).toBeNull();
    expect([forGm, forPlayer, forScout].map((view) => view!.viewedSceneId)).toEqual([hall, hall, cellar]);
    expect(forGm!.creatures.map(({ label }) => label)).toEqual(["Зала: вартовий", "Зала: засідка"]);
    expect(forGm!.inviteToken).toBe(inviteToken);

    const texts = together.map((view) => JSON.stringify(view));
    expect(texts[0]).toContain("Зала: нотатка майстра");
    expect(texts[1]).toContain("Зала: вартовий");
    expect(texts[1]).toContain("Зала: напис");
    expect(texts[2]).toContain("Підвал: вартовий");
    for (const secret of ["засідка", "нотатка майстра", inviteToken]) expect(texts[1] + texts[2]).not.toContain(secret);
    expect(texts[1]).not.toContain("Підвал");
    expect(texts[2]).not.toContain("Зала");
  });

  it("журнал, прочитаний разом, лишає приховане прихованим, а посторінковий догін нічого не губить", async () => {
    const { sessionId, gm, player, scout } = await createTable();
    await say(sessionId, player.id, "відкрито", "PUBLIC");
    for (let index = 0; index < 4; index += 1) await say(sessionId, gm.id, `за ширмою ${index}`, "GM");
    await say(sessionId, player.id, "наодинці", "SELF");
    await say(sessionId, scout.id, "майстрові", "GM");
    await say(sessionId, gm.id, "останній", "PUBLIC");
    const viewers = [{ userId: gm.id, isGm: true }, { userId: player.id, isGm: false }, { userId: scout.id, isGm: false }];
    const hidden = [0, 1, 2, 3].map((index) => `за ширмою ${index}`);
    const expected = [["відкрито", ...hidden, "майстрові", "останній"], ["відкрито", "наодинці", "останній"], ["відкрито", "майстрові", "останній"]];
    const together = await Promise.all(viewers.map((viewer) => listEventsAfter(sessionId, viewer, 0, 200)));
    expect(together.map((events) => events.map(({ label }) => label))).toEqual(expected);
  });

  it("вилучений учасник і назва кімнати: читання після запису бачить запис, хоч інше читання вже триває", async () => {
    const { sessionId, gm, player } = await createTable();
    const started = findGameSessionView(sessionId, gm.id);
    await renameGameSession(sessionId, gm.id, "Нова назва");
    await removeGameSessionMember(sessionId, gm.id, player.id);
    const [forGm, forPlayer] = await Promise.all([findGameSessionView(sessionId, gm.id), findGameSessionView(sessionId, player.id)]);
    expect(forGm!.name).toBe("Нова назва");
    expect(forPlayer).toBeNull();
    await started;
  });

  it("майстер сховав істоту й напис між читаннями двох гравців: хто читає після нього, їх уже не дістає", async () => {
    const { sessionId, gm, player, scout, hall } = await createTable();
    await prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, userId: scout.id }, data: { openSceneId: null } });
    const early = findGameSessionView(sessionId, player.id);
    await new Promise((resolve) => setTimeout(resolve, 1));
    await prisma.gameMapCreature.updateMany({ where: { gameSceneId: hall, creatureKey: "goblin" }, data: { conditions: ["invisible"] } });
    await prisma.gameSceneDrawing.updateMany({ where: { sceneId: hall }, data: { isHidden: true } });
    const [forScout, forPlayer, forGm] = (await Promise.all([scout, player, gm].map(({ id }) => findGameSessionView(sessionId, id)))).map((view) => JSON.stringify(view));
    for (const text of ["Зала: вартовий", "Зала: напис"]) {
      expect(forScout + forPlayer).not.toContain(text);
      expect(forGm).toContain(text);
    }
    await early;
  });

  it("троє глядачів коштують стільки ж запитів, скільки один", async () => {
    const { sessionId, gm, player, scout } = await createTable();
    const viewers = [gm, player, scout];
    await findGameSessionView(sessionId, gm.id);
    const one = await listQueries(() => findGameSessionView(sessionId, gm.id));
    const all = await listQueries(() => Promise.all(viewers.map(({ id }) => findGameSessionView(sessionId, id))));
    expect(all).toHaveLength(one.length);
  });
});
