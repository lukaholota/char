import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import type { WorldMoveMode } from "@/rules/world3d/path";
import type { Vec3Mm } from "@/rules/world3d/units";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { ABOVE_BRIDGE, BRIDGE_EDITS, FLOORS, GALLERY_SIDE, standAt } from "../fixtures/world3d/bridge-hall";
import { edit, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable, type Hero } from "./game-world-table";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function openBridgeHall() {
  const table = await createTable();
  const { sessionId, sceneId, gm } = table.mill;
  const edits = [...BRIDGE_EDITS.put!.map((node) => edit(node.id, null, node)), ...BRIDGE_EDITS.remove!.map((id) => edit(id, 1, null))];
  const saved = await saveWorldDraft(sessionId, gm.id, sceneId, edits, null);
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  expect(await publishWorldDraft(sessionId, gm.id, sceneId, saved.draftRevision)).toMatchObject({ ok: true });
  return table;
}
const put = async (mill: Mill, { actor }: Hero, goal: Vec3Mm) => expect(await send(mill, mill.gm.id, { kind: "place", actor, goal: [...goal] })).toMatchObject({ ok: true });
/// Щоразу новий знімок із бази: саме його отримує сторінка після перезавантаження.
const readHero = async (mill: Mill, viewerId: number, { memberId }: Hero) => {
  const { at, supportId, mode } = (await look(mill, viewerId)).actors.find(({ key }) => key === `hero:${memberId}`)!;
  return { at, supportId, mode };
};
const move = async (mill: Mill, hero: Hero, goal: Vec3Mm, mode: WorldMoveMode) => {
  const { geometryKey, actors } = await look(mill, hero.userId);
  const { revision } = actors.find(({ key }) => key === `hero:${hero.memberId}`)!;
  return send(mill, hero.userId, { kind: "move", actor: hero.actor, expect: { actorRev: revision, geometryKey }, goal: [...goal], mode });
};

describe("три поверхи на одній вертикалі", () => {
  it("двоє стоять на різних поверхах над тими самими X і Z, і перечитування їх не зсуває", async () => {
    const { mill, arwen, borin } = await openBridgeHall();
    for (const [upper, lower] of [[FLOORS[0], FLOORS[1]], [FLOORS[1], FLOORS[2]]]) {
      await put(mill, arwen, standAt(lower.y));
      await put(mill, borin, standAt(upper.y));
      for (const viewer of [mill.gm.id, borin.userId]) expect(await readHero(mill, viewer, borin)).toMatchObject({ at: standAt(upper.y), supportId: upper.supportId });
      for (const viewer of [mill.gm.id, arwen.userId]) expect(await readHero(mill, viewer, arwen)).toMatchObject({ at: standAt(lower.y), supportId: lower.supportId });
    }
  });

  it("літун зависає точно над тим, хто на містку, і лишається на висоті, коли той пішов", async () => {
    const { mill, arwen, borin } = await openBridgeHall();
    const { raceId } = await prisma.race.findFirstOrThrow({ where: { flightSpeed: { gt: 0 }, ruleset: "RULES_2014" }, orderBy: { raceId: "asc" } });
    await prisma.pers.update({ where: { persId: arwen.persId }, data: { raceId } });
    await put(mill, borin, standAt(FLOORS[0].y));
    await put(mill, arwen, GALLERY_SIDE);
    expect(await move(mill, arwen, ABOVE_BRIDGE, "fly")).toMatchObject({ ok: true });
    const hovering = { at: ABOVE_BRIDGE, supportId: null, mode: "fly" };
    for (const viewer of [mill.gm.id, arwen.userId]) expect(await readHero(mill, viewer, arwen)).toEqual(hovering);
    expect(await readHero(mill, mill.gm.id, borin)).toMatchObject({ at: standAt(FLOORS[0].y), supportId: "hall-bridge" });
    expect(await move(mill, borin, GALLERY_SIDE, "walk")).toMatchObject({ ok: true });
    expect(await readHero(mill, arwen.userId, arwen)).toEqual(hovering);
  });
});
