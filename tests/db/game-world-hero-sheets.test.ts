import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const sheets = vi.hoisted(() => ({ built: 0 }));
vi.mock("@/server/db/pers-creature", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/db/pers-creature")>();
  return { ...original, buildPersCreature: (...args: Parameters<typeof original.buildPersCreature>) => { sheets.built += 1; return original.buildPersCreature(...args); } };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { remember } from "@/server/db/game-world-documents";
import { SHEET_TABLES } from "@/server/db/game-world-hero-sheets";
import { disconnectDatabase } from "../user-data";
import { createMill, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
/// Ні швидкості, ні Сили, ні темного зору ці таблиці не міняють; подоба й місце в кімнаті читаються щоразу окремо.
const TABLES_WITHOUT_STATS = [
  "_PersToSpell", "character_appearance", "game_combatant", "game_roll_event", "game_session_member", "pers_additional_users", "pers_bastion", "pers_feature_description",
  "pers_homebrew_spell", "pers_offline_operation", "pers_share_token", "pers_spell", "pers_weapon_mastery", "pers_wildshape",
];

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function readAbility(mill: Mill) {
  sheets.built = 0;
  const { actors } = await look(mill, mill.player.id);
  return { ability: actors.find(({ key }) => key === `hero:${mill.actor.memberId}`)!.ability!, built: sheets.built };
}

const findPersId = async (mill: Mill) => (await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } })).persId!;

describe("памʼять листів героїв", () => {
  it("кожна таблиця героя або у відбитку, або свідомо поза ним", async () => {
    const linked = await prisma.$queryRaw<Array<{ name: string; owner: string }>>`
      SELECT trim(both '"' from conrelid::regclass::text) AS name, attname::text AS owner FROM pg_constraint JOIN pg_attribute ON attrelid = conrelid AND attnum = ANY(conkey) WHERE contype = 'f' AND confrelid = 'pers'::regclass`;
    const { pers, ...children } = SHEET_TABLES;
    expect(pers).toBe("pers_id");
    expect(Object.fromEntries(linked.filter(({ name }) => !TABLES_WITHOUT_STATS.includes(name)).map(({ name, owner }) => [name, owner]))).toEqual(children);
    expect(linked.map(({ name }) => name)).toEqual(expect.arrayContaining(TABLES_WITHOUT_STATS));
  });

  it("незмінений лист удруге не читається, а кожна його зміна видна одразу", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const persId = await findPersId(mill);
    const first = await readAbility(mill);
    expect(await readAbility(mill)).toEqual({ ability: first.ability, built: 0 });

    const [armor, feature, goggles] = [await prisma.armor.findFirstOrThrow(), await prisma.feature.findFirstOrThrow(), await prisma.magicItem.findFirstOrThrow({ where: { engName: "Goggles of Night", ruleset: "RULES_2014" } })];
    const changes: Record<string, () => Promise<unknown>> = {
      лист: () => prisma.pers.update({ where: { persId }, data: { str: 18 } }),
      річ: () => prisma.persMagicItem.create({ data: { persId, magicItemId: goggles.magicItemId, isEquipped: true } }),
      "опис речі": () => prisma.magicItem.update({ where: { magicItemId: goggles.magicItemId }, data: { name: goggles.name } }),
      ефект: () => prisma.persEffect.create({ data: { persId, effectKey: "HASTE" } }),
      обладунок: () => prisma.persArmor.create({ data: { persId, armorId: armor.armorId, equipped: true } }),
      фіча: () => prisma.persFeature.create({ data: { persId, featureId: feature.featureId } }),
      "зняту річ": () => prisma.persMagicItem.deleteMany({ where: { persId } }),
      "правила кампанії": () => prisma.gameSession.update({ where: { id: mill.sessionId }, data: { houseRules: { deathHpThreshold: -10 } } }),
    };
    for (const [name, change] of Object.entries(changes)) {
      await change();
      expect([name, (await readAbility(mill)).built]).toEqual([name, 1]);
      expect([name, (await readAbility(mill)).built]).toEqual([name, 0]);
    }
    const last = await readAbility(mill);
    expect(first.ability.strength).toBe(10);
    expect(last.ability.strength).toBe(18);
    expect(last.ability.budgetsMm.walk).toBe(first.ability.budgetsMm.walk * 2);
  });

  it("памʼять не росте понад межу й забуває найдавніше", () => {
    const cache = new Map<string, number>();
    for (const [at, key] of ["а", "б", "в", "а", "г"].entries()) remember(cache, key, () => at, 3);
    expect([...cache.keys()].length).toBe(3);
    expect(remember(cache, "г", () => 99, 3)).toBe(4);
  });
});
