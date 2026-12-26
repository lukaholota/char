import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { auth } from "@/lib/auth";
import { getAllCreatures } from "@/lib/bestiaryData";
import type { Ruleset } from "@/rules/types";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { toFeet, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { startCombat } from "@/server/db/game-combat";
import { findGameSessionView } from "@/server/db/game-sessions";
import { saveCombatState } from "@/server/db/combat-state";
import { applyPersFieldOperation } from "@/server/db/offline-operations";
import { attachForm } from "@/server/db/wildshape";
import { damageBeastForm, enterWildshapeForm, leaveWildshapeForm } from "@/server/db/wildshape-actions";
import { addGoblin, buildMove, createMill, hearRoom, look, planOnClient, resetWorlds, send, type Draftless, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 90_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

/// Звідси на північ 9 м рівного двору без жодної перешкоди.
const LANE: Vec3Mm = [-22_000, 0, 5400];
const EDITIONS: Ruleset[] = ["RULES_2014", "RULES_2024"];
const HP = 40;

/// Друїд Кола місяця 8 рівня у своєму ході, з променем місяця на концентрації осторонь.
async function openDruidTurn(ruleset: Ruleset) {
  const mill = await createMill();
  const { persId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } });
  const [druid, race, moonbeam] = await Promise.all([
    prisma.class.findFirstOrThrow({ where: { name: ruleset === "RULES_2014" ? "DRUID_2014" : "DRUID_2024" } }),
    prisma.race.findFirstOrThrow({ where: { name: ruleset === "RULES_2014" ? "HUMAN_2014" : "HUMAN_2024" } }),
    prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName: "Moonbeam", ruleset } } }),
  ]);
  const moon = await prisma.subclass.findFirstOrThrow({ where: { name: "CIRCLE_OF_THE_MOON", classId: druid.classId } });
  await prisma.pers.update({ where: { persId: persId! }, data: { ruleset, classId: druid.classId, subclassId: moon.subclassId, raceId: race.raceId, level: 8, currentHp: HP, maxHp: HP, wis: 16 } });
  await prisma.persSpell.create({ data: { persId: persId!, spellId: moonbeam.spellId, learnedAtLevel: 3 } });
  vi.mocked(auth).mockResolvedValue({ user: { email: mill.player.email } } as never);
  await addGoblin(mill, [-17_000, 0, 5400]);
  expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...LANE] })).toMatchObject({ ok: true });
  expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
  const { id } = await prisma.gameCombatant.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, persId } });
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatCurrentCombatantId: id } });
  expect(await send(mill, mill.player.id, { kind: "zone-cast", actor: mill.actor, spell: "moonbeam", volume: { shape: "cylinder", origin: [-15_000, 0, 8000], sizeFeet: 5, heightFeet: 40 }, rollKey: null })).toMatchObject({ ok: true });
  return { mill, persId: persId! };
}

async function becomeBeast(persId: number, ruleset: Ruleset, nameEng: string) {
  const creature = getAllCreatures(ruleset).find((entry) => entry.nameEng === nameEng)!;
  const { wildshapeId } = await attachForm({ persId, creature, ruleset });
  expect(await enterWildshapeForm({ persId, wildshapeId })).toMatchObject({ ok: true });
  return creature;
}

const findView = async (mill: Mill) => (await look(mill, mill.player.id)).actors.find(({ key }) => key === `hero:${mill.actor.memberId}`)!;
const readSpentFeet = async (mill: Mill) => Math.round(toFeet((await look(mill, mill.player.id)).turn!.spentMm));
const readBeastName = async (mill: Mill) => (await findGameSessionView(mill.sessionId, mill.gm.id))!.members.find(({ heroId }) => heroId === mill.actor.memberId)!.beastForm?.name ?? null;
const readSheet = (persId: number) => prisma.pers.findUniqueOrThrow({ where: { persId }, select: { currentHp: true, tempHp: true, effects: { select: { endsWithConcentration: true, spell: { select: { engName: true } } } }, wildshapes: { select: { isActive: true, currentHp: true } } } });
const planNorth = async (mill: Mill, feet: number) => {
  const { at } = await findView(mill);
  return buildMove(mill, mill.player.id, [at[0], at[1], at[2] - toMm(feet)]);
};
const MOONBEAM = [{ endsWithConcentration: false, spell: { engName: "Moonbeam" } }];

