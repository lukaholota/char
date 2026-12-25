import { afterEach, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isDatabaseReachable } from "@/server/db/health";

const ADDED_COLUMNS = [
  ["pers_effect", "spell_choice"],
  ["game_map_creature", "elevation_feet"],
  ["game_scene_hero_token", "elevation_feet"],
  ["game_session", "sound_tracks"],
  ["game_session", "combat_scene_id"],
  ["game_scene_object", "height_feet"],
  ["game_scene_light", "sun"],
];

let undo: string | null = null;

const renameUntilTestEnds = async (rename: string, renameBack: string) => {
  await prisma.$executeRaw(Prisma.raw(rename));
  undo = renameBack;
};

afterEach(async () => {
  if (undo) await prisma.$executeRaw(Prisma.raw(undo));
  undo = null;
});

it("база без таблиць 3D-світу не вважається готовою", async () => {
  expect(await isDatabaseReachable()).toBe(true);
  await renameUntilTestEnds("ALTER TABLE game_world_loot RENAME TO game_world_loot_away", "ALTER TABLE game_world_loot_away RENAME TO game_world_loot");
  expect(await isDatabaseReachable()).toBe(false);
});

it.each(ADDED_COLUMNS)("база без стовпця %s.%s не вважається готовою", async (table, column) => {
  expect(await isDatabaseReachable()).toBe(true);
  await renameUntilTestEnds(`ALTER TABLE ${table} RENAME ${column} TO ${column}_away`, `ALTER TABLE ${table} RENAME ${column}_away TO ${column}`);
  expect(await isDatabaseReachable()).toBe(false);
});
