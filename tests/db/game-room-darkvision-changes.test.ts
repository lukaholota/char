import { afterAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { deleteMagicItem, updateMagicItem } from "@/lib/actions/magic-item-actions";
import { savePersHouseRulesAction } from "@/lib/actions/pers-house-rules-actions";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { Vec3Mm } from "@/rules/world3d/units";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { findGameSessionView } from "@/server/db/game-sessions";
import { disconnectDatabase } from "../user-data";
import { addGoblin, createMill, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
/// Місця в темряві за стільки футів від входу партії.
const DARK_PLACES: Record<number, Vec3Mm> = { 18: [-18_500, -116, 11_000], 52: [-27_500, 1583, -7500], 102: [-27_500, 1544, 35_000] };

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function hideInNight(mill: Mill) {
  const { document } = await look(mill, mill.gm.id);
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, sight: "heroes", hour: 0 });
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

it("зміна риси, предмета, виду чи домашнього правила посеред гри одразу міняє темний зір на мапі й у 3D", async () => {
  const mill = await createMill();
  await hideInNight(mill);
  await send(mill, mill.player.id, { kind: "enter" });
  const placed = new Map<string, number>();
  for (const [feet, at] of Object.entries(DARK_PLACES)) placed.set(`creature:${(await addGoblin(mill, at)).creatureId}`, Number(feet));
  const { email } = await prisma.user.findUniqueOrThrow({ where: { id: mill.player.id } });
  vi.mocked(auth).mockResolvedValue({ user: { email } } as never);

  const persId = (await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: mill.actor.memberId } })).persId!;
  const sighted = { darkvisionRange: 60, ruleset: "RULES_2014" } as const;
  const [feature, race, goggles] = await Promise.all([
    prisma.feature.findFirstOrThrow({ where: sighted }),
    prisma.race.findFirstOrThrow({ where: { traits: { some: { feature: sighted } } } }),
    prisma.magicItem.findFirstOrThrow({ where: { engName: "Goggles of Night", ruleset: "RULES_2014" } }),
  ]);
  const { persMagicItemId } = await prisma.persMagicItem.create({ data: { persId, magicItemId: goggles.magicItemId, isEquipped: false } });

  const readDarkvision = async () => {
    const [flat, { actors }] = [(await findGameSessionView(mill.sessionId, mill.player.id))!, await look(mill, mill.player.id)];
    return { feet: flat.members.find(({ heroId }) => heroId === mill.actor.memberId)!.darkvisionFeet ?? 0, seen: actors.flatMap(({ key }) => placed.get(key) ?? []) };
  };
  const steps: Array<[string, number, () => Promise<unknown>, "дія листа"?]> = [
    ["без темного зору", 0, async () => undefined],
    ["здобута риса", 60, () => prisma.persFeature.create({ data: { persId, featureId: feature.featureId } })],
    ["втрачена риса", 0, () => prisma.persFeature.deleteMany({ where: { persId } })],
    ["інший вид", 60, () => prisma.pers.update({ where: { persId }, data: { raceId: race.raceId } })],
    ["вдягнені окуляри", 120, () => updateMagicItem(persMagicItemId, { isEquipped: true }), "дія листа"],
    ["зняті окуляри", 60, () => updateMagicItem(persMagicItemId, { isEquipped: false }), "дія листа"],
    ["знову вдягнені", 120, () => updateMagicItem(persMagicItemId, { isEquipped: true }), "дія листа"],
    ["викинуті окуляри", 60, () => deleteMagicItem(persMagicItemId), "дія листа"],
    ["домашнє правило", 30, () => savePersHouseRulesAction(persId, { darkvisionRange: 30 }), "дія листа"],
    ["без домашнього правила", 60, () => savePersHouseRulesAction(persId, {}), "дія листа"],
  ];
  for (const [name, feet, change, source] of steps) {
    const room = await hearRoom(mill.sessionId);
    await change();
    await room.expectHeard(source ? ["members"] : []);
    expect([name, await readDarkvision()]).toEqual([name, { feet, seen: [...placed.values()].filter((distance) => distance < feet) }]);
  }
});
