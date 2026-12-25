import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { disconnectDatabase } from "../user-data";

const pause = vi.hoisted(() => ({ act: null as (() => Promise<unknown>) | null, searches: 0 }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/db/game-world-routes", async (importOriginal) => {
  const routes = await importOriginal<typeof import("@/server/db/game-world-routes")>();
  const findRouteInSteps: typeof routes.findRouteInSteps = async (...request) => {
    pause.searches += 1;
    const act = pause.act;
    pause.act = null;
    await act?.();
    return routes.findRouteInSteps(...request);
  };
  return { ...routes, findRouteInSteps };
});

import type { Vec3Mm } from "@/rules/world3d/units";
import { addGoblin, buildMove, createMill, GALLERY, look, resetWorlds, send } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function moveWhile(change: (mill: Awaited<ReturnType<typeof createMill>>) => Promise<unknown>) {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const move = await buildMove(mill, mill.player.id, GALLERY);
  pause.searches = 0;
  pause.act = () => change(mill);
  const reply = await send(mill, mill.player.id, move);
  const [hero] = (await look(mill, mill.gm.id)).actors.filter(({ key }) => key === `hero:${mill.actor.memberId}`);
  return { reply, hero, searches: pause.searches };
}

it("поки сервер рахував шлях, на мету стала інша фігура: старий шлях не записано", async () => {
  const { reply, hero } = await moveWhile((mill) => addGoblin(mill, GALLERY));
  expect(reply).toMatchObject({ ok: false });
  expect(hero.revision).toBe(1);
  expect(hero.at).not.toEqual(GALLERY);
});

it("поки сервер рахував шлях, героя пересунув майстер: рух із його старого місця не пишеться", async () => {
  const aside: Vec3Mm = [-7500, GALLERY[1], -500];
  const { reply, hero } = await moveWhile((mill) => send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...aside] }));
  expect(reply).toMatchObject({ ok: false, reason: "stale" });
  expect(hero.at).toEqual(aside);
});

it("зміна осторонь лише змушує порахувати той самий шлях ще раз", async () => {
  const { reply, searches } = await moveWhile((mill) => addGoblin(mill, [-7600, 0, 5000]));
  expect(reply).toMatchObject({ ok: true, move: { supportId: "mill-gallery" } });
  expect(searches).toBeGreaterThan(1);
});
