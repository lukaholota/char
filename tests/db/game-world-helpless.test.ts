import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { WorldCommand } from "@/rules/world3d/protocol";
import { insertGameRollEvent } from "@/server/db/game-roll-events";
import { disconnectDatabase } from "../user-data";
import { addGoblin, buildMove, look, resetWorlds, send, type Draftless } from "./game-world-setup";
import { createTable, FAR, findMagic, findWeapon, HERE, placeLoot, putNodes } from "./game-world-table";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.setConfig({ testTimeout: 90_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

type Table = Awaited<ReturnType<typeof createTable>>;
type Command = Draftless<WorldCommand>;
const NEAR = [HERE[0] - 1500, HERE[1], HERE[2]] as [number, number, number];
const REFUSED = { ok: false, reason: "blocked", message: "Арвен зараз не може діяти" };
const LAMP: WorldNode = { id: "yard-lamp", kind: "light", at: [HERE[0] + 800, 1500, HERE[2]], yaw: 0, style: "lantern", color: 0xffffff, power: 40, reach: 8000 };

const setHitPoints = (persId: number, currentHp: number) => prisma.pers.update({ where: { persId }, data: { currentHp } });
const setConditions = (id: number, conditions: string[]) => prisma.gameSessionMember.update({ where: { id }, data: { conditions } });

/// Усе, що герой робить руками, і що вміє лише при тямі.
async function buildHandCommands({ mill, arwen, borin }: Table): Promise<Record<string, Command>> {
  const spell = await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName: "Misty Step", ruleset: "RULES_2014" } } });
  await prisma.persSpell.create({ data: { persId: arwen.persId, spellId: spell.spellId, learnedAtLevel: 3 } });
  await putNodes(mill, [LAMP]);
  const sword = await findWeapon("LONGSWORD");
  const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: arwen.persId, weaponId: sword.id } });
  const lootId = await placeLoot(mill, await findMagic({}));
  const item = { kind: "weapon" as const, id: persWeaponId };
  return {
    dash: { kind: "budget", actor: arwen.actor, change: "dash" },
    teleport: { kind: "teleport", actor: arwen.actor, goal: NEAR, spell: "misty-step" },
    take: { kind: "loot-take", actor: arwen.actor, lootId, quantity: 1 },
    drop: { kind: "loot-drop", actor: arwen.actor, item, quantity: 1, nodeId: null },
    give: { kind: "loot-give", actor: arwen.actor, item, quantity: 1, toMemberId: borin.memberId },
    light: { kind: "light", nodeId: LAMP.id, state: "off" },
  };
}

async function sendAll({ mill }: Table, userId: number, commands: Record<string, Command>) {
  const replies: Record<string, unknown> = {};
  for (const [name, command] of Object.entries(commands)) replies[name] = await send(mill, userId, command);
  return replies;
}
const refuseEach = (commands: Record<string, Command>) => Object.fromEntries(Object.keys(commands).map((name) => [name, REFUSED]));

describe("герой, що впав до 0 ПЗ", () => {
  it("гравець не ходить і нічого ним не робить; тіло переносить майстер; піднявся — знову діє", async () => {
    const table = await createTable();
    const { mill, arwen } = table;
    const hands = await buildHandCommands(table);
    const commands = { ...hands, move: await buildMove(mill, arwen.userId, NEAR), stand: { kind: "budget", actor: arwen.actor, change: "stand" } as Command };
    await setHitPoints(arwen.persId, 0);

    expect(await sendAll(table, arwen.userId, commands)).toEqual(refuseEach(commands));
    expect(await prisma.gameWorldLoot.count()).toBe(1);
    expect(await prisma.persWeapon.count({ where: { persId: arwen.persId } })).toBe(1);
    expect(await send(mill, mill.gm.id, await buildMove(mill, mill.gm.id, NEAR))).toMatchObject({ ok: true });
    expect(await send(mill, mill.gm.id, { kind: "place", actor: arwen.actor, goal: [...HERE] })).toMatchObject({ ok: true });

    await setHitPoints(arwen.persId, 1);
    expect(await send(mill, arwen.userId, hands.light)).toMatchObject({ ok: true });
    expect(await send(mill, arwen.userId, hands.take)).toMatchObject({ ok: true });
  });

  it("загін без майстра не рушає з непритомним, а в руки йому річ не віддають", async () => {
    const table = await createTable();
    const { mill, arwen, borin } = table;
    const goblin = await addGoblin(mill, FAR);
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { controllerMemberId: arwen.memberId } });
    const { persWeaponId } = await prisma.persWeapon.create({ data: { persId: borin.persId, weaponId: (await findWeapon("LONGSWORD")).id } });
    await setHitPoints(arwen.persId, 0);

    const gather: Command = { kind: "gather", actors: [goblin, arwen.actor], goal: NEAR };
    expect(await send(mill, arwen.userId, gather)).toEqual(REFUSED);
    expect(await send(mill, borin.userId, { kind: "loot-give", actor: borin.actor, item: { kind: "weapon", id: persWeaponId }, quantity: 1, toMemberId: arwen.memberId })).toEqual(REFUSED);
    expect(await send(mill, mill.gm.id, gather)).toMatchObject({ ok: true });
  });

  it("підконтрольна істота з 0 ПЗ теж не ходить і не робить ривка", async () => {
    const { mill, arwen } = await createTable();
    const goblin = await addGoblin(mill, FAR);
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { controllerMemberId: arwen.memberId, hpMax: 7, hpCurrent: 7 } });
    const { geometryKey, actors } = await look(mill, arwen.userId);
    const actorRev = actors.find(({ key }) => key === `creature:${goblin.creatureId}`)!.revision;
    const move: Command = { kind: "move", actor: goblin, expect: { actorRev, geometryKey }, goal: [FAR[0] + 1500, FAR[1], FAR[2]], mode: "walk" };
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { hpCurrent: 0 } });
    for (const command of [move, { kind: "budget", actor: goblin, change: "dash" } as Command]) expect(await send(mill, arwen.userId, command)).toMatchObject({ ok: false, reason: "blocked", message: expect.stringContaining("не може діяти") });
    await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { hpCurrent: 1 } });
    expect(await send(mill, arwen.userId, move)).toMatchObject({ ok: true });
  });

  it("кидки з листа лишаються: рятунок від смерті потрапляє в журнал", async () => {
    const { mill, arwen } = await createTable();
    await setHitPoints(arwen.persId, 0);
    const roll = { d20Mode: "NORMAL" as const, modeSources: [], groups: [{ sides: 20, values: [12] }], extra: [], bonus: 0, total: 12, check: null };
    expect(await insertGameRollEvent(mill.sessionId, arwen.userId, { idempotencyKey: randomUUID(), visibility: "PUBLIC", source: "CHARACTER", persId: arwen.persId, label: "Рятунок від смерті", roll, rolledAt: new Date(), target: null })).toMatchObject({ ok: true, value: { total: 12 } });
  });
});

describe("непритомний герой із хітами", () => {
  it("руками не діє так само, як із 0 ПЗ", async () => {
    const table = await createTable();
    const hands = await buildHandCommands(table);
    await setConditions(table.arwen.memberId, ["unconscious"]);
    expect(await sendAll(table, table.arwen.userId, hands)).toEqual(refuseEach(hands));
  });
});
