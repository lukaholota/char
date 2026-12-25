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

describe("BUG-079", () => {
  it.each(["saveCombatState", "hp operation"])("2024 to zero: %s", async (way) => {
    const { mill, persId } = await openDruidTurn("RULES_2024");
    await becomeBeast(persId, "RULES_2024", "Brown Bear");
    if (way === "saveCombatState") await saveCombatState(persId, { currentHp: 0, tempHp: 0 });
    else {
      const user = await prisma.user.findUniqueOrThrow({ where: { email: mill.player.email! } });
      console.log("OP", JSON.stringify(await applyPersFieldOperation(user.id, { kind: "hp", operationId: "bug079-" + Date.now(), persId, mode: "damage", amount: 500 } as never)));
    }
    const view = await findView(mill);
    console.log("REPRO", way, JSON.stringify({ sheet: await readSheet(persId), beast: await readBeastName(mill), size: view.size, zones: (await look(mill, mill.gm.id)).zones.length }));
  });
});
