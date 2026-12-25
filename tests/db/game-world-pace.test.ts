import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import type { Ruleset } from "@/rules/spell-buffs";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { toFeet, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { startCombat } from "@/server/db/game-combat";
import { addGoblin, buildMove, createMill, look, planOnClient, resetWorlds, send, type Draftless, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const YARD: Vec3Mm = [-17_000, 0, 5400];
/// Звідси на північ 9 м рівного двору без жодної перешкоди.
const LANE: Vec3Mm = [-22_000, 0, 5400];
const EDITIONS: Ruleset[] = ["RULES_2014", "RULES_2024"];

async function openMill(ruleset: Ruleset) {
  const mill = await createMill();
  expect(await send(mill, mill.player.id, { kind: "enter" })).toMatchObject({ ok: true });
  await changeSheet(mill, { ruleset });
  return mill;
}

async function changeSheet(mill: Mill, data: { ruleset?: Ruleset; exhaustionLevel?: number }) {
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  return prisma.pers.update({ where: { persId: persId! }, data });
}

const changeSeat = (mill: Mill, data: { conditions?: string[]; exhaustionLevel?: number }) => prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data });
const findView = async (mill: Mill, key = `hero:${mill.actor.memberId}`) => (await look(mill, mill.gm.id)).actors.find((actor) => actor.key === key)!;
const readFeet = async (mill: Mill, key?: string) => Object.fromEntries(Object.entries((await findView(mill, key)).ability!.budgetsMm).map(([mode, mm]) => [mode, toFeet(mm)]));

async function openFight(mill: Mill, isHeroTurn: boolean) {
  expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
  const current = (await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId } })).find((row) => (row.persId !== null) === isHeroTurn)!;
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: current.id } });
}

const standOnLane = async (mill: Mill) => expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...LANE] })).toMatchObject({ ok: true });

async function walkFeet(mill: Mill, feet: number) {
  const { at } = await findView(mill);
  return send(mill, mill.player.id, await buildMove(mill, mill.player.id, [at[0], at[1], at[2] - toMm(feet)]));
}

describe("ціна руху на екрані й на сервері", () => {
  it.each(EDITIONS)("лежачий герой повзе повз союзника: показано стільки, скільки списано (%s)", async (ruleset) => {
    const mill = await openMill(ruleset);
    const { at } = await findView(mill);
    const ally = await addGoblin(mill, [at[0] + 1500, at[1], at[2]]);
    await prisma.gameMapCreature.update({ where: { id: ally.creatureId }, data: { isAlly: true } });
    await changeSeat(mill, { conditions: ["prone"] });
    await openFight(mill, true);
    const { path, plan, goal, mode } = await planOnClient(mill, mill.player.id, [at[0] + 3000, at[1], at[2]]);
    expect(path.costMm).toBeGreaterThan(5990);
    expect(plan.costMm).toBeCloseTo(path.costMm, 0);
    const reply = await send(mill, mill.player.id, { ...(await buildMove(mill, mill.player.id, goal)), mode } as Draftless<WorldCommand>);
    expect(reply).toMatchObject({ ok: true, move: { points: path.points, costMm: path.costMm } });
    expect((await look(mill, mill.player.id)).turn!.spentMm).toBe(Math.round(path.costMm));
    expect((await findView(mill)).ability).toMatchObject({ isCrawling: true, ruleset });
  });

  it.each(EDITIONS)("повзком 20 фт не подолати за 30 фт руху, а 14 фт — можна (%s)", async (ruleset) => {
    const mill = await openMill(ruleset);
    await addGoblin(mill, YARD);
    await standOnLane(mill);
    await changeSeat(mill, { conditions: ["prone"] });
    await openFight(mill, true);
    expect(await walkFeet(mill, 20)).toMatchObject({ reason: "out_of_range" });
    expect(await walkFeet(mill, 14)).toMatchObject({ ok: true });
  });
});

describe("виснаження", () => {
  it("2024, рівень 2: із 30 фт лишається 20; той самий рівень на листі й у кімнаті не множиться", async () => {
    const mill = await openMill("RULES_2024");
    await addGoblin(mill, YARD);
    await standOnLane(mill);
    expect(await readFeet(mill)).toMatchObject({ walk: 30 });
    await changeSeat(mill, { exhaustionLevel: 2 });
    expect(await readFeet(mill)).toMatchObject({ walk: 20 });
    await changeSheet(mill, { exhaustionLevel: 2 });
    expect(await readFeet(mill)).toMatchObject({ walk: 20 });
    await changeSeat(mill, { exhaustionLevel: 0 });
    expect(await readFeet(mill)).toMatchObject({ walk: 20 });
    await openFight(mill, true);
    expect(await walkFeet(mill, 25)).toMatchObject({ reason: "out_of_range" });
    expect(await walkFeet(mill, 19.5)).toMatchObject({ ok: true });
  });

  it("2014, рівень 2: удвічі менша кожна швидкість істоти й героя в подобі", async () => {
    const mill = await openMill("RULES_2014");
    const whale = await addGoblin(mill, YARD);
    await prisma.gameMapCreature.update({ where: { id: whale.creatureId }, data: { creatureKey: "water-elemental", exhaustionLevel: 2 } });
    expect(await readFeet(mill, `creature:${whale.creatureId}`)).toMatchObject({ walk: 15, swim: 45 });
    const { persId } = await changeSheet(mill, { exhaustionLevel: 2 });
    await prisma.persWildshape.create({ data: { persId, creatureKey: "brown-bear", isActive: true } });
    expect(await readFeet(mill)).toMatchObject({ walk: 20, climb: 15 });
  });
});

it("власна швидкість плавання не робить довшою ходьбу", async () => {
  const mill = await openMill("RULES_2014");
  const elemental = await addGoblin(mill, LANE);
  await prisma.gameMapCreature.update({ where: { id: elemental.creatureId }, data: { creatureKey: "water-elemental" } });
  await openFight(mill, false);
  const { at, revision } = await findView(mill, `creature:${elemental.creatureId}`);
  const { geometryKey } = await look(mill, mill.gm.id);
  const swim = (feet: number) => send(mill, mill.gm.id, { kind: "move", actor: elemental, expect: { actorRev: revision, geometryKey }, goal: [at[0], at[1], at[2] - toMm(feet)], mode: "swim" });
  expect(await swim(35)).toMatchObject({ reason: "out_of_range" });
  expect(await swim(25)).toMatchObject({ ok: true });
});