describe("T11: перетворення посеред ходу", () => {
  it.each(EDITIONS)("рух, концентрація, зона, фігура й лист сходяться до форми, у ній і після неї (%s)", async (ruleset) => {
    const { mill, persId } = await openDruidTurn(ruleset);
    const own = await findView(mill);
    expect(await send(mill, mill.player.id, await planNorth(mill, 20))).toMatchObject({ ok: true });
    expect(await readSpentFeet(mill)).toBe(20);
    const further = await planNorth(mill, 9);
    const tooFar = await planNorth(mill, 15);
    expect(await send(mill, mill.player.id, tooFar)).toMatchObject({ ok: false, reason: "out_of_range" });
    const walking = await findView(mill);

    const room = await hearRoom(mill.sessionId);
    const bear = await becomeBeast(persId, ruleset, "Brown Bear");
    await room.expectHeard(["members"]);
    const beast = await findView(mill);
    expect(beast).toMatchObject({ size: "LARGE", look: null, at: walking.at, revision: walking.revision, move: { points: walking.move!.points } });
    expect([toFeet(beast.ability!.budgetsMm.walk), toFeet(beast.ability!.budgetsMm.climb)]).toEqual([40, 30]);
    expect([await readBeastName(mill), await readSpentFeet(mill)]).toEqual([bear.name, 20]);

    const shown = await planOnClient(mill, mill.player.id, tooFar.kind === "move" ? (tooFar.goal as Vec3Mm) : LANE);
    const reply = await send(mill, mill.player.id, tooFar);
    expect(reply).toMatchObject({ ok: true, move: { points: shown.path.points, costMm: shown.path.costMm } });
    expect(await readSpentFeet(mill)).toBe(35);
    expect(await send(mill, mill.player.id, further)).toMatchObject({ ok: false, reason: "stale" });
    const separatePool = ruleset === "RULES_2014";
    expect(await readSheet(persId)).toEqual({ currentHp: HP, tempHp: separatePool ? 0 : 24, effects: MOONBEAM, wildshapes: [{ isActive: true, currentHp: separatePool ? 34 : null }] });
    expect((await look(mill, mill.gm.id)).zones).toHaveLength(1);

    expect(await leaveWildshapeForm(persId)).toEqual({ ok: true });
    const back = await findView(mill);
    expect({ size: back.size, look: back.look, creature: back.creature }).toEqual({ size: own.size, look: own.look, creature: own.creature });
    expect([await readBeastName(mill), await readSpentFeet(mill), toFeet(back.ability!.budgetsMm.walk)]).toEqual([null, 35, 30]);
    expect(await send(mill, mill.player.id, await planNorth(mill, -5))).toMatchObject({ ok: false, reason: "out_of_range" });
    expect(await readSheet(persId)).toMatchObject({ currentHp: HP, effects: MOONBEAM });
    expect((await look(mill, mill.gm.id)).zones).toHaveLength(1);
  });

  it("2014: шкода понад хіти звіра повертає подобу, а нуль власних хітів кінчає концентрацію із зоною", async () => {
    const { mill, persId } = await openDruidTurn("RULES_2014");
    await becomeBeast(persId, "RULES_2014", "Dire Wolf");
    expect(await findView(mill)).toMatchObject({ size: "LARGE", creature: { body: "wolf" } });
    expect(await damageBeastForm({ persId, damage: 37 + 10 })).toMatchObject({ ok: true, reverted: true, persCurrentHp: HP - 10 });
    const back = await findView(mill);
    expect([back.size, back.creature]).toEqual(["MEDIUM", undefined]);
    expect([(await readSheet(persId)).effects, (await look(mill, mill.gm.id)).zones.length]).toEqual([MOONBEAM, 1]);

    await becomeBeast(persId, "RULES_2014", "Dire Wolf");
    expect(await damageBeastForm({ persId, damage: 37 + HP })).toMatchObject({ ok: true, reverted: true, persCurrentHp: 0 });
    expect([(await readSheet(persId)).effects, (await look(mill, mill.gm.id)).zones]).toEqual([[], []]);
    expect(await send(mill, mill.player.id, await planNorth(mill, 5))).toMatchObject({ ok: false });
  });

  const ZERO_WAYS = {
    "запис хітів": async (_mill: Mill, persId: number) => void (await saveCombatState(persId, { currentHp: 0, tempHp: 0 })),
    "шкода з листа": async (mill: Mill, persId: number) =>
      expect(await applyPersFieldOperation(mill.player.id, { kind: "hp", mode: "damage", amount: 500, operationId: `fallen-druid-${persId}`, persId, createdAt: new Date().toISOString() })).toEqual({ ok: true, duplicate: false }),
  };
  it.each(EDITIONS.flatMap((ruleset) => (Object.keys(ZERO_WAYS) as (keyof typeof ZERO_WAYS)[]).map((way) => [ruleset, way] as const)))("BUG-079: власні хіти впали до нуля — у 2024 форма спадає, у 2014 її тримають хіти звіра (%s, %s)", async (ruleset, way) => {
    const { mill, persId } = await openDruidTurn(ruleset);
    await becomeBeast(persId, ruleset, "Brown Bear");
    await saveCombatState(persId, { currentHp: 1, tempHp: 0 });
    expect(await findView(mill)).toMatchObject({ size: "LARGE" });

    await ZERO_WAYS[way](mill, persId);
    const staysBeast = ruleset === "RULES_2014";
    expect(await readSheet(persId)).toMatchObject({ currentHp: 0, wildshapes: [{ isActive: staysBeast, currentHp: staysBeast ? 34 : null }] });
    expect([(await findView(mill)).size, (await readBeastName(mill)) !== null]).toEqual([staysBeast ? "LARGE" : "MEDIUM", staysBeast]);
  });

  it.each(EDITIONS)("скинув крила в повітрі: далі йде із землі, рух за падіння не списано (%s)", async (ruleset) => {
    const { mill, persId } = await openDruidTurn(ruleset);
    await becomeBeast(persId, ruleset, "Eagle");
    const { at: ground } = await findView(mill);
    const air: Vec3Mm = [ground[0], ground[1] + toMm(20), ground[2]];
    const up = { ...(await buildMove(mill, mill.player.id, air)), mode: "fly" } as Draftless<WorldCommand>;
    expect(await send(mill, mill.player.id, up)).toMatchObject({ ok: true });
    expect(await leaveWildshapeForm(persId)).toEqual({ ok: true });
    expect((await findView(mill)).at).toEqual(air);

    const goal: Vec3Mm = [ground[0], ground[1], ground[2] - toMm(8)];
    const { path } = await planOnClient(mill, mill.player.id, goal);
    expect(path.points.slice(0, 2)).toEqual([air, ground]);
    expect(await send(mill, mill.player.id, await buildMove(mill, mill.player.id, goal))).toMatchObject({ ok: true, message: "Політ скінчився: падіння з 20 фт, 2к6 шкоди", move: { points: path.points, costMm: path.costMm } });
    expect(await readSpentFeet(mill)).toBe(28);
    expect(await findView(mill)).toMatchObject({ at: path.points.at(-1), mode: "walk" });
  });
});
