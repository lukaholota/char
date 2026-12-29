import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { createGameScene } from "@/server/db/game-scenes";
import { createGameSession, findGameSessionView } from "@/server/db/game-sessions";
import { createUser, resetWorlds } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function createDemoScene(demo: { isPopulated: boolean; isFighting: boolean }) {
  const gm = await createUser("gm");
  const created = await createGameSession(gm.id, "Урвище");
  if (!created.ok) throw new Error(created.error);
  const scene = await createGameScene(created.value.id, gm.id, "Млин", { kind: "world", template: "mill", ...demo });
  if (!scene.ok) throw new Error(scene.error);
  return { view: (await findGameSessionView(created.value.id, gm.id))! };
}

describe("готовий світ з істотами", () => {
  it("кожна істота стоїть у світі, а бій уже йде", async () => {
    await createDemoScene({ isPopulated: true, isFighting: true });
    const creatures = await prisma.gameMapCreature.findMany({ include: { worldActors: true } });
    expect(creatures.length).toBeGreaterThan(55);
    expect(creatures.filter((creature) => creature.worldActors.length !== 1 || creature.tokenX === null)).toEqual([]);
    const fighting = await prisma.gameCombatant.count();
    expect(fighting).toBeGreaterThan(0);
    expect(fighting).toBeLessThan(creatures.length);
  });

  it("без перемикачів світ порожній і без бою", async () => {
    await createDemoScene({ isPopulated: false, isFighting: false });
    expect(await prisma.gameMapCreature.count()).toBe(0);
    expect(await prisma.gameCombatant.count()).toBe(0);
  });
});
