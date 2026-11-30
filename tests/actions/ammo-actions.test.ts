import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BackgroundCategory, Classes, Races } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createCharacter } from "@/lib/actions/character";
import { changeAmmoCount } from "@/lib/actions/ammo-actions";
import { applyOwnedOfflineOperation } from "@/server/db/offline-operations";
import { minimalForm } from "../helpers/build-form";
import { withCreationSpells } from "../helpers/creation-spells";
import { backgroundByName, classByName, raceByName } from "../helpers/seed-lookup";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { auth } from "@/lib/auth";

beforeEach(resetUserData);
afterAll(disconnectDatabase);

async function signIn(email: string) {
  const user = await prisma.user.upsert({ where: { email }, create: { email, name: email }, update: {} });
  vi.mocked(auth).mockResolvedValue({ user: { email } } as never);
  return user.id;
}

async function createArcher(email: string, customEquipment: string) {
  const userId = await signIn(email);
  const [race, characterClass, background] = await Promise.all([
    raceByName(Races.HUMAN_2014),
    classByName(Classes.FIGHTER_2014),
    backgroundByName(BackgroundCategory.SOLDIER),
  ]);
  const created = await createCharacter(await withCreationSpells(minimalForm({ raceId: race.raceId, classId: characterClass.classId, backgroundId: background.backgroundId })));
  if ("error" in created) throw new Error(created.error);
  await prisma.pers.update({ where: { persId: created.persId }, data: { customEquipment } });
  return { userId, persId: created.persId };
}

const readArrows = async (persId: number) =>
  (await prisma.persResourcePool.findUnique({ where: { persId_poolKey: { persId, poolKey: "AMMO_ARROW" } }, select: { usesRemaining: true } }))?.usesRemaining ?? null;

describe("лічильник боєприпасів", () => {
  it("перший постріл бере кількість з інвентаря, інвентар лишається як був", async () => {
    const { persId } = await createArcher("ammo-inventory@golden.test", "Довгий лук\nСтріли x20");

    await expect(changeAmmoCount({ persId, ammoKind: "ARROW", mode: "step", amount: -1 })).resolves.toEqual({ success: true });

    expect(await readArrows(persId)).toBe(19);
    expect((await prisma.pers.findUniqueOrThrow({ where: { persId }, select: { customEquipment: true } })).customEquipment).toBe("Довгий лук\nСтріли x20");
  });

  it("ручне значення замінює лічильник, а нижче нуля він не падає", async () => {
    const { persId } = await createArcher("ammo-set@golden.test", "");

    await changeAmmoCount({ persId, ammoKind: "ARROW", mode: "set", amount: 1 });
    await changeAmmoCount({ persId, ammoKind: "ARROW", mode: "step", amount: -1 });
    await changeAmmoCount({ persId, ammoKind: "ARROW", mode: "step", amount: -1 });

    expect(await readArrows(persId)).toBe(0);
  });

  it("та сама операція з черги й з листа знімає стрілу лише раз", async () => {
    const { userId, persId } = await createArcher("ammo-once@golden.test", "Стріли x20");
    const operation = { kind: "ammo" as const, ammoKind: "ARROW" as const, mode: "step" as const, amount: -1, operationId: "op-ammo-once-0001", persId, createdAt: new Date().toISOString() };

    await expect(changeAmmoCount({ persId, ammoKind: "ARROW", mode: "step", amount: -1 }, operation.operationId)).resolves.toEqual({ success: true });
    await expect(changeAmmoCount({ persId, ammoKind: "ARROW", mode: "step", amount: -1 }, operation.operationId)).resolves.toEqual({ success: true });
    await expect(applyOwnedOfflineOperation(userId, operation)).resolves.toMatchObject({ ok: true, duplicate: true });
    await applyOwnedOfflineOperation(userId, { ...operation, operationId: "op-ammo-once-0002" });

    expect(await readArrows(persId)).toBe(18);
  });

  it("чужий гравець не змінює боєприпаси, а сміття не проходить перевірку", async () => {
    const { persId } = await createArcher("ammo-owner@golden.test", "Стріли x20");
    await signIn("ammo-stranger@golden.test");

    await expect(changeAmmoCount({ persId, ammoKind: "ARROW", mode: "step", amount: -1 })).resolves.toEqual({ success: false, error: "Немає доступу до персонажа" });
    await expect(changeAmmoCount({ persId, ammoKind: "ROCK" as never, mode: "step", amount: -1 })).resolves.toMatchObject({ success: false });
    await expect(changeAmmoCount({ persId, ammoKind: "ARROW", mode: "set", amount: 1.5 })).resolves.toMatchObject({ success: false });

    expect(await readArrows(persId)).toBeNull();
  });
});
