import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { shortenSpellName } from "@/lib/logic/spell-name";
import type { AreaPlacement } from "@/rules/game-areas";
import { backgroundByName, classByName, raceByName } from "../helpers/seed-lookup";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { createGameScene } from "@/server/db/game-scenes";
import { saveSceneArea } from "@/server/db/game-scene-tools";
import { createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { changeConcentration, endPersEffectsAfterRest } from "@/server/db/pers-effect-change";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const createUser = (label: string) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@areas.test`, name: label } });

async function createHero(userId: number) {
  const [cls, race, background] = await Promise.all([classByName("WIZARD_2024"), raceByName("HUMAN_2024"), backgroundByName("ACOLYTE")]);
  const pers = await prisma.pers.create({
    data: { userId, name: "Чарівник", ruleset: "RULES_2024", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, level: 5, currentHp: 30, maxHp: 30, str: 10, dex: 16, con: 14, int: 18, wis: 12, cha: 10 },
  });
  return pers.persId;
}

const findSpell = async (engName: string) => {
  const spell = await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName, ruleset: "RULES_2024" } }, select: { spellId: true, name: true } });
  return { spellId: spell.spellId, label: shortenSpellName(spell.name) };
};

const buildArea = (label: string): AreaPlacement => ({ shape: "circle", sizeFeet: 20, origin: { x: 0.4, y: 0.6 }, angle: 0, label });

async function createTable() {
  const [gm, player] = await Promise.all([createUser("gm"), createUser("player")]);
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  const persId = await createHero(player.id);
  await prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, userId: player.id }, data: { persId } });
  const scene = await createGameScene(sessionId, gm.id, "Сцена", { kind: "library", slug: (await import("@/lib/refs/map-library-catalog")).MAP_LIBRARY[0].slug });
  if (!scene.ok) throw new Error(scene.error);
  const place = async (userId: number, label: string) => {
    const saved = await saveSceneArea(sessionId, userId, scene.value.id, null, buildArea(label));
    if (!saved.ok) throw new Error(saved.error);
  };
  const listAreas = async () => (await prisma.gameSceneArea.findMany({ where: { sceneId: scene.value.id }, orderBy: { id: "asc" } })).map((area) => `${area.userId === gm.id ? "майстер" : "гравець"}: ${area.label}`);
  /// Сцена майстра гравцеві видна лише активною; області гравця ставимо напряму.
  const placeAsPlayer = (label: string) => prisma.gameSceneArea.create({ data: { sceneId: scene.value.id, userId: player.id, shape: "circle", sizeFeet: 20, originX: 0.4, originY: 0.6, label } });
  return { gm, persId, place, placeAsPlayer, listAreas };
}

describe("шаблон на пласкій мапі й концентрація", () => {
  it("кінець концентрації прибирає шаблони гравця цього закляття, чужі й інші лишає", async () => {
    const { gm, persId, place, placeAsPlayer, listAreas } = await createTable();
    const web = await findSpell("Web");
    await changeConcentration(persId, web.spellId, { isNewCast: true });
    await placeAsPlayer(web.label);
    await placeAsPlayer("Вогняна куля");
    await place(gm.id, web.label);

    await changeConcentration(persId, web.spellId);
    expect(await listAreas()).toHaveLength(3);

    await changeConcentration(persId, null);
    expect(await listAreas()).toEqual(["гравець: Вогняна куля", `майстер: ${web.label}`]);
  });

  it("нове закляття прибирає шаблон попереднього, але не свій; повторне накладання шаблон лишає", async () => {
    const { persId, placeAsPlayer, listAreas } = await createTable();
    const [web, fog] = await Promise.all([findSpell("Web"), findSpell("Fog Cloud")]);
    await changeConcentration(persId, web.spellId, { isNewCast: true });
    await placeAsPlayer(web.label);
    await placeAsPlayer(fog.label);

    await changeConcentration(persId, fog.spellId, { isNewCast: true });
    expect(await listAreas()).toEqual([`гравець: ${fog.label}`]);

    await changeConcentration(persId, fog.spellId, { isNewCast: true });
    expect(await listAreas()).toEqual([`гравець: ${fog.label}`]);
  });

  it("відпочинок знімає концентрацію разом із шаблоном", async () => {
    const { persId, placeAsPlayer, listAreas } = await createTable();
    const web = await findSpell("Web");
    await changeConcentration(persId, web.spellId, { isNewCast: true });
    await placeAsPlayer(web.label);

    await endPersEffectsAfterRest(persId, "SHORT");
    expect(await listAreas()).toEqual([]);
  });
});
